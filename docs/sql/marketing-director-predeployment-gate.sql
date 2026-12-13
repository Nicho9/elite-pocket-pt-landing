-- READ ONLY. Architecture-specific fresh-install gate; no production execution authorized.
-- The former direct-SQL gate's PUBLIC findings remain in production-preflight.json.
-- They are NOT repaired: this release instead gives MCP no SQL/Supabase credential.
BEGIN READ ONLY;
DO $$
DECLARE sig text;
BEGIN
  IF to_regnamespace('mcp') IS NOT NULL THEN RAISE EXCEPTION 'Existing MCP namespace: stop and review; this is fresh-install SQL'; END IF;
  IF EXISTS(SELECT FROM pg_roles WHERE rolname='eppt_mcp_runtime') THEN RAISE EXCEPTION 'Existing direct MCP role: stop and review; do not revoke or reuse automatically'; END IF;
  IF EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'marketing_director_%') THEN RAISE EXCEPTION 'Existing MCP functions: stop and review'; END IF;
  FOREACH sig IN ARRAY ARRAY[
    'public.marketing_business_dashboard_v1()', 'public.marketing_commercial_report_v1()',
    'public.marketing_historical_payments_v1()', 'public.marketing_acquisition_funnel_v1(timestamptz,timestamptz,uuid)',
    'public.marketing_newsletter_campaigns_v1()', 'public.marketing_webinar_activity_v1()',
    'public.marketing_consultation_activity_v1()', 'public.marketing_organic_report_v1(text,uuid,uuid,date,date)', 'auth.uid()'
  ] LOOP
    IF to_regprocedure(sig) IS NULL THEN RAISE EXCEPTION 'Missing required existing contract: %',sig; END IF;
  END LOOP;
  IF to_regclass('public."User"') IS NULL THEN RAISE EXCEPTION 'Missing existing admin identity contract'; END IF;
  IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN RAISE EXCEPTION 'Missing existing API roles'; END IF;
END $$;
ROLLBACK;
