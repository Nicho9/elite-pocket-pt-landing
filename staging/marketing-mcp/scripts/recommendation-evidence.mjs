// Correlate a known Dot acceptance key with this isolated staging database.
// Server evidence must be paired with the actual Marketing Director Dot run.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import pg from 'pg';
const key=process.argv[2];
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key??''))throw new Error('Provide the acceptance idempotency UUID only');
const config=JSON.parse(readFileSync(new URL('../.local/config.json',import.meta.url),'utf8'));
if(config.database.host!=='127.0.0.1'||config.database.port!==55432||config.database.database!=='eppt_marketing_mcp_staging')throw new Error('Wrong isolated database');
const password=execFileSync('/usr/bin/security',['find-generic-password','-s','elite-pocket-pt-organic-staging-db','-a','nicho','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const db=new pg.Client({...config.database,user:'nicho',password});await db.connect();
try {
  await db.query('BEGIN READ ONLY');
  const drafts=(await db.query(`SELECT id,status,review_status,review_version,payload_version,created_at,idempotency_key,
    payload,evidence_snapshot FROM mcp.drafts WHERE idempotency_key=$1`,[key])).rows;
  const ids=drafts.map(d=>d.id);
  const events=(await db.query(`SELECT id,at,request_id,event,outcome,grant_id,draft_id FROM mcp.audit
    WHERE draft_id=ANY($1::uuid[]) ORDER BY id`,[ids])).rows;
  const grants=(await db.query(`SELECT id,client_id,resource,scopes,expires_at,revoked_at FROM mcp.grants
    WHERE id=ANY($1::uuid[])`,[events.map(e=>e.grant_id).filter(Boolean)])).rows;
  await db.query('COMMIT');
  const evidence={captured_at:new Date().toISOString(),key,drafts,events,grants,
    note:'Isolated synthetic staging evidence only. Requires the actual Dot run and unattended/prompt record; no caller identity inferred from SQL alone.'};
  const dir=new URL('../../../output/marketing-director-34-35/',import.meta.url);mkdirSync(dir,{recursive:true});
  writeFileSync(new URL(`dot-${key}.json`,dir),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify({draft_count:drafts.length,ids,created:events.filter(e=>e.outcome==='created').length,replayed:events.filter(e=>e.outcome==='replayed').length}));
} finally {await db.end();}
