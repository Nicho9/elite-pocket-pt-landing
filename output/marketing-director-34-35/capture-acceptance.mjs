// Release evidence only. No tool execution, token issuance or database mutations.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
const root = new URL('../../', import.meta.url);
const config = JSON.parse(readFileSync(new URL('staging/marketing-mcp/.local/config.json', root), 'utf8'));
if (config.database.host !== '127.0.0.1' || config.database.port !== 55432 || config.database.database !== 'eppt_marketing_mcp_staging') throw new Error('Wrong isolated database');
let password;
try { password = execFileSync('/usr/bin/security', ['find-generic-password','-s','elite-pocket-pt-organic-staging-db','-a','nicho','-w'], {encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim(); }
catch { throw new Error('Staging Keychain access unavailable'); }
const db = new pg.Client({...config.database, user:'nicho', password});
const draftId = 'c67016db-4770-4b44-bd85-638bf4898352', reportId = 'f651c003-d484-46d7-830f-7beeb35fd1a9';
const evidence = {captured_at:new Date().toISOString(), user_reported_run:{start:'2026-12-13T08:56:26Z',end:'2026-12-13T08:57:46Z',identity:'Actual Marketing Director Dot',owner_intervention:false}, database:'eppt_marketing_mcp_staging', read_only:true};
try {
  await db.connect(); await db.query('BEGIN READ ONLY');
  const query = async (name,sql,args=[]) => { evidence[name]=(await db.query(sql,args)).rows; };
  await query('recommendation', 'SELECT id,subject,idempotency_key,payload_hash,payload,status,created_at,payload_version,evidence_snapshot,review_status,review_version,reviewed_at FROM mcp.drafts WHERE id=$1',[draftId]);
  await query('report', 'SELECT id,subject,created_at,body FROM mcp.report_snapshots WHERE id=$1',[reportId]);
  await query('duplicates', 'SELECT count(*)::int AS count,array_agg(id) AS ids FROM mcp.drafts WHERE (subject,idempotency_key) IN (SELECT subject,idempotency_key FROM mcp.drafts WHERE id=$1)',[draftId]);
  await query('audit', `SELECT id,at,request_id,event,outcome,subject,grant_id,draft_id FROM mcp.audit WHERE draft_id=$1 OR (grant_id IN (SELECT DISTINCT grant_id FROM mcp.audit WHERE draft_id=$1) AND at BETWEEN '2026-12-13T08:40:00Z' AND '2026-12-13T08:58:00Z') ORDER BY id`,[draftId]);
  await query('grants', 'SELECT id,subject,client_id,resource,scopes,expires_at,revoked_at FROM mcp.grants WHERE id IN (SELECT DISTINCT grant_id FROM mcp.audit WHERE draft_id=$1)',[draftId]);
  await query('runtime_role', "SELECT rolname,rolsuper,rolcreatedb,rolcreaterole,rolinherit,rolbypassrls,rolreplication,rolconnlimit FROM pg_roles WHERE rolname='eppt_mcp_runtime'");
  await query('memberships', "SELECT r.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid WHERE m.member='eppt_mcp_runtime'::regrole");
  await query('tables', `SELECT c.relname,c.relrowsecurity,has_table_privilege('eppt_mcp_runtime',c.oid,'SELECT') AS can_select,has_table_privilege('eppt_mcp_runtime',c.oid,'INSERT') AS can_insert,has_table_privilege('eppt_mcp_runtime',c.oid,'UPDATE') AS can_update,has_table_privilege('eppt_mcp_runtime',c.oid,'DELETE') AS can_delete,has_table_privilege('eppt_mcp_runtime',c.oid,'TRUNCATE') AS can_truncate FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='mcp' AND c.relkind='r' ORDER BY c.relname`);
  await query('draft_columns', `SELECT a.attname,has_column_privilege('eppt_mcp_runtime',a.attrelid,a.attnum,'INSERT') AS can_insert,has_column_privilege('eppt_mcp_runtime',a.attrelid,a.attnum,'UPDATE') AS can_update FROM pg_attribute a WHERE a.attrelid='mcp.drafts'::regclass AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum`);
  await query('external_relations', `SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('mcp','pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r','v','m','f','p') AND has_schema_privilege('eppt_mcp_runtime',n.oid,'USAGE') AND (has_table_privilege('eppt_mcp_runtime',c.oid,'SELECT') OR has_table_privilege('eppt_mcp_runtime',c.oid,'INSERT') OR has_table_privilege('eppt_mcp_runtime',c.oid,'UPDATE') OR has_table_privilege('eppt_mcp_runtime',c.oid,'DELETE'))`);
  await query('definer_functions', `SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS arguments FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog','information_schema') AND has_schema_privilege('eppt_mcp_runtime',n.oid,'USAGE') AND has_function_privilege('eppt_mcp_runtime',p.oid,'EXECUTE') ORDER BY 1,2`);
  await query('review_permission', `SELECT r,has_function_privilege(r,'public.marketing_director_review_v1(uuid,text,integer,uuid)','EXECUTE') AS can_review FROM unnest(ARRAY['eppt_mcp_runtime','anon','authenticated','service_role']) r`);
  await query('schema_create', "SELECT nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname<>'information_schema' AND has_schema_privilege('eppt_mcp_runtime',oid,'CREATE')");
  await query('triggers', "SELECT tgname,pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='mcp' AND NOT t.tgisinternal");
  await query('constraints', "SELECT conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='mcp.drafts'::regclass ORDER BY conname");
  await db.query('ROLLBACK');
  writeFileSync(new URL('actual-dot-acceptance.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify({drafts:evidence.recommendation.length,reports:evidence.report.length,duplicates:evidence.duplicates,audit:evidence.audit,role:evidence.runtime_role,external_relations:evidence.external_relations,definer_functions:evidence.definer_functions,review_permission:evidence.review_permission,schema_create:evidence.schema_create,triggers:evidence.triggers}));
} finally { await db.end(); }
