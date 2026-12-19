import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import assert from 'node:assert/strict';
import { fixtures, accountId, adminId, memberId } from '../../staging/marketing-mcp/test/contracts-fixture.mjs';
import { createRpcStore } from '../../src/lib/marketing-director/rpc-store.mjs';

export async function setup() {
  // Fixed local endpoint + verified data directory, never an environment-provided URL.
  const socket = process.env.EPPT_MCP_TEST_SOCKET;
  if (socket) assert.match(socket, /^\/private\/tmp\/eppt-meta-[\w-]+$/);
  let password;
  if (!socket) try { password = execFileSync('/usr/bin/security', ['find-generic-password','-s','elite-pocket-pt-organic-staging-db','-a','nicho','-w'], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }).trim(); }
  catch { throw new Error('Local staging Keychain credential unavailable'); }
  const options = socket ? { host: socket, port: 55828, user: 'postgres', connectionTimeoutMillis: 3000 } : { host: '127.0.0.1', port: 55432, user: 'nicho', password, connectionTimeoutMillis: 3000 };
  const control = new pg.Client({ ...options, database: 'eppt_marketing_mcp_staging' }); await control.connect();
  assert.equal((await control.query('SHOW data_directory')).rows[0].data_directory, socket ? socket + '/db' : `${process.env.HOME}/eppt-organic-staging/db`);
  if (socket) assert.equal((await control.query('SHOW listen_addresses')).rows[0].listen_addresses, '');
  const database = `eppt_mcp_gateway_test_${process.pid}`;
  await control.query(`CREATE DATABASE ${database}${socket ? " TEMPLATE paid_fixture" : ""}`); await control.end();
  const pool = new pg.Pool({ ...options, database, max: 8 });
  const admin = await pool.connect();
  await admin.query(`CREATE SCHEMA fixture; CREATE TABLE fixture.contracts(name text PRIMARY KEY, body jsonb NOT NULL);
    CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE public."User"(id uuid PRIMARY KEY,role text NOT NULL);
    GRANT USAGE ON SCHEMA public,auth TO authenticated,service_role,anon;
    CREATE TABLE public.shared_sentinel(id integer); GRANT SELECT ON public.shared_sentinel TO PUBLIC;
    CREATE FUNCTION public.shared_function() RETURNS integer LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;`);
  const sharedAcl = async () => (await admin.query("SELECT c.relacl::text AS acl FROM pg_class c WHERE c.oid='public.shared_sentinel'::regclass UNION ALL SELECT p.proacl::text FROM pg_proc p WHERE p.oid='public.shared_function()'::regprocedure")).rows;
  const before = await sharedAcl();
  await admin.query('INSERT INTO public."User" VALUES($1,\'admin\'),($2,\'member\')',[adminId,memberId]);
  for (const [name, body] of Object.entries(fixtures)) await admin.query('INSERT INTO fixture.contracts VALUES($1,$2)',[name,JSON.stringify(body)]);
  const functions = { business:'marketing_business_dashboard_v1',commercial:'marketing_commercial_report_v1',payments:'marketing_historical_payments_v1',funnel:'marketing_acquisition_funnel_v1',newsletter:'marketing_newsletter_campaigns_v1',webinars:'marketing_webinar_activity_v1',consultations:'marketing_consultation_activity_v1' };
  for (const [name, fn] of Object.entries(functions)) await admin.query(`CREATE FUNCTION public.${fn}(${name==='funnel'?'p_from timestamptz DEFAULT NULL,p_to timestamptz DEFAULT NULL,p_campaign_id uuid DEFAULT NULL':''}) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT body FROM fixture.contracts WHERE name='${name}' $$`);
  await admin.query(`CREATE FUNCTION public.marketing_organic_report_v1(p_section text DEFAULT 'accounts',p_account uuid DEFAULT NULL,p_publication uuid DEFAULT NULL,p_from date DEFAULT NULL,p_to date DEFAULT NULL)
    RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT body FROM fixture.contracts WHERE name=CASE p_section WHEN 'accounts' THEN 'organic_accounts' ELSE 'organic_account' END $$;`);
  for (const file of ['core','workflow','gateway']) await admin.query(readFileSync(new URL(`../../docs/sql/marketing-director-${file}.proposed.sql`,import.meta.url),'utf8'));
  assert.deepEqual(await sharedAcl(),before);
  await admin.query('INSERT INTO mcp.organic_permissions(account_id,permitted) VALUES($1,true)',[accountId]);
  const store = createRpcStore(async (name, args) => {
    assert.match(name,/^(marketing_director_[a-z_]+_internal_v1|marketing_paid_report_v1)$/);
    const entries = Object.entries(args); entries.forEach(([key])=>assert.match(key,/^p_[a-z_]+$/));
    const client = await pool.connect();
    try {
      await client.query('BEGIN'); await client.query('SET LOCAL ROLE service_role');
      const r = await client.query(`SELECT public.${name}(${entries.map(([key],i)=>`${key} => $${i+1}`).join(',')}) AS data`,entries.map(([,value])=>value));
      await client.query('COMMIT'); return {data:r.rows[0].data,error:null};
    } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  });
  return { admin, pool, store, database, async close() {
    admin.release(); await pool.end();
    const c = new pg.Client({...options,database:'eppt_marketing_mcp_staging'}); await c.connect();
    await c.query(`DROP DATABASE ${database}`); await c.end();
  } };
}
