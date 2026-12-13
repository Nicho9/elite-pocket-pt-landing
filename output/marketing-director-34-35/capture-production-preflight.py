#!/usr/bin/env python3
"""Release metadata only, through Supabase's enforced read-only query endpoint."""
import base64, hashlib, json, subprocess, urllib.request
from datetime import datetime, timezone
from pathlib import Path

PROJECT = 'bbxhhjyvzwkddazcioqr'
QUERIES = {
 'identity': "SELECT current_database() AS database,current_setting('transaction_read_only') AS read_only,version() AS version",
 'contracts': """SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS arguments,
 pg_get_userbyid(p.proowner) AS owner,p.prosecdef,p.provolatile,p.proconfig,p.proacl::text AS acl,
 pg_get_functiondef(p.oid) AS definition
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f'
 AND p.proname IN ('marketing_business_dashboard_v1','marketing_commercial_report_v1','marketing_historical_payments_v1',
 'marketing_acquisition_funnel_v1','marketing_newsletter_campaigns_v1','marketing_webinar_activity_v1',
 'marketing_consultation_activity_v1','marketing_organic_report_v1') ORDER BY p.proname""",
 'roles': "SELECT rolname,rolsuper,rolcreatedb,rolcreaterole,rolinherit,rolbypassrls,rolreplication,rolcanlogin FROM pg_roles WHERE rolname IN ('eppt_mcp_runtime','postgres','anon','authenticated','service_role') ORDER BY rolname",
 'mcp_namespace': "SELECT nspname,pg_get_userbyid(nspowner) AS owner,nspacl::text AS acl FROM pg_namespace WHERE nspname='mcp'",
 'existing_mcp_objects': "SELECT n.nspname,c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='mcp'",
 'public_schema_privileges': """SELECT n.nspname,a.privilege_type,a.is_grantable FROM pg_namespace n
 CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
 WHERE a.grantee=0 AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' ORDER BY 1,2""",
 'public_relations': """SELECT n.nspname,c.relname,c.relkind,a.privilege_type FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a
 WHERE a.grantee=0 AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
 AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) s WHERE s.grantee=0 AND s.privilege_type='USAGE')
 ORDER BY 1,2,4""",
 'public_functions': """SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS arguments,p.prosecdef,p.provolatile,
 pg_get_userbyid(p.proowner) AS owner FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND p.prokind IN ('f','p')
 AND EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')
 AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) s WHERE s.grantee=0 AND s.privilege_type='USAGE')
 ORDER BY 1,2,3""",
 'public_column_grants': """SELECT n.nspname,c.relname,a.attname,x.privilege_type FROM pg_attribute a
 JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(a.attacl) x
 WHERE x.grantee=0 AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
 ORDER BY 1,2,3""",
 'defaults': "SELECT pg_get_userbyid(d.defaclrole) AS owner,n.nspname,d.defaclobjtype,d.defaclacl::text AS acl FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace ORDER BY 1,2,3",
 'auth_dependencies': "SELECT to_regprocedure('auth.uid()') IS NOT NULL AS auth_uid, EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='User' AND column_name='id' AND udt_name='uuid') AS user_uuid, EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='User' AND column_name='role') AS user_role",
 'api_schema_settings': "SELECT rolname,unnest(rolconfig) AS setting FROM pg_roles WHERE rolname='authenticator' AND rolconfig IS NOT NULL",
}

def main():
    result=subprocess.run(['/usr/bin/security','find-generic-password','-s','Supabase CLI','-a','supabase','-w'],capture_output=True,text=True,timeout=15)
    if result.returncode: raise RuntimeError('Supabase CLI Keychain access unavailable')
    token=result.stdout.strip()
    if token.startswith('go-keyring-base64:'): token=base64.b64decode(token.split(':',1)[1]).decode()
    elif token.startswith('go-keyring-encoded:'): token=bytes.fromhex(token.split(':',1)[1]).decode()
    def query(sql):
        req=urllib.request.Request(f'https://api.supabase.com/v1/projects/{PROJECT}/database/query/read-only',data=json.dumps({'query':sql}).encode(),headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'},method='POST')
        with urllib.request.urlopen(req,timeout=45) as response: return json.load(response)
    if query("SELECT current_setting('transaction_read_only') AS mode") != [{'mode':'on'}]: raise RuntimeError('Read-only boundary not confirmed')
    evidence={'captured_at':datetime.now(timezone.utc).isoformat(),'project':PROJECT,'metadata_only':True,'read_only':True}
    for name,sql in QUERIES.items():
        evidence[name]=query(sql)
        print(name+': '+str(len(evidence[name]))+' rows',flush=True)
    # Retain only the schema exposure setting; other configuration is not saved.
    evidence['api_schema_settings']=[r for r in evidence['api_schema_settings'] if r['setting'].startswith('pgrst.db_schemas=')]
    path=Path(__file__).with_name('production-preflight.json')
    path.write_text(json.dumps(evidence,indent=2)+'\n')
    print(json.dumps({'evidence':str(path),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}))

if __name__=='__main__':
    try: main()
    except Exception as e: raise SystemExit('Read-only preflight failed: '+type(e).__name__)
