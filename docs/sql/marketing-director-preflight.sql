-- READ-ONLY release checks. Do not run against production without approval.
-- Run as the release administrator after applying the two proposals, while the
-- MCP feature remains disabled. Results contain metadata, never reporting data.
BEGIN READ ONLY;
SELECT signature,to_regprocedure(signature) IS NOT NULL AS installed
FROM unnest(ARRAY[
  'public.marketing_business_dashboard_v1()',
  'public.marketing_commercial_report_v1()',
  'public.marketing_historical_payments_v1()',
  'public.marketing_acquisition_funnel_v1(timestamp with time zone,timestamp with time zone,uuid)',
  'public.marketing_newsletter_campaigns_v1()',
  'public.marketing_webinar_activity_v1()',
  'public.marketing_consultation_activity_v1()',
  'public.marketing_organic_report_v1(text,uuid,uuid,date,date)',
  'public.marketing_director_recommendations_v1(text,timestamp with time zone,uuid,integer)',
  'public.marketing_director_review_v1(uuid,text,integer,uuid)'
]) AS signature;
SELECT rolname,rolsuper,rolcreatedb,rolcreaterole,rolinherit,rolbypassrls,rolreplication
FROM pg_roles WHERE rolname='eppt_mcp_runtime';
-- Both queries must return no rows. PUBLIC privileges also apply to NOINHERIT
-- roles. A finding requires a separately approved privilege correction; never
-- blanket-revoke existing PUBLIC privileges as part of this release.
SELECT r.rolname AS membership FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid
WHERE m.member='eppt_mcp_runtime'::regrole;
SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname NOT IN ('mcp','pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'
  AND c.relkind IN ('r','v','m','f','p') AND has_schema_privilege('eppt_mcp_runtime',n.oid,'USAGE')
  AND (has_table_privilege('eppt_mcp_runtime',c.oid,'SELECT') OR has_table_privilege('eppt_mcp_runtime',c.oid,'INSERT')
    OR has_table_privilege('eppt_mcp_runtime',c.oid,'UPDATE') OR has_table_privilege('eppt_mcp_runtime',c.oid,'DELETE'));
-- Must return no application functions outside the sole reporting wrapper.
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS arguments
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog','information_schema')
  AND has_schema_privilege('eppt_mcp_runtime',n.oid,'USAGE')
  AND has_function_privilege('eppt_mcp_runtime',p.oid,'EXECUTE')
  AND p.oid<>'mcp.report_contract_v1(text,timestamptz,timestamptz,uuid)'::regprocedure;
SELECT nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname<>'information_schema'
  AND has_schema_privilege('eppt_mcp_runtime',oid,'CREATE'); -- Must be empty.
SELECT c.relname,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='mcp' AND c.relkind='r'; -- All true.
SELECT count(*) AS permitted_organic_accounts FROM mcp.organic_permissions WHERE permitted;
ROLLBACK;
