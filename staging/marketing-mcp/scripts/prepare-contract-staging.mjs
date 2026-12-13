import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { fixtures, accountId, adminId, memberId } from '../test/contracts-fixture.mjs';

const password = execFileSync('/usr/bin/security', ['find-generic-password', '-s', 'elite-pocket-pt-organic-staging-db', '-a', 'nicho', '-w'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const db = new pg.Client({ host: '127.0.0.1', port: 55432, database: 'eppt_marketing_mcp_staging', user: 'nicho', password });
await db.connect();
try {
  if ((await db.query('SHOW data_directory')).rows[0].data_directory !== `${process.env.HOME}/eppt-organic-staging/db` ||
    (await db.query('SELECT current_database() AS name')).rows[0].name !== 'eppt_marketing_mcp_staging') throw new Error('Wrong isolated database');
  await db.query(`CREATE SCHEMA IF NOT EXISTS fixture; REVOKE ALL ON SCHEMA fixture FROM PUBLIC;
    CREATE TABLE IF NOT EXISTS fixture.contracts(name text PRIMARY KEY,body jsonb NOT NULL);
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE IF NOT EXISTS public."User"(id uuid PRIMARY KEY,role text NOT NULL);
    DO $$ BEGIN
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
    END $$;
    GRANT USAGE ON SCHEMA public,auth TO authenticated;`);
  await db.query('INSERT INTO public."User" VALUES($1,\'admin\'),($2,\'member\') ON CONFLICT(id) DO NOTHING', [adminId, memberId]);
  for (const [name, body] of Object.entries(fixtures)) await db.query('INSERT INTO fixture.contracts VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET body=excluded.body', [name, JSON.stringify(body)]);
  const functions = { business: 'marketing_business_dashboard_v1', commercial: 'marketing_commercial_report_v1', payments: 'marketing_historical_payments_v1',
    funnel: 'marketing_acquisition_funnel_v1', newsletter: 'marketing_newsletter_campaigns_v1', webinars: 'marketing_webinar_activity_v1', consultations: 'marketing_consultation_activity_v1' };
  for (const [name, fn] of Object.entries(functions)) {
    const args = name === 'funnel' ? 'p_from timestamptz DEFAULT NULL,p_to timestamptz DEFAULT NULL,p_campaign_id uuid DEFAULT NULL' : '';
    await db.query(`CREATE OR REPLACE FUNCTION public.${fn}(${args}) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT body FROM fixture.contracts WHERE name='${name}' $$`);
    await db.query(`REVOKE ALL ON FUNCTION public.${fn}(${name === 'funnel' ? 'timestamptz,timestamptz,uuid' : ''}) FROM PUBLIC`);
  }
  await db.query(`CREATE OR REPLACE FUNCTION public.marketing_organic_report_v1(p_section text DEFAULT 'accounts',p_account uuid DEFAULT NULL,p_publication uuid DEFAULT NULL,p_from date DEFAULT NULL,p_to date DEFAULT NULL)
    RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT body FROM fixture.contracts WHERE name=CASE p_section WHEN 'accounts' THEN 'organic_accounts' ELSE 'organic_account' END $$;
    REVOKE ALL ON FUNCTION public.marketing_organic_report_v1(text,uuid,uuid,date,date) FROM PUBLIC;`);
  const installed = (await db.query("SELECT to_regprocedure('public.marketing_director_review_v1(uuid,text,integer,uuid)') IS NOT NULL AS installed")).rows[0].installed;
  if (!installed) {
    await db.query(readFileSync(new URL('../../../docs/sql/marketing-director-core.proposed.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../../docs/sql/marketing-director-workflow.proposed.sql', import.meta.url), 'utf8'));
  } else {
    // Refresh only our additive functions while iterating on this isolated fixture.
    const sql = readFileSync(new URL('../../../docs/sql/marketing-director-workflow.proposed.sql', import.meta.url), 'utf8');
    for (const statement of sql.matchAll(/CREATE FUNCTION (?:mcp\.report_contract_v1|public\.marketing_director_[a-z_0-9]+)[\s\S]*?END \$\$;/g))
      await db.query(statement[0].replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION'));
    const constraint = sql.match(/ALTER TABLE mcp\.drafts ADD CONSTRAINT marketing_director_payload CHECK \([\s\S]*?\n\);/)[0];
    await db.query('BEGIN');
    try { await db.query('ALTER TABLE mcp.drafts DROP CONSTRAINT marketing_director_payload'); await db.query(constraint); await db.query('COMMIT'); }
    catch(e) { await db.query('ROLLBACK'); throw e; }
  }
  await db.query('INSERT INTO mcp.organic_permissions(account_id,permitted) VALUES($1,true) ON CONFLICT(account_id) DO UPDATE SET permitted=true', [accountId]);
  console.log('Contract fixtures and recommendation schema prepared in eppt_marketing_mcp_staging only. Existing accepted connectivity records retained.');
} finally { await db.end(); }
