-- Optional owner-run, read-only contract lookup. No contact or health data is selected.
BEGIN READ ONLY;
SELECT pg_get_viewdef(to_regclass('public.newsletter_audience_v1'),true) AS audience_definition;
SELECT table_name,column_name,data_type,column_default
FROM information_schema.columns
WHERE table_schema='public' AND table_name IN ('email_list_signup','landing_waitlist')
ORDER BY table_name,ordinal_position;
SELECT n.nspname AS schema_name,p.proname,pg_get_function_identity_arguments(p.oid) AS arguments,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prokind='f'
  AND p.proname ~ '(newsletter|unsubscribe|suppression)'
ORDER BY p.proname;
ROLLBACK;
