-- READ ONLY. Run only after approval and new SQL installation, feature disabled.
-- Database portion of the gateway release gate. Project/env/HTTP checks are separate.
BEGIN READ ONLY;
DO $$
DECLARE n integer; r record; expected text[] := ARRAY[
 'marketing_director_consent_begin_internal_v1','marketing_director_consent_finish_internal_v1',
 'marketing_director_code_exchange_internal_v1','marketing_director_refresh_internal_v1','marketing_director_revoke_internal_v1',
 'marketing_director_authenticate_internal_v1','marketing_director_report_source_internal_v1','marketing_director_report_commit_internal_v1',
 'marketing_director_submit_internal_v1','marketing_director_audit_internal_v1'];
BEGIN
  IF EXISTS(SELECT FROM pg_roles WHERE rolname='eppt_mcp_runtime') THEN RAISE EXCEPTION 'Unexpected direct MCP role'; END IF;
  SELECT count(*) INTO n FROM pg_class WHERE relnamespace='mcp'::regnamespace AND relkind='r';
  IF n<>9 THEN RAISE EXCEPTION 'Expected exactly nine private MCP tables'; END IF;
  IF EXISTS(SELECT FROM pg_class WHERE relnamespace='mcp'::regnamespace AND relkind='r' AND NOT relrowsecurity) THEN RAISE EXCEPTION 'MCP RLS disabled'; END IF;
  IF has_schema_privilege('anon','mcp','USAGE') OR has_schema_privilege('authenticated','mcp','USAGE') OR has_schema_privilege('service_role','mcp','USAGE') THEN RAISE EXCEPTION 'Effective private-schema access is too broad'; END IF;
  IF EXISTS(SELECT FROM pg_policy WHERE polrelid IN (SELECT oid FROM pg_class WHERE relnamespace='mcp'::regnamespace)) THEN RAISE EXCEPTION 'Unexpected MCP row policy'; END IF;
  IF EXISTS(SELECT FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace='mcp'::regnamespace)) THEN RAISE EXCEPTION 'Unexpected MCP trigger'; END IF;
  IF EXISTS(SELECT FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
    WHERE n.nspname='mcp' AND a.grantee<>n.nspowner) THEN RAISE EXCEPTION 'Private schema has nonowner access'; END IF;
  IF EXISTS(SELECT FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a
    WHERE c.relnamespace='mcp'::regnamespace AND c.relkind IN ('r','S') AND a.grantee<>c.relowner) THEN RAISE EXCEPTION 'Private table or sequence has nonowner access'; END IF;
  IF EXISTS(SELECT FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid CROSS JOIN LATERAL aclexplode(a.attacl) x
    WHERE c.relnamespace='mcp'::regnamespace AND x.grantee<>c.relowner) THEN RAISE EXCEPTION 'Private column has nonowner access'; END IF;
  SELECT count(*) INTO n FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=ANY(expected);
  IF n<>10 THEN RAISE EXCEPTION 'Expected ten service-only RPCs without overloads'; END IF;
  FOR r IN SELECT * FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=ANY(expected) LOOP
    IF NOT r.prosecdef OR NOT coalesce(r.proconfig @> ARRAY['search_path=pg_catalog'],false) OR NOT has_function_privilege('service_role',r.oid,'EXECUTE')
      OR EXISTS(SELECT FROM aclexplode(coalesce(r.proacl,acldefault('f',r.proowner))) a WHERE a.grantee NOT IN (r.proowner,'service_role'::regrole)) THEN
      RAISE EXCEPTION 'Unsafe internal RPC: %',r.proname;
    END IF;
  END LOOP;
  IF EXISTS(SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    WHERE p.pronamespace='mcp'::regnamespace AND a.grantee<>p.proowner) THEN RAISE EXCEPTION 'Private helper is exposed'; END IF;
  FOR r IN SELECT * FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('marketing_director_recommendations_v1','marketing_director_review_v1') LOOP
    IF NOT has_function_privilege('authenticated',r.oid,'EXECUTE') OR has_function_privilege('service_role',r.oid,'EXECUTE') OR has_function_privilege('anon',r.oid,'EXECUTE') OR EXISTS(SELECT FROM aclexplode(coalesce(r.proacl,acldefault('f',r.proowner))) a WHERE a.grantee NOT IN (r.proowner,'authenticated'::regrole)) THEN RAISE EXCEPTION 'Unsafe admin RPC ACL'; END IF;
  END LOOP;
END $$;
SELECT count(*) AS explicitly_permitted_organic_accounts FROM mcp.organic_permissions WHERE permitted;
ROLLBACK;
