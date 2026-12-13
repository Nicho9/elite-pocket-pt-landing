import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { createApp, hash } from '../src/app.mjs';
import { openDatabase } from '../src/store.mjs';
import { createReportingAdapter, databaseContracts } from '../../../src/lib/marketing-director/reporting.mjs';
import { readInput, submitInput } from '../../../src/lib/marketing-director/validation.mjs';
import { fixtures, at, trafficFixture, recommendation, adminId, memberId, blockedId } from './contracts-fixture.mjs';

const config = JSON.parse(readFileSync(new URL('../.local/config.json', import.meta.url), 'utf8'));
const pool = openDatabase(config.database);
const password = execFileSync('/usr/bin/security', ['find-generic-password','-s','elite-pocket-pt-organic-staging-db','-a','nicho','-w'], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }).trim();
const admin = new pg.Client({ ...config.database, user: 'nicho', password });
const app = createApp(config, pool, { traffic: async period => trafficFixture(period) });
const access = randomBytes(32).toString('base64url'), subject = `workflow-test-${randomUUID()}`;
const request = (name, args) => new Request(`${config.origin}/mcp`, { method: 'POST', headers: {
  Authorization: `Bearer ${access}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
}, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
async function call(name, args, handler = app) { return (await (await handler(request(name, args))).json()).result; }
before(async () => {
  await admin.connect();
  assert.equal((await admin.query('SELECT current_database() AS name')).rows[0].name, 'eppt_marketing_mcp_staging');
  const id = randomUUID();
  await admin.query("INSERT INTO mcp.grants VALUES($1,$2,$3,$4,ARRAY['marketing:read','marketing:submit'],now()+interval '1 hour',NULL)", [id,subject,config.clientId,`${config.origin}/mcp`]);
  await admin.query("INSERT INTO mcp.tokens(hash,grant_id,kind,scopes,expires_at) VALUES($1,$2,'access',ARRAY['marketing:read','marketing:submit'],now()+interval '1 hour')", [hash(access),id]);
});
beforeEach(async () => { await admin.query('DELETE FROM mcp.limits'); });
after(async () => {
  await admin.query('UPDATE mcp.grants SET revoked_at=now() WHERE subject=$1', [subject]);
  await pool.end(); await admin.end();
});
async function asUser(user, fn) {
  await admin.query('BEGIN');
  try {
    await admin.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[user ?? '']);
    await admin.query('SET LOCAL ROLE authenticated');
    const value = await fn(); await admin.query('COMMIT'); return value;
  } catch(e) { await admin.query('ROLLBACK'); throw e; }
}
const review = (id,status,version,requestId=randomUUID(),user=adminId) => asUser(user, () => admin.query('SELECT public.marketing_director_review_v1($1,$2,$3,$4) AS result',[id,status,version,requestId]));
async function saveDraft() {
  const report = (await call('get_marketing_report', {})).structuredContent;
  const input = { idempotency_key: randomUUID(), ...recommendation(report.report_id) };
  const result = (await call('submit_marketing_recommendation', input)).structuredContent;
  assert.ok(result?.recommendation_id);
  return { id: result.recommendation_id, input, report };
}

test('all seven real contract adapters preserve amounts, nulls, periods and freshness; strip extra and restricted data', async () => {
  const result = await call('get_marketing_report', { acquisition_from:'2026-12-01', acquisition_to:'2026-12-07', traffic_period_days:7 });
  const report = result.structuredContent;
  assert.equal(report.schema_version,2);
  for (const section of Object.values(report.sections)) assert.equal(section.status,'available');
  assert.equal(JSON.stringify(report).includes('DO_NOT_RETURN'),false);
  assert.deepEqual(report.sections.commercial.sources[2].data.currencies.map(c => [c.currency,c.verified_transaction_value]), [['AED','2000.10'],['USD','59.97']]);
  assert.equal(report.sections.commercial.sources[1].data.last_successful_sync,'2026-12-12T10:00:00Z');
  assert.equal(report.sections.webinars.sources[0].data.webinars[0].recorded_registrations,null);
  assert.equal(report.sections.acquisition.sources[1].requested_period.from,'2026-11-30T20:00:00.000Z');
  assert.equal(report.sections.acquisition.sources[1].requested_period.to,'2026-12-07T20:00:00.000Z');
  assert.equal(report.sections.traffic.sources[0].data.period_days,7);
  assert.equal(report.sections.traffic.sources[0].data.lifetime,null);
  const organic = report.sections.organic_social.sources[0].data;
  assert.equal(organic.metrics.length,1); assert.equal(organic.metrics[0].retained,true);
  assert.equal(organic.metrics[0].provenance.stale,true); assert.equal(organic.metrics[0].source_as_of,'2026-12-12T00:00:00Z');
  const stored = (await admin.query('SELECT body FROM mcp.report_snapshots WHERE id=$1',[report.report_id])).rows[0].body;
  assert.deepEqual(stored,report);
});
test('source outages, incompatible contracts and unavailable organic permissions fail closed per section', async () => {
  const seen=[];
  const adapter = createReportingAdapter({ queryContract: async (name,args) => { seen.push([name,args]);
    if(name==='newsletter') throw new Error('private provider error DO_NOT_RETURN');
    if(name==='business') return {...fixtures.business,accounts:{paying:'not-a-number'}};
    if(name==='organic_accounts') return {schema_version:1,accounts:[]};
    return fixtures[name];
  }, traffic: async () => { throw new Error(); }, environment:'staging', now:() => new Date(at) });
  const r=await adapter(readInput.parse({acquisition_from:'2026-12-01',acquisition_to:'2026-12-02'}));
  assert.equal(r.sections.commercial.status,'partial');
  for(const name of ['newsletter','traffic','organic_social']) { assert.equal(r.sections[name].status,'unavailable'); assert.equal(r.sections[name].sources[0].data,null); }
  assert.equal(JSON.stringify(r).includes('private provider error'),false);
  assert.deepEqual(seen.find(([n])=>n==='funnel')[1],{from:'2026-11-30T20:00:00.000Z',to:'2026-12-02T20:00:00.000Z'});
  await assert.rejects(databaseContracts(pool)('organic_account',{account:blockedId}), e=>e.code==='42501');
  await assert.rejects(databaseContracts(pool)('customer_export'), e=>e.code==='22023');
});
test('strict inputs and SQL constraints reject invalid dates, evidence, executable fields and null/non-text recommendations', async () => {
  for(const v of [{acquisition_from:'2026-02-30',acquisition_to:'2026-03-01'}, {acquisition_from:'2026-12-01'}, {sections:['traffic','traffic']}, {traffic_period_days:365}]) assert.equal(readInput.safeParse(v).success,false);
  const input={idempotency_key:randomUUID(),...recommendation()};
  for(const v of [{...input,execute:true},{...input,priority:'Urgent'},{...input,supporting_evidence:[]},{...input,commercial_rationale:'bad\u0000content'}]) assert.equal(submitInput.safeParse(v).success,false);
  for(const value of [null,123456789012345]) await assert.rejects(pool.query(
    'INSERT INTO mcp.drafts(id,subject,idempotency_key,payload_hash,payload,payload_version,evidence_snapshot) VALUES($1,$2,$3,$4,$5,2,$6)',
    [randomUUID(),subject,randomUUID(),'synthetic-hash', {...recommendation(),recommendation:value}, JSON.stringify([{value:32}])]), e=>e.code==='23514');
});
test('fabricated, cross-owner, stale, null and restricted evidence cannot create recommendations', async () => {
  const r=(await call('get_marketing_report',{})).structuredContent;
  const base={idempotency_key:randomUUID(),...recommendation(r.report_id)};
  const refs=[{...base.supporting_evidence[0],report_id:randomUUID()}, {...base.supporting_evidence[0],metric_path:'/sources/0/data/accounts/missing'},
    {report_id:r.report_id,section:'webinars',metric_path:'/sources/0/data/webinars/0/recorded_registrations'},
    {report_id:r.report_id,section:'organic_social',metric_path:'/sources/0/data/metrics/1/value'}];
  for(const ref of refs) assert.equal((await call('submit_marketing_recommendation',{...base,supporting_evidence:[ref]})).isError,true);
  await admin.query('UPDATE mcp.report_snapshots SET subject=$2 WHERE id=$1',[r.report_id,'different-owner']);
  assert.equal((await call('submit_marketing_recommendation',base)).isError,true);
  await admin.query("UPDATE mcp.report_snapshots SET subject=$2,created_at=now()-interval '31 days' WHERE id=$1",[r.report_id,subject]);
  assert.equal((await call('submit_marketing_recommendation',base)).isError,true);
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM mcp.drafts WHERE idempotency_key=$1',[base.idempotency_key])).rows[0].n,0);
});
test('rich recommendation persists with resolved evidence; duplicate retry survives a new application and stale report', async () => {
  const {id,input,report}=await saveDraft();
  const d=(await admin.query('SELECT * FROM mcp.drafts WHERE id=$1',[id])).rows[0];
  assert.equal(d.review_status,'New'); assert.equal(d.payload_version,2); assert.equal(d.evidence_snapshot[0].value,32);
  assert.equal(d.evidence_snapshot[0].source.data.as_of,at);
  await admin.query("UPDATE mcp.report_snapshots SET created_at=now()-interval '31 days' WHERE id=$1",[report.report_id]);
  const freshApp=createApp(config,pool);
  assert.equal((await call('submit_marketing_recommendation',input,freshApp)).structuredContent.recommendation_id,id);
});
test('admin review supports all statuses, optimistic concurrency and idempotency, with no execution or draft mutation', async () => {
  const {id}=await saveDraft();
  const original=(await admin.query('SELECT payload,evidence_snapshot FROM mcp.drafts WHERE id=$1',[id])).rows[0];
  await assert.rejects(review(id,'Accepted',1,randomUUID(),memberId),e=>e.code==='42501');
  await assert.rejects(review(id,'Accepted',1,randomUUID(),null),e=>e.code==='42501');
  let version=1;
  for(const status of ['Reviewed','Accepted','Dismissed','New']) {
    const key=randomUUID(), r=(await review(id,status,version,key)).rows[0].result;
    assert.equal(r.review_status,status); assert.equal(r.executes_actions,false); assert.equal(r.review_version,version+1);
    assert.deepEqual((await review(id,status,version,key)).rows[0].result,r);
    await assert.rejects(review(id,'Reviewed',version),e=>e.code==='40001');
    version++;
  }
  const final=(await admin.query('SELECT status,payload,evidence_snapshot FROM mcp.drafts WHERE id=$1',[id])).rows[0];
  assert.equal(final.status,'draft'); assert.deepEqual(final.payload,original.payload); assert.deepEqual(final.evidence_snapshot,original.evidence_snapshot);
  assert.equal((await admin.query("SELECT count(*)::int AS n FROM mcp.audit WHERE draft_id=$1 AND event='recommendation_review'",[id])).rows[0].n,4);
});
test('admin listing is scoped, cursor paginated and excludes legacy connectivity drafts', async () => {
  await saveDraft(); await saveDraft();
  const list=(status=null,before=null,id=null)=>asUser(adminId,()=>admin.query('SELECT public.marketing_director_recommendations_v1($1,$2,$3,1) AS result',[status,before,id]));
  await assert.rejects(asUser(memberId,()=>admin.query('SELECT public.marketing_director_recommendations_v1()')),e=>e.code==='42501');
  const first=(await list()).rows[0].result.items; assert.equal(first.length,2);
  const second=(await list(null,first[0].created_at,first[0].id)).rows[0].result.items;
  assert.equal(second[0].id,first[1].id); assert.ok(!second.some(d=>d.id===first[0].id));
  assert.ok(first.every(d=>d.payload.supporting_evidence && d.id!=='d761a0af-ccfb-450e-9426-eb929cfec285'));
  assert.ok((await list('New')).rows[0].result.items.every(d=>d.review_status==='New'));
});
test('MCP runtime cannot review, set Accepted, change evidence, read source tables or bypass permitted accounts', async () => {
  const {id}=await saveDraft();
  for(const [sql,args] of [
    ['SELECT public.marketing_director_review_v1($1,\'Accepted\',1,$2)',[id,randomUUID()]],
    ["UPDATE mcp.drafts SET review_status='Accepted' WHERE id=$1",[id]],
    ['UPDATE mcp.report_snapshots SET body=\'{}\' WHERE subject=$1',[subject]],
    ['SELECT * FROM fixture.contracts',[]],['SELECT * FROM public."User"',[]],['SELECT * FROM mcp.organic_permissions',[]],
    ["INSERT INTO mcp.drafts(id,subject,idempotency_key,payload_hash,payload,review_status) VALUES($1,'x',$2,'hash','{}','Accepted')",[randomUUID(),randomUUID()]],
  ]) await assert.rejects(pool.query(sql,args),e=>e.code==='42501');
});
test('review and report snapshot are atomic with audit logging', async () => {
  const {id}=await saveDraft();
  await admin.query(`CREATE FUNCTION fixture.reject_review_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.event='recommendation_review' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER test_review_audit BEFORE INSERT ON mcp.audit FOR EACH ROW EXECUTE FUNCTION fixture.reject_review_audit()`);
  try { await assert.rejects(review(id,'Accepted',1));
    assert.equal((await admin.query('SELECT review_status FROM mcp.drafts WHERE id=$1',[id])).rows[0].review_status,'New');
  } finally { await admin.query('DROP TRIGGER test_review_audit ON mcp.audit; DROP FUNCTION fixture.reject_review_audit()'); }
  const before=(await admin.query('SELECT count(*)::int AS n FROM mcp.report_snapshots WHERE subject=$1',[subject])).rows[0].n;
  await admin.query('REVOKE INSERT ON mcp.audit FROM eppt_mcp_runtime');
  try { assert.equal((await call('get_marketing_report',{})).isError,true);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM mcp.report_snapshots WHERE subject=$1',[subject])).rows[0].n,before);
  } finally { await admin.query('GRANT INSERT ON mcp.audit TO eppt_mcp_runtime'); }
});
test('hosted mount advertises exact HTTPS OAuth/resource routes and rejects foreign hosts', async () => {
  const origin='https://marketing.example.test', mounted=createApp({...config,origin,environment:'production',basePath:'/api/marketing-director'},pool);
  const metadata=await (await mounted(new Request(`${origin}/.well-known/oauth-protected-resource/api/marketing-director/mcp`))).json();
  assert.equal(metadata.resource,`${origin}/api/marketing-director/mcp`);
  const oauth=await (await mounted(new Request(`${origin}/.well-known/oauth-authorization-server`))).json();
  assert.equal(oauth.token_endpoint,`${origin}/api/marketing-director/oauth/token`);
  assert.equal((await mounted(new Request(`${origin}/api/marketing-director/mcp`))).status,401);
  assert.equal((await mounted(new Request('https://evil.example.test/api/marketing-director/mcp'))).status,403);
});
