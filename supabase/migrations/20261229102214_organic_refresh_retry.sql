-- Permit the same bounded, fenced recovery as cron for a failed manual run.
-- The regular import remains due on the half-hour. Never reopen a success.
DO $patch$
DECLARE def text; previous text;
BEGIN
  def := pg_get_functiondef('public.organic_sync_manual_v1()'::regprocedure);
  previous := def;
  def := replace(def,
    $old$AND scheduled_for=base+interval '15 minutes') THEN CONTINUE;$old$,
    $new$AND scheduled_for=base+interval '15 minutes'
        AND (status NOT IN ('partial','failed') OR attempt_count>=3 OR retry_after>t)) THEN CONTINUE;$new$);
  IF def=previous THEN RAISE EXCEPTION 'Unexpected manual claim guard'; END IF;
  EXECUTE def;

  def := pg_get_functiondef('public.marketing_organic_refresh_v1()'::regprocedure);
  previous := def;
  def := replace(def,
    $old$(manual OR r.status IN ('completed','cancelled','queued','running')$old$,
    $new$(r.status IN ('completed','cancelled','queued','running')$new$);
  IF def=previous THEN RAISE EXCEPTION 'Unexpected manual request guard'; END IF;
  EXECUTE def;
END
$patch$;
