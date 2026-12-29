-- Scope changes to the installed organic RPCs, preserving their grants, guards
-- and measurement-selection rules. Fail before installation if a seam moved.
DO $patch$
DECLARE def text; previous text;
BEGIN
  def := pg_get_functiondef('public.organic_sync_commit_v1(uuid,uuid,integer,jsonb,jsonb,jsonb,jsonb)'::regprocedure);
  previous := def;
  def := replace(def, $old$|| '\_%' ESCAPE '\') THEN$old$,
    $new$|| '\_%' ESCAPE '\'
        AND NOT coalesce(
          pub->>'nativePostId' ~ '^[0-9]+$'
          AND pub#>>'{metadata,contentType}'='story'
          AND pub#>>'{metadata,mediaProductType}'='STORY'
          AND pub#>>'{metadata,storyAccountId}'=i.configuration->>'zernioId'
          AND pub#>>'{metadata,nativeAccountId}'=i.configuration->>'nativeId'
          AND coalesce(pub#>>'{metadata,isOwner}','true') <> 'false',false)) THEN$new$);
  IF def=previous THEN RAISE EXCEPTION 'Unexpected native ID guard'; END IF;
  EXECUTE def;

  def := pg_get_functiondef('public.marketing_organic_report_v1(text,uuid,uuid,date,date)'::regprocedure);
  previous := def;
  def := replace(def, $old$'last_success_at', i.last_success_at$old$,
    $new$'last_success_at', i.last_success_at, 'next_sync_at', i.next_sync_at,
      'last_run',(SELECT jsonb_build_object('status',r.status,'error_code',r.error_code,
        'started_at',r.started_at,'completed_at',r.completed_at)
        FROM marketing_attribution.sync_runs r WHERE r.integration_id=i.id
        ORDER BY r.started_at DESC NULLS LAST,r.id DESC LIMIT 1)$new$);
  IF def=previous THEN RAISE EXCEPTION 'Unexpected account projection'; END IF;
  previous := def;
  def := replace(def, $old$p.provider_metadata->>'thumbnailUrl' AS thumbnail_url,$old$,
    $new$p.provider_metadata->>'thumbnailUrl' AS thumbnail_url,
      p.provider_metadata->>'thumbnailAlternate' AS thumbnail_alternate,
      CASE WHEN p_section='detail' OR p.platform='linkedin' OR p.provider_metadata->>'thumbnailUrl' IS NULL
        THEN p.provider_metadata->>'previewUrl' END AS preview_url,$new$);
  IF def=previous THEN RAISE EXCEPTION 'Unexpected detail projection'; END IF;
  EXECUTE def;

  def := pg_get_functiondef('public.marketing_organic_posts_v1()'::regprocedure);
  previous := def;
  def := replace(def, $old$m.views, m.source_as_of$old$,
    $new$p.provider_metadata->>'thumbnailAlternate' AS thumbnail_alternate,
    CASE WHEN p.platform='linkedin' OR p.provider_metadata->>'thumbnailUrl' IS NULL
      THEN p.provider_metadata->>'previewUrl' END AS preview_url,
    m.views, m.view_reason, m.source_as_of$new$);
  IF def=previous THEN RAISE EXCEPTION 'Unexpected post projection'; END IF;
  previous := def;
  def := replace(def, $old$END AS views,$old$, $new$END AS views,
      CASE WHEN availability <> 'available' THEN provenance->>'unavailableReason' END AS view_reason,$new$);
  IF def=previous THEN RAISE EXCEPTION 'Unexpected view selection'; END IF;
  EXECUTE def;

  -- A manual run in the second quarter-hour must never delay the regular import.
  def := pg_get_functiondef('public.organic_sync_finish_v1(uuid,uuid,text,text,integer)'::regprocedure);
  previous := def;
  def := replace(def, $old$THEN r.scheduled_for+make_interval($old$,
    $new$THEN date_bin(make_interval(secs=>coalesce((i.configuration->>'syncIntervalSeconds')::int,21600)),
          r.scheduled_for,'2000-01-01'::timestamptz)+make_interval($new$);
  IF def=previous THEN RAISE EXCEPTION 'Unexpected cadence'; END IF;
  EXECUTE def;
END
$patch$;

-- Same leases and unique slot keys as cron. Allow one extra user-requested
-- collection midway through a half-hour. Never override a provider backoff.
CREATE FUNCTION public.organic_sync_manual_v1() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog SET timezone='UTC' AS $fn$
DECLARE
  t timestamptz := clock_timestamp();
  base timestamptz := date_bin('30 minutes',t,'2000-01-01'::timestamptz);
  i marketing_attribution.integrations%ROWTYPE;
  claim jsonb; claims jsonb := '[]';
BEGIN
  IF t < base + interval '15 minutes' OR t >= base + interval '28 minutes' THEN
    RETURN public.organic_sync_begin_v2();
  END IF;
  IF NOT pg_try_advisory_xact_lock(21063,2) THEN RETURN claims; END IF;
  PERFORM id FROM marketing_attribution.integrations
    WHERE provider='zernio' AND integration_type='organic_social' ORDER BY id FOR UPDATE;
  IF EXISTS (SELECT FROM marketing_attribution.sync_runs s
    JOIN marketing_attribution.integrations a ON a.id=s.integration_id
    WHERE a.provider='zernio' AND (s.status='running' OR
      (s.error_code IN ('provider_429','shared_rate_limit') AND s.retry_after>t)))
    THEN RETURN claims; END IF;
  FOR i IN SELECT * FROM marketing_attribution.integrations
    WHERE provider='zernio' AND integration_type='organic_social' AND enabled
      AND configuration->>'syncIntervalSeconds'='1800'
      AND status IN ('connected','error') ORDER BY last_success_at NULLS FIRST,id
  LOOP
    IF EXISTS (SELECT FROM marketing_attribution.sync_runs WHERE integration_id=i.id
        AND scheduled_for=base+interval '15 minutes') THEN CONTINUE; END IF;
    -- Only bring forward a deadline derived from a completed regular run.
    IF i.status='connected' AND i.next_sync_at=base+interval '30 minutes' AND
      EXISTS (SELECT FROM marketing_attribution.sync_runs WHERE integration_id=i.id
        AND scheduled_for=base AND status='completed' AND completed_at=i.last_success_at) THEN
      UPDATE marketing_attribution.integrations SET next_sync_at=t WHERE id=i.id;
    END IF;
    claim := public.organic_sync_claim_v1(i.external_account_id,base+interval '15 minutes');
    UPDATE marketing_attribution.integrations SET next_sync_at=i.next_sync_at WHERE id=i.id;
    IF claim IS NOT NULL THEN
      claims := claims || jsonb_build_array(claim || jsonb_build_object('account',i.external_account_id));
    END IF;
  END LOOP;
  RETURN claims;
END;
$fn$;

-- Admin server only. Send the dedicated bearer directly to the existing
-- function, just like cron. Do not return it or accept a caller-selected URL.
CREATE FUNCTION public.marketing_organic_refresh_v1() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog SET timezone='UTC' AS $fn$
DECLARE
  t timestamptz := clock_timestamp();
  base timestamptz := date_bin('30 minutes',t,'2000-01-01'::timestamptz);
  manual boolean := t >= base+interval '15 minutes' AND t < base+interval '28 minutes';
  ids jsonb; token text;
BEGIN
  IF NOT pg_try_advisory_xact_lock(21063,2) THEN RETURN '{"state":"busy"}'; END IF;
  IF EXISTS (SELECT FROM marketing_attribution.sync_runs r JOIN marketing_attribution.integrations i
      ON i.id=r.integration_id WHERE i.provider='zernio' AND r.status='running' AND r.lease_until>t)
    THEN RETURN '{"state":"busy"}'; END IF;
  IF EXISTS (SELECT FROM marketing_attribution.sync_runs r JOIN marketing_attribution.integrations i
      ON i.id=r.integration_id WHERE i.provider='zernio' AND r.retry_after>t
        AND r.error_code IN ('provider_429','shared_rate_limit'))
    THEN RETURN '{"state":"backoff"}'; END IF;
  SELECT jsonb_agg(i.social_account_id) INTO ids FROM marketing_attribution.integrations i
    WHERE provider='zernio' AND integration_type='organic_social' AND enabled
      AND configuration->>'syncIntervalSeconds'='1800' AND status IN ('connected','error')
      AND (next_sync_at IS NULL OR next_sync_at<=t OR
        (manual AND status='connected' AND next_sync_at=base+interval '30 minutes'))
      AND NOT EXISTS (SELECT FROM marketing_attribution.sync_runs r WHERE r.integration_id=i.id
        AND r.scheduled_for=base+CASE WHEN manual THEN interval '15 minutes' ELSE interval '0' END
        AND (manual OR r.status IN ('completed','cancelled','queued','running') OR r.attempt_count>=3 OR r.retry_after>t));
  IF ids IS NULL THEN RETURN '{"state":"stored"}'; END IF;
  SELECT decrypted_secret INTO STRICT token FROM vault.decrypted_secrets WHERE name='eppt_organic_worker_secret';
  PERFORM net.http_post(
    url:='https://bbxhhjyvzwkddazcioqr.supabase.co/functions/v1/organic-analytics-sync',
    headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json','x-organic-refresh','manual'),
    body:='{}'::jsonb,timeout_milliseconds:=60000);
  RETURN jsonb_build_object('state','queued','requested_at',t,'accounts',ids);
END;
$fn$;
REVOKE ALL ON FUNCTION public.organic_sync_manual_v1(), public.marketing_organic_refresh_v1()
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organic_sync_manual_v1(), public.marketing_organic_refresh_v1() TO service_role;
