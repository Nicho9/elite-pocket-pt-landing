-- PROPOSAL ONLY. No production execution authorized.
-- Supersedes the blocked direct-SQL release. Fresh install only; no shared ACL changes.
-- Run the separately approved predeployment gate first. All new objects commit atomically.
BEGIN;
-- Deliverables 3.4/3.5. PROPOSAL ONLY: apply only after production SQL approval.
-- Reuses the verified OAuth schema; no production reporting tables are altered.
-- Fresh installation only. Refuse an existing namespace rather than altering it.
CREATE SCHEMA mcp;
REVOKE ALL ON SCHEMA mcp FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE mcp.consent (
  hash text PRIMARY KEY, request jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE mcp.grants (
  id uuid PRIMARY KEY, subject text NOT NULL, client_id text NOT NULL,
  resource text NOT NULL, scopes text[] NOT NULL,
  expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE TABLE mcp.codes (
  hash text PRIMARY KEY, grant_id uuid NOT NULL REFERENCES mcp.grants,
  redirect_uri text NOT NULL, challenge text NOT NULL,
  expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE mcp.tokens (
  hash text PRIMARY KEY, grant_id uuid NOT NULL REFERENCES mcp.grants,
  kind text NOT NULL CHECK (kind IN ('access','refresh')),
  scopes text[] NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX mcp_tokens_grant_id ON mcp.tokens(grant_id);
CREATE TABLE mcp.drafts (
  id uuid PRIMARY KEY, subject text NOT NULL, idempotency_key uuid NOT NULL,
  payload_hash text NOT NULL, payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status = 'draft'),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(subject, idempotency_key)
);
CREATE TABLE mcp.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(), request_id uuid NOT NULL,
  event text NOT NULL, outcome text NOT NULL,
  subject text, grant_id uuid, draft_id uuid
);
CREATE TABLE mcp.limits (
  bucket text NOT NULL, window_id bigint NOT NULL, count integer NOT NULL,
  PRIMARY KEY(bucket, window_id)
);
-- No integration LOGIN or direct table grants. Only owner-executed fixed RPCs.
REVOKE ALL ON ALL TABLES IN SCHEMA mcp FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA mcp FROM PUBLIC,anon,authenticated,service_role;

-- Deliverables 3.4/3.5. PROPOSAL ONLY. Requires core proposal, existing reporting
-- contracts, auth.uid() and public."User". No production execution authorized.
CREATE TABLE IF NOT EXISTS mcp.report_snapshots (
  id uuid PRIMARY KEY, subject text NOT NULL, body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(body)='object' AND octet_length(body::text)<=1048576)
);
CREATE INDEX IF NOT EXISTS mcp_report_subject_date ON mcp.report_snapshots(subject,created_at);
CREATE TABLE IF NOT EXISTS mcp.organic_permissions (
  account_id uuid PRIMARY KEY, permitted boolean NOT NULL DEFAULT false,
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
-- No accounts are permitted by this migration. Populate only explicitly approved
-- existing account UUIDs in a separately reviewed release statement.
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS payload_version integer NOT NULL DEFAULT 1;
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS evidence_snapshot jsonb NOT NULL DEFAULT '[]';
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'New';
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS review_version integer NOT NULL DEFAULT 1;
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS reviewed_by uuid;
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS review_request_id uuid;
ALTER TABLE mcp.drafts ADD CONSTRAINT marketing_director_review_status CHECK (review_status IN ('New','Reviewed','Accepted','Dismissed'));
ALTER TABLE mcp.drafts ADD CONSTRAINT marketing_director_payload CHECK (
  payload_version IN (1,2) AND (payload_version=1 OR (
    jsonb_typeof(payload)='object' AND
    octet_length(payload::text)<=32768 AND octet_length(evidence_snapshot::text)<=600000 AND
    payload ?& ARRAY['title','recommendation','supporting_evidence','commercial_rationale','proposed_action','priority','success_measurement'] AND
    jsonb_typeof(payload->'title')='string' AND jsonb_typeof(payload->'recommendation')='string' AND
    jsonb_typeof(payload->'commercial_rationale')='string' AND jsonb_typeof(payload->'proposed_action')='string' AND
    jsonb_typeof(payload->'success_measurement')='string' AND
    payload->>'priority' IN ('Low','Medium','High') AND
    length(payload->>'title') BETWEEN 5 AND 120 AND
    length(payload->>'recommendation') BETWEEN 10 AND 2000 AND
    length(payload->>'commercial_rationale') BETWEEN 10 AND 2000 AND
    length(payload->>'proposed_action') BETWEEN 10 AND 2000 AND
    length(payload->>'success_measurement') BETWEEN 10 AND 1000 AND
    jsonb_typeof(payload->'supporting_evidence')='array' AND
    jsonb_array_length(payload->'supporting_evidence') BETWEEN 1 AND 12 AND
    jsonb_typeof(evidence_snapshot)='array' AND jsonb_array_length(evidence_snapshot) BETWEEN 1 AND 12
  ) IS TRUE)
);
CREATE INDEX IF NOT EXISTS mcp_recommendation_review_date ON mcp.drafts(review_status,created_at DESC,id DESC) WHERE payload_version=2;
CREATE FUNCTION mcp.report_contract_v1(p_section text, p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL, p_account uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; item jsonb;
BEGIN
  IF (p_from IS NULL) <> (p_to IS NULL) OR p_from>=p_to THEN RAISE EXCEPTION 'invalid_period' USING ERRCODE='22023'; END IF;
  CASE p_section
    WHEN 'business' THEN RETURN public.marketing_business_dashboard_v1();
    WHEN 'commercial' THEN RETURN public.marketing_commercial_report_v1();
    WHEN 'payments' THEN RETURN public.marketing_historical_payments_v1();
    WHEN 'funnel' THEN RETURN public.marketing_acquisition_funnel_v1(p_from,p_to,NULL);
    WHEN 'newsletter' THEN RETURN public.marketing_newsletter_campaigns_v1();
    WHEN 'webinars' THEN RETURN public.marketing_webinar_activity_v1();
    WHEN 'consultations' THEN RETURN public.marketing_consultation_activity_v1();
    WHEN 'organic_accounts' THEN
      result := public.marketing_organic_report_v1('accounts');
      RETURN jsonb_build_object('schema_version',1,'retrieved_at',result->'retrieved_at','accounts',
        coalesce((SELECT jsonb_agg(a) FROM jsonb_array_elements(result->'accounts') a
        JOIN mcp.organic_permissions p ON p.account_id=(a->>'id')::uuid AND p.permitted
        WHERE a->>'enabled'='true' AND a->>'status' NOT IN ('restricted','expired','disconnected')), '[]'::jsonb));
    WHEN 'organic_account' THEN
      IF NOT EXISTS (SELECT FROM mcp.organic_permissions WHERE account_id=p_account AND permitted) THEN
        RAISE EXCEPTION 'organic_not_permitted' USING ERRCODE='42501';
      END IF;
      result := public.marketing_organic_report_v1('account',p_account);
      IF result->'account'->>'enabled' IS DISTINCT FROM 'true' OR
        result->'account'->>'status' IS NULL OR result->'account'->>'status' IN ('restricted','expired','disconnected') THEN
        RAISE EXCEPTION 'organic_not_permitted' USING ERRCODE='42501';
      END IF;
      RETURN result;
    ELSE RAISE EXCEPTION 'unknown_contract' USING ERRCODE='22023';
  END CASE;
END $$;
REVOKE ALL ON FUNCTION mcp.report_contract_v1(text,timestamptz,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Only the private owner-executed RPC calls this wrapper.

CREATE FUNCTION public.marketing_director_recommendations_v1(p_status text DEFAULT NULL,
  p_before timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL,p_limit integer DEFAULT 5)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT FROM public."User" WHERE id=auth.uid() AND role='admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE='42501';
  END IF;
  IF p_limit IS NULL OR p_limit<1 OR p_limit>5 OR (p_status IS NOT NULL AND p_status NOT IN ('New','Reviewed','Accepted','Dismissed'))
    OR (p_before IS NULL)<>(p_before_id IS NULL) THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.created_at DESC,d.id DESC),'[]'::jsonb) INTO result FROM (
    SELECT id,payload,evidence_snapshot,review_status,review_version,created_at,reviewed_at
    FROM mcp.drafts WHERE payload_version=2 AND (p_status IS NULL OR review_status=p_status)
      AND (p_before IS NULL OR (created_at,id)<(p_before,p_before_id))
    ORDER BY created_at DESC,id DESC LIMIT p_limit+1
  ) d;
  INSERT INTO mcp.audit(request_id,event,outcome,subject)
    VALUES(gen_random_uuid(),'recommendation_list','success',auth.uid()::text);
  RETURN jsonb_build_object('schema_version',1,'items',result,'page_size',p_limit);
END $$;

CREATE FUNCTION public.marketing_director_review_v1(p_id uuid,p_status text,p_expected_version integer,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d mcp.drafts; actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT EXISTS (SELECT FROM public."User" WHERE id=actor AND role='admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_request_id IS NULL OR p_expected_version IS NULL OR p_expected_version<1 OR p_status IS NULL
    OR p_status NOT IN ('New','Reviewed','Accepted','Dismissed') THEN RAISE EXCEPTION 'invalid_review' USING ERRCODE='22023'; END IF;
  SELECT * INTO d FROM mcp.drafts WHERE id=p_id AND payload_version=2 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  IF d.review_request_id=p_request_id THEN
    IF d.review_status<>p_status THEN RAISE EXCEPTION 'review_conflict' USING ERRCODE='40001'; END IF;
    RETURN jsonb_build_object('id',d.id,'review_status',d.review_status,'review_version',d.review_version,'executes_actions',false);
  END IF;
  IF d.review_version<>p_expected_version THEN RAISE EXCEPTION 'review_conflict' USING ERRCODE='40001'; END IF;
  UPDATE mcp.drafts SET review_status=p_status,review_version=review_version+1,
    reviewed_at=now(),reviewed_by=actor,review_request_id=p_request_id WHERE id=p_id RETURNING * INTO d;
  INSERT INTO mcp.audit(request_id,event,outcome,subject,draft_id)
    VALUES(p_request_id,'recommendation_review',p_status,actor::text,p_id);
  -- Acceptance is exclusively this status change. There is no outbox, webhook,
  -- scheduling, campaign mutation, email, advertising or execution integration.
  RETURN jsonb_build_object('id',d.id,'review_status',d.review_status,'review_version',d.review_version,'executes_actions',false);
END $$;
REVOKE ALL ON FUNCTION public.marketing_director_recommendations_v1(text,timestamptz,uuid,integer) FROM PUBLIC,anon,service_role;
REVOKE ALL ON FUNCTION public.marketing_director_review_v1(uuid,text,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.marketing_director_recommendations_v1(text,timestamptz,uuid,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.marketing_director_review_v1(uuid,text,integer,uuid) TO authenticated;

-- No exposed private schema, runtime policy, table grant or new database role.
REVOKE ALL ON ALL TABLES IN SCHEMA mcp FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA mcp FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['consent','grants','codes','tokens','drafts','audit','limits','report_snapshots','organic_permissions'] LOOP
    EXECUTE format('ALTER TABLE mcp.%I ENABLE ROW LEVEL SECURITY',t);
  END LOOP;
END $$;

-- PROPOSAL ONLY: fresh D3.4/3.5 installation after core + workflow.
-- No existing shared object, ACL, role, default privilege or PostgREST setting changes.
CREATE FUNCTION mcp.gateway_audit(p_request uuid,p_event text,p_outcome text,p_subject text DEFAULT NULL,p_grant uuid DEFAULT NULL,p_draft uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SET search_path=pg_catalog AS $$
  INSERT INTO mcp.audit(request_id,event,outcome,subject,grant_id,draft_id)
  VALUES(p_request,p_event,p_outcome,p_subject,p_grant,p_draft)
$$;
CREATE FUNCTION mcp.gateway_limit(p_bucket text,p_max integer,p_seconds integer)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
  INSERT INTO mcp.limits(bucket,window_id,count) VALUES(p_bucket,floor(extract(epoch FROM clock_timestamp())/p_seconds)::bigint,1)
  ON CONFLICT(bucket,window_id) DO UPDATE SET count=least(mcp.limits.count+1,1000000) RETURNING count INTO n;
  RETURN n<=p_max;
END $$;
CREATE FUNCTION mcp.gateway_auth(p_hash text,p_client text,p_resource text,p_scope text,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE g mcp.grants; t mcp.tokens; gid uuid;
BEGIN
  IF NOT mcp.gateway_limit('requests',300,60) THEN RETURN '{"error":"rate_limited"}'; END IF;
  SELECT grant_id INTO gid FROM mcp.tokens WHERE hash=p_hash AND kind='access';
  -- All grant mutations take the grant lock first; no token/grant lock inversion.
  SELECT * INTO g FROM mcp.grants WHERE id=gid FOR UPDATE;
  SELECT * INTO t FROM mcp.tokens WHERE hash=p_hash AND kind='access';
  IF g.id IS NULL OR g.revoked_at IS NOT NULL OR g.expires_at<=clock_timestamp() OR t.expires_at<=clock_timestamp()
    OR g.client_id IS DISTINCT FROM p_client OR g.resource IS DISTINCT FROM p_resource THEN
    PERFORM mcp.gateway_audit(p_request,'authentication','denied'); RETURN '{"error":"invalid_token"}';
  END IF;
  IF NOT t.scopes <@ g.scopes OR (p_scope IS NOT NULL AND (p_scope NOT IN ('marketing:read','marketing:submit') OR NOT p_scope=ANY(t.scopes))) THEN
    PERFORM mcp.gateway_audit(p_request,'scope','denied',g.subject,g.id); RETURN '{"error":"insufficient_scope"}';
  END IF;
  RETURN jsonb_build_object('subject',g.subject,'grant_id',g.id,'scopes',t.scopes);
END $$;
CREATE FUNCTION mcp.gateway_mint(p_grant uuid,p_scopes text[],p_access text,p_refresh text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE expiry timestamptz;
BEGIN
  IF p_access IS NULL OR p_refresh IS NULL OR p_access !~ '^[a-f0-9]{64}$' OR p_refresh !~ '^[a-f0-9]{64}$' OR p_access=p_refresh THEN
    RAISE EXCEPTION 'invalid_token_hash';
  END IF;
  SELECT expires_at INTO STRICT expiry FROM mcp.grants WHERE id=p_grant;
  INSERT INTO mcp.tokens(hash,grant_id,kind,scopes,expires_at) VALUES
    (p_access,p_grant,'access',p_scopes,least(clock_timestamp()+interval '5 minutes',expiry)),
    (p_refresh,p_grant,'refresh',p_scopes,expiry);
  RETURN jsonb_build_object('expires_in',greatest(0,least(300,floor(extract(epoch FROM expiry-clock_timestamp()))::integer)), 'scopes',p_scopes);
END $$;
CREATE FUNCTION public.marketing_director_consent_begin_internal_v1(p_hash text,p_request jsonb,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT mcp.gateway_limit('consent',30,600) THEN RETURN '{"error":"rate_limited"}'; END IF;
  IF p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' OR jsonb_typeof(p_request) IS DISTINCT FROM 'object' OR octet_length(p_request::text)>4096 THEN RAISE EXCEPTION 'invalid_consent'; END IF;
  INSERT INTO mcp.consent(hash,request,expires_at) VALUES(p_hash,p_request,clock_timestamp()+interval '5 minutes');
  PERFORM mcp.gateway_audit(p_request_id,'consent','presented'); RETURN '{"ok":true}';
END $$;
CREATE FUNCTION public.marketing_director_consent_finish_internal_v1(p_hash text,p_decision text,p_owner_valid boolean,p_client text,p_resource text,p_subject text,p_code_hash text,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE original jsonb; gid uuid := gen_random_uuid(); wanted text[];
BEGIN
  IF NOT mcp.gateway_limit('owner-login',10,600) THEN
    PERFORM mcp.gateway_audit(p_request_id,'owner_login','rate_limited'); RETURN '{"error":"rate_limited"}';
  END IF;
  DELETE FROM mcp.consent WHERE hash=p_hash AND expires_at>clock_timestamp() RETURNING request INTO original;
  IF original IS NULL OR original->>'client_id' IS DISTINCT FROM p_client OR original->>'resource' IS DISTINCT FROM p_resource THEN RETURN '{"error":"invalid_request"}'; END IF;
  IF p_decision='deny' THEN
    PERFORM mcp.gateway_audit(p_request_id,'consent','denied'); RETURN jsonb_build_object('original',original,'denied',true);
  END IF;
  IF p_decision IS DISTINCT FROM 'approve' OR p_owner_valid IS DISTINCT FROM true THEN
    PERFORM mcp.gateway_audit(p_request_id,'owner_login','denied'); RETURN '{"error":"access_denied"}';
  END IF;
  wanted := string_to_array(coalesce(original->>'scope','marketing:read'),' ');
  IF cardinality(wanted)=0 OR NOT wanted <@ ARRAY['marketing:read','marketing:submit'] OR p_code_hash IS NULL OR p_code_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'invalid_consent'; END IF;
  INSERT INTO mcp.grants(id,subject,client_id,resource,scopes,expires_at)
    VALUES(gid,p_subject,p_client,p_resource,wanted,clock_timestamp()+interval '30 days');
  INSERT INTO mcp.codes(hash,grant_id,redirect_uri,challenge,expires_at)
    VALUES(p_code_hash,gid,original->>'redirect_uri',original->>'code_challenge',clock_timestamp()+interval '60 seconds');
  PERFORM mcp.gateway_audit(p_request_id,'consent','approved',p_subject,gid);
  RETURN jsonb_build_object('original',original);
END $$;
CREATE FUNCTION public.marketing_director_code_exchange_internal_v1(p_hash text,p_client text,p_resource text,p_redirect text,p_challenge text,p_access text,p_refresh text,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c mcp.codes; g mcp.grants; gid uuid; result jsonb;
BEGIN
  IF NOT mcp.gateway_limit('token',120,60) THEN RETURN '{"error":"rate_limited"}'; END IF;
  SELECT grant_id INTO gid FROM mcp.codes WHERE hash=p_hash;
  SELECT * INTO g FROM mcp.grants WHERE id=gid FOR UPDATE;
  SELECT * INTO c FROM mcp.codes WHERE hash=p_hash FOR UPDATE;
  IF c.hash IS NULL OR g.client_id IS DISTINCT FROM p_client OR g.resource IS DISTINCT FROM p_resource
    OR c.redirect_uri IS DISTINCT FROM p_redirect OR c.challenge IS DISTINCT FROM p_challenge THEN
    PERFORM mcp.gateway_audit(p_request_id,'token','invalid_grant'); RETURN '{"error":"invalid_grant"}';
  END IF;
  IF c.used_at IS NOT NULL THEN
    UPDATE mcp.grants SET revoked_at=clock_timestamp() WHERE id=g.id;
    PERFORM mcp.gateway_audit(p_request_id,'code_replay','revoked',g.subject,g.id); RETURN '{"error":"invalid_grant"}';
  END IF;
  IF g.revoked_at IS NOT NULL OR g.expires_at<=clock_timestamp() OR c.expires_at<=clock_timestamp() THEN RETURN '{"error":"invalid_grant"}'; END IF;
  UPDATE mcp.codes SET used_at=clock_timestamp() WHERE hash=c.hash;
  result := mcp.gateway_mint(g.id,g.scopes,p_access,p_refresh);
  PERFORM mcp.gateway_audit(p_request_id,'token','issued',g.subject,g.id); RETURN result;
END $$;
CREATE FUNCTION public.marketing_director_refresh_internal_v1(p_hash text,p_client text,p_resource text,p_scopes text[],p_access text,p_refresh text,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t mcp.tokens; g mcp.grants; gid uuid; wanted text[]; result jsonb;
BEGIN
  IF NOT mcp.gateway_limit('token',120,60) THEN RETURN '{"error":"rate_limited"}'; END IF;
  SELECT grant_id INTO gid FROM mcp.tokens WHERE hash=p_hash AND kind='refresh';
  SELECT * INTO g FROM mcp.grants WHERE id=gid FOR UPDATE;
  SELECT * INTO t FROM mcp.tokens WHERE hash=p_hash AND kind='refresh' FOR UPDATE;
  IF t.hash IS NULL OR g.client_id IS DISTINCT FROM p_client OR g.resource IS DISTINCT FROM p_resource THEN
    PERFORM mcp.gateway_audit(p_request_id,'token','invalid_grant'); RETURN '{"error":"invalid_grant"}';
  END IF;
  IF t.used_at IS NOT NULL THEN
    UPDATE mcp.grants SET revoked_at=clock_timestamp() WHERE id=g.id;
    PERFORM mcp.gateway_audit(p_request_id,'refresh_replay','revoked',g.subject,g.id); RETURN '{"error":"invalid_grant"}';
  END IF;
  wanted := coalesce(p_scopes,t.scopes);
  IF cardinality(wanted)=0 OR NOT wanted <@ t.scopes OR NOT wanted <@ g.scopes THEN RETURN '{"error":"invalid_scope"}'; END IF;
  IF g.revoked_at IS NOT NULL OR g.expires_at<=clock_timestamp() OR t.expires_at<=clock_timestamp() THEN RETURN '{"error":"invalid_grant"}'; END IF;
  UPDATE mcp.tokens SET used_at=clock_timestamp() WHERE hash=t.hash;
  result := mcp.gateway_mint(g.id,wanted,p_access,p_refresh);
  PERFORM mcp.gateway_audit(p_request_id,'token','refreshed',g.subject,g.id); RETURN result;
END $$;
CREATE FUNCTION public.marketing_director_revoke_internal_v1(p_hash text,p_client text,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE gid uuid;
BEGIN
  IF NOT mcp.gateway_limit('token',120,60) THEN RETURN '{"error":"rate_limited"}'; END IF;
  UPDATE mcp.grants SET revoked_at=clock_timestamp() WHERE client_id=p_client
    AND id IN (SELECT grant_id FROM mcp.tokens WHERE hash=p_hash) RETURNING id INTO gid;
  PERFORM mcp.gateway_audit(p_request_id,'revocation',CASE WHEN gid IS NULL THEN 'unknown' ELSE 'revoked' END,NULL,gid);
  RETURN '{"ok":true}';
END $$;
CREATE FUNCTION public.marketing_director_authenticate_internal_v1(p_hash text,p_client text,p_resource text,p_scope text,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a jsonb;
BEGIN
  a := mcp.gateway_auth(p_hash,p_client,p_resource,p_scope,p_request_id);
  IF NOT a ? 'error' THEN PERFORM mcp.gateway_audit(p_request_id,'mcp_protocol','authenticated',a->>'subject',(a->>'grant_id')::uuid); END IF;
  RETURN a;
END $$;
CREATE FUNCTION public.marketing_director_report_source_internal_v1(p_hash text,p_client text,p_resource text,p_section text,p_from timestamptz,p_to timestamptz,p_account uuid,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a jsonb;
BEGIN
  a := mcp.gateway_auth(p_hash,p_client,p_resource,'marketing:read',p_request_id);
  IF a ? 'error' THEN RETURN a; END IF;
  RETURN jsonb_build_object('data',mcp.report_contract_v1(p_section,p_from,p_to,p_account));
END $$;
CREATE FUNCTION public.marketing_director_report_commit_internal_v1(p_hash text,p_client text,p_resource text,p_report jsonb,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a jsonb;
BEGIN
  a := mcp.gateway_auth(p_hash,p_client,p_resource,'marketing:read',p_request_id);
  IF a ? 'error' THEN RETURN a; END IF;
  -- Only the trusted backend constructs this projected body; never accept one from MCP.
  IF jsonb_typeof(p_report) IS DISTINCT FROM 'object' OR p_report->>'schema_version' IS DISTINCT FROM '2'
    OR jsonb_typeof(p_report->'sections') IS DISTINCT FROM 'object' OR octet_length(p_report::text)>1048576 THEN RAISE EXCEPTION 'invalid_report'; END IF;
  INSERT INTO mcp.report_snapshots(id,subject,body) VALUES((p_report->>'report_id')::uuid,a->>'subject',p_report);
  PERFORM mcp.gateway_audit(p_request_id,'get_marketing_report','success',a->>'subject',(a->>'grant_id')::uuid);
  RETURN '{"ok":true}';
END $$;
CREATE FUNCTION mcp.gateway_evidence(p_refs jsonb,p_subject text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE ref jsonb; report jsonb; section jsonb; source jsonb; value jsonb; parts text[]; part text; evidence jsonb := '[]';
BEGIN
  IF jsonb_typeof(p_refs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_refs) NOT BETWEEN 1 AND 12 THEN RAISE EXCEPTION 'invalid_evidence'; END IF;
  FOR ref IN SELECT * FROM jsonb_array_elements(p_refs) LOOP
    SELECT body INTO report FROM mcp.report_snapshots WHERE id=(ref->>'report_id')::uuid AND subject=p_subject AND created_at>clock_timestamp()-interval '30 days';
    section := report->'sections'->(ref->>'section');
    parts := string_to_array(substring(ref->>'metric_path' FROM 2),'/');
    IF section IS NULL OR section->>'status'='unavailable' OR cardinality(parts)<4 OR parts[1]<>'sources' OR parts[2] !~ '^[0-9]+$' OR parts[3]<>'data'
      OR parts && ARRAY['__proto__','prototype','constructor'] THEN RAISE EXCEPTION 'invalid_evidence'; END IF;
    source := section->'sources'->(parts[2]::integer);
    IF source->>'status' IS DISTINCT FROM 'available' THEN RAISE EXCEPTION 'invalid_evidence'; END IF;
    value := section;
    FOREACH part IN ARRAY parts LOOP
      IF value ? 'availability' AND value->>'availability' IS DISTINCT FROM 'available' THEN RAISE EXCEPTION 'invalid_evidence'; END IF;
      IF jsonb_typeof(value)='array' AND part ~ '^[0-9]+$' THEN value := value->(part::integer);
      ELSIF jsonb_typeof(value)='object' THEN value := value->part;
      ELSE RAISE EXCEPTION 'invalid_evidence'; END IF;
    END LOOP;
    IF value IS NULL OR jsonb_typeof(value) NOT IN ('number','string','boolean') THEN RAISE EXCEPTION 'invalid_evidence'; END IF;
    evidence := evidence || jsonb_build_array(ref || jsonb_build_object('value',value,'report_generated_at',report->'generated_at',
      'environment',report->'environment','definition',section->'definition','source',source));
  END LOOP;
  IF octet_length(evidence::text)>600000 THEN RAISE EXCEPTION 'invalid_evidence'; END IF;
  RETURN evidence;
END $$;
CREATE FUNCTION public.marketing_director_submit_internal_v1(p_hash text,p_client text,p_resource text,p_key uuid,p_payload_hash text,p_payload jsonb,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a jsonb; d mcp.drafts; evidence jsonb; outcome text := 'replayed';
BEGIN
  a := mcp.gateway_auth(p_hash,p_client,p_resource,'marketing:submit',p_request_id);
  IF a ? 'error' THEN RETURN a; END IF;
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR p_key IS NULL OR p_payload_hash IS NULL OR p_payload_hash !~ '^[a-f0-9]{64}$'
    OR p_payload - ARRAY['title','recommendation','supporting_evidence','commercial_rationale','proposed_action','priority','success_measurement'] <> '{}'::jsonb THEN
    PERFORM mcp.gateway_audit(p_request_id,'submit_marketing_recommendation','invalid_input',a->>'subject',(a->>'grant_id')::uuid);
    RETURN '{"error":"invalid_request"}';
  END IF;
  -- Serialize the same subject/key across distinct OAuth grants as well as sessions.
  PERFORM pg_advisory_xact_lock(hashtextextended((a->>'subject') || ':' || p_key::text,0));
  SELECT * INTO d FROM mcp.drafts WHERE subject=a->>'subject' AND idempotency_key=p_key;
  IF d.id IS NULL THEN
    BEGIN evidence := mcp.gateway_evidence(p_payload->'supporting_evidence',a->>'subject');
    EXCEPTION WHEN raise_exception OR invalid_text_representation OR numeric_value_out_of_range THEN
      PERFORM mcp.gateway_audit(p_request_id,'submit_marketing_recommendation','invalid_evidence',a->>'subject',(a->>'grant_id')::uuid);
      RETURN '{"error":"invalid_evidence"}';
    END;
    INSERT INTO mcp.drafts(id,subject,idempotency_key,payload_hash,payload,payload_version,evidence_snapshot)
      VALUES(gen_random_uuid(),a->>'subject',p_key,p_payload_hash,p_payload,2,evidence) RETURNING * INTO d;
    outcome := 'created';
  END IF;
  IF d.payload_hash<>p_payload_hash OR d.payload<>p_payload THEN
    PERFORM mcp.gateway_audit(p_request_id,'submit_marketing_recommendation','idempotency_conflict',a->>'subject',(a->>'grant_id')::uuid);
    RETURN '{"error":"idempotency_conflict"}';
  END IF;
  PERFORM mcp.gateway_audit(p_request_id,'submit_marketing_recommendation',outcome,a->>'subject',(a->>'grant_id')::uuid,d.id);
  RETURN jsonb_build_object('recommendation_id',d.id,'status','draft','review_status',d.review_status,'created_at',d.created_at,'requires_owner_review',true,'executes_actions',false);
END $$;
CREATE FUNCTION public.marketing_director_audit_internal_v1(p_request_id uuid,p_event text,p_outcome text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF p_event NOT IN ('gateway','oauth_client','http_rejection','tool_input') OR p_outcome NOT IN ('denied','invalid','400','401','403','404','405','413','415','429') THEN RAISE EXCEPTION 'invalid_audit'; END IF;
  IF NOT mcp.gateway_limit('requests',300,60) THEN RETURN '{"error":"rate_limited"}'; END IF;
  PERFORM mcp.gateway_audit(p_request_id,p_event,p_outcome); RETURN '{"ok":true}';
END $$;
-- Newly created objects only; grant/revoke in this same transaction, no PUBLIC window.
REVOKE ALL ON FUNCTION mcp.gateway_audit(uuid,text,text,text,uuid,uuid),mcp.gateway_limit(text,integer,integer),mcp.gateway_auth(text,text,text,text,uuid),mcp.gateway_mint(uuid,text[],text,text),mcp.gateway_evidence(jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION
 public.marketing_director_consent_begin_internal_v1(text,jsonb,uuid),
 public.marketing_director_consent_finish_internal_v1(text,text,boolean,text,text,text,text,uuid),
 public.marketing_director_code_exchange_internal_v1(text,text,text,text,text,text,text,uuid),
 public.marketing_director_refresh_internal_v1(text,text,text,text[],text,text,uuid),
 public.marketing_director_revoke_internal_v1(text,text,uuid),
 public.marketing_director_authenticate_internal_v1(text,text,text,text,uuid),
 public.marketing_director_report_source_internal_v1(text,text,text,text,timestamptz,timestamptz,uuid,uuid),
 public.marketing_director_report_commit_internal_v1(text,text,text,jsonb,uuid),
 public.marketing_director_submit_internal_v1(text,text,text,uuid,text,jsonb,uuid),
 public.marketing_director_audit_internal_v1(uuid,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION
 public.marketing_director_consent_begin_internal_v1(text,jsonb,uuid),
 public.marketing_director_consent_finish_internal_v1(text,text,boolean,text,text,text,text,uuid),
 public.marketing_director_code_exchange_internal_v1(text,text,text,text,text,text,text,uuid),
 public.marketing_director_refresh_internal_v1(text,text,text,text[],text,text,uuid),
 public.marketing_director_revoke_internal_v1(text,text,uuid),
 public.marketing_director_authenticate_internal_v1(text,text,text,text,uuid),
 public.marketing_director_report_source_internal_v1(text,text,text,text,timestamptz,timestamptz,uuid,uuid),
 public.marketing_director_report_commit_internal_v1(text,text,text,jsonb,uuid),
 public.marketing_director_submit_internal_v1(text,text,text,uuid,text,jsonb,uuid),
 public.marketing_director_audit_internal_v1(uuid,text,text)
 TO service_role;
COMMIT;
