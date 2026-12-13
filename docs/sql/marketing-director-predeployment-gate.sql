-- READ ONLY. Mandatory before the core/workflow proposals and again before LOGIN.
-- Run with psql -X -v ON_ERROR_STOP=1. A failure blocks release; it does not repair grants.
-- Production metadata on 2026-12-13 FAILS this gate. No production mutation is authorized.
BEGIN READ ONLY;
DO $$
DECLARE findings integer;
BEGIN
  SELECT count(*) INTO findings
  FROM pg_namespace n
  CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
  WHERE a.grantee=0 AND a.privilege_type='CREATE'
    AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema';
  IF findings>0 THEN RAISE EXCEPTION 'Release blocked: PUBLIC can create application-schema objects'; END IF;

  SELECT count(*) INTO findings
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,
    acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a
  WHERE a.grantee=0 AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
    AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) s
      WHERE s.grantee=0 AND s.privilege_type='USAGE');
  IF findings>0 THEN RAISE EXCEPTION 'Release blocked: PUBLIC has application table/sequence privileges (%)', findings; END IF;

  SELECT count(*) INTO findings
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL aclexplode(a.attacl) x
  WHERE x.grantee=0 AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
    AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) s
      WHERE s.grantee=0 AND s.privilege_type='USAGE');
  IF findings>0 THEN RAISE EXCEPTION 'Release blocked: PUBLIC has application column privileges (%)', findings; END IF;

  SELECT count(*) INTO findings
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE p.prosecdef AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
    AND EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee=0 AND a.privilege_type='EXECUTE')
    AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) s
      WHERE s.grantee=0 AND s.privilege_type='USAGE');
  IF findings>0 THEN RAISE EXCEPTION 'Release blocked: PUBLIC can execute application SECURITY DEFINER functions (%)', findings; END IF;
END $$;
ROLLBACK;
