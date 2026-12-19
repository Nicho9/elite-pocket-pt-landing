import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { setup } from './fixture.mjs';
import { createGateway } from '../../src/lib/marketing-director/gateway.mjs';
import { createOAuth } from '../../src/lib/marketing-director/oauth.mjs';
import { createHostedStore } from '../../src/lib/marketing-director/rpc-store.mjs';
import { hash, randomSecret, canonicalHash } from '../../src/lib/marketing-director/gateway-security.mjs';
import { createTransport } from '../../services/marketing-director-mcp/lib/transport.mjs';
import { transportConfig } from '../../services/marketing-director-mcp/lib/config.mjs';
import { readInput, submitInput } from '../../src/lib/marketing-director/validation.mjs';
import * as wire from '../../services/marketing-director-mcp/lib/validation.mjs';
import { recommendation, trafficFixture, blockedId, adminId } from '../../staging/marketing-mcp/test/contracts-fixture.mjs';
const owner = randomSecret(), clientSecret = randomSecret(), gatewayKey = randomSecret();
const config = { origin:'https://www.elitepocketpt.com',resource:'https://mcp.elitepocketpt.com/mcp',environment:'staging',clientId:'eppt-marketing-production',
  redirectUris:['https://chatgpt.com/connector/oauth/gateway-test'],ownerSecretHash:hash(owner),clientSecretHash:hash(clientSecret),gatewayKeyHash:hash(gatewayKey) };
const transportOptions = { resource:config.resource,issuer:config.origin,gateway:`${config.origin}/api/internal/marketing-director`,gatewayKey };
let db, gateway, oauth, transport;
before(async()=>{db=await setup();gateway=createGateway(config,db.store,{traffic:async p=>trafficFixture(p)});oauth=createOAuth(config,db.store);
  transport=createTransport(transportOptions,async(url,init)=>gateway(new Request(url,init)));});
beforeEach(async()=>{await db.admin.query('DELETE FROM mcp.limits');});
after(async()=>{if(db)await db.close();});
async function grant(scopes=['marketing:read','marketing:submit'], subject=randomUUID(), overrides={}) {
  const id=randomUUID(),access=randomSecret(),refresh=randomSecret();
  await db.admin.query("INSERT INTO mcp.grants VALUES($1,$2,$3,$4,$5,now()+interval '1 hour',$6)",[id,subject,overrides.client??config.clientId,overrides.resource??config.resource,scopes,overrides.revoked?new Date():null]);
  for(const [token,kind] of [[access,'access'],[refresh,'refresh']]) await db.admin.query("INSERT INTO mcp.tokens(hash,grant_id,kind,scopes,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 hour')",[hash(token),id,kind,scopes]);
  return {id,access,refresh,subject};
}
const rawGateway=(token,body,key=gatewayKey,headers={})=>new Request(transportOptions.gateway,{method:'POST',headers:{authorization:`Bearer ${token}`,'x-eppt-mcp-gateway-key':key,'content-type':'application/json',...headers},body:JSON.stringify(body)});
async function call(g,operation,input,handler=gateway){const r=await handler(rawGateway(g.access,{operation,...(input===undefined?{}:{input})}));return {status:r.status,body:await r.json()};}
async function save(g=undefined){g??=await grant();const report=await call(g,'get_marketing_report',{});assert.equal(report.status,200);const input={idempotency_key:randomUUID(),...recommendation(report.body.report_id)};const draft=await call(g,'submit_marketing_recommendation',input);assert.equal(draft.status,200);return {g,report:report.body,input,draft:draft.body};}
const tokenRequest=p=>new Request(`${config.origin}/api/marketing-director/oauth/token`,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.clientId,client_secret:clientSecret,resource:config.resource,...p})});
async function exchangeCode(){
  const verifier=randomSecret(),challenge=createHash('sha256').update(verifier).digest('base64url');
  const query=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirectUris[0],response_type:'code',resource:config.resource,scope:'marketing:read marketing:submit',code_challenge_method:'S256',code_challenge:challenge,state:randomSecret()});
  const consent=await oauth(new Request(`${config.origin}/api/marketing-director/oauth/authorize?${query}`));assert.equal(consent.status,200);
  const nonce=(await consent.text()).match(/name="nonce" value="([^"]+)"/)[1];
  const approve=await oauth(new Request(`${config.origin}/api/marketing-director/oauth/authorize`,{method:'POST',headers:{origin:config.origin,cookie:`__Host-mcp-consent=${nonce}`,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({nonce,decision:'approve',owner_secret:owner})}));
  assert.equal(approve.status,303);const code=new URL(approve.headers.get('location')).searchParams.get('code');
  const params={grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:config.redirectUris[0]};
  const r=await oauth(tokenRequest(params));assert.equal(r.status,200);return {params,tokens:await r.json()};
}

test('isolated deployment rejects broad credentials and pins all HTTPS targets; wire schemas retain parity',()=>{
  const env={EPPT_MCP_RESOURCE:config.resource,EPPT_MCP_AUTHORIZATION_SERVER:config.origin,EPPT_MCP_GATEWAY_URL:transportOptions.gateway,EPPT_MCP_GATEWAY_KEY:gatewayKey};
  assert.deepEqual(transportConfig(env),transportOptions);
  for(const name of ['SUPABASE_SERVICE_ROLE_KEY','SB_SERVICE_ROLE_KEY','EPPT_MCP_DB_PASSWORD','EPPT_MCP_OWNER_SECRET_HASH','STRIPE_SECRET_KEY'])assert.throws(()=>transportConfig({...env,[name]:'synthetic'}));
  assert.throws(()=>transportConfig({...env,EPPT_MCP_GATEWAY_URL:'https://elsewhere.test'}));
  assert.deepEqual(readInput.parse({}),wire.readInput.parse({}));
  const input={idempotency_key:randomUUID(),...recommendation()};assert.deepEqual(submitInput.parse(input),wire.submitInput.parse(input));
  assert.equal(wire.submitInput.safeParse({...input,execute:true}).success,false);
});
test('gateway independently requires both credentials, exact audience/client, live grant, and per-operation scope',async()=>{
  const g=await grant(),read=await grant(['marketing:read']),submit=await grant(['marketing:submit']);
  assert.equal((await gateway(rawGateway(g.access,{operation:'authenticate'},randomSecret()))).status,401);
  assert.equal((await gateway(rawGateway(randomSecret(),{operation:'authenticate'}))).status,401);
  for(const overrides of [{resource:'https://elsewhere.test/mcp'},{client:'other-client'},{revoked:true}])assert.equal((await call(await grant(undefined,undefined,overrides),'authenticate')).status,401);
  assert.equal((await call(read,'submit_marketing_recommendation',{idempotency_key:randomUUID(),...recommendation()})).status,403);
  assert.equal((await call(submit,'get_marketing_report',{})).status,403);
  await db.admin.query("UPDATE mcp.tokens SET expires_at=now()-interval '1 second' WHERE hash=$1",[hash(g.access)]);
  assert.equal((await call(g,'authenticate')).status,401);
});
test('gateway rejects arbitrary execution targets, forged identity/status/snapshot and oversized bodies',async()=>{
  const g=await grant();
  for(const body of [{operation:'review',input:{}},{operation:'get_marketing_report',input:{},rpc:'shared_function'},
    {operation:'authenticate',subject:'admin'},{operation:'get_marketing_report',input:{sql:'SELECT *'}},
    {operation:'submit_marketing_recommendation',input:{idempotency_key:randomUUID(),...recommendation(),review_status:'Accepted'}},
    {operation:'get_marketing_report',input:{report:{sections:{}}}}])assert.equal((await gateway(rawGateway(g.access,body))).status,400);
  assert.equal((await gateway(rawGateway(g.access,{operation:'authenticate'},gatewayKey,{origin:'https://evil.test'}))).status,403);
  assert.equal((await gateway(rawGateway(g.access,{operation:'authenticate',padding:'x'.repeat(17000)}))).status,413);
});
test('trusted backend filters raw source payloads, checks organic permissions, and commits only aggregate snapshots',async()=>{
  const g=await grant();const {body:r,status}=await call(g,'get_marketing_report',{});assert.equal(status,200);
  assert.equal(JSON.stringify(r).includes('DO_NOT_RETURN'),false);assert.equal(Object.keys(r.sections).length,8);
  assert.equal(r.sections.commercial.sources[0].data.accounts.paying,32);
  const stored=(await db.admin.query('SELECT body FROM mcp.report_snapshots WHERE id=$1',[r.report_id])).rows[0].body;assert.deepEqual(stored,r);
  await assert.rejects(db.store.source({p_hash:hash(g.access),p_client:config.clientId,p_resource:config.resource,p_request_id:randomUUID(),p_section:'organic_account',p_from:null,p_to:null,p_account:blockedId}));
  await assert.rejects(db.store.source({p_hash:hash(g.access),p_client:config.clientId,p_resource:config.resource,p_request_id:randomUUID(),p_section:'customer_export',p_from:null,p_to:null,p_account:null}));
});
test('revocation during a provider read prevents snapshot commit and response',async()=>{
  const g=await grant();const delayed=createGateway(config,db.store,{traffic:async p=>{await db.admin.query('UPDATE mcp.grants SET revoked_at=now() WHERE id=$1',[g.id]);return trafficFixture(p);}});
  assert.equal((await call(g,'get_marketing_report',{sections:['traffic']},delayed)).status,401);
  assert.equal((await db.admin.query('SELECT count(*)::int AS n FROM mcp.report_snapshots WHERE subject=$1',[g.subject])).rows[0].n,0);
});
test('concurrent duplicate submissions across grants yield one durable advisory draft and replay audit',async()=>{
  const g=await grant(),second=await grant(undefined,g.subject),r=await call(g,'get_marketing_report',{});
  const input={idempotency_key:randomUUID(),...recommendation(r.body.report_id)};
  const results=await Promise.all([call(g,'submit_marketing_recommendation',input),call(second,'submit_marketing_recommendation',input)]);
  assert.ok(results.every(r=>r.status===200));assert.equal(results[0].body.recommendation_id,results[1].body.recommendation_id);
  const id=results[0].body.recommendation_id;
  const d=(await db.admin.query('SELECT * FROM mcp.drafts WHERE id=$1',[id])).rows[0];assert.equal(d.status,'draft');assert.equal(d.review_status,'New');assert.equal(d.evidence_snapshot[0].value,32);
  assert.deepEqual((await db.admin.query("SELECT outcome FROM mcp.audit WHERE draft_id=$1 ORDER BY id",[id])).rows.map(r=>r.outcome),['created','replayed']);
  await db.admin.query("UPDATE mcp.report_snapshots SET created_at=now()-interval '31 days' WHERE id=$1",[r.body.report_id]);
  assert.equal((await call(g,'submit_marketing_recommendation',input)).body.recommendation_id,id);
  assert.equal((await call(g,'submit_marketing_recommendation',{...input,priority:'Low'})).status,409);
  assert.equal((await db.admin.query('SELECT count(*)::int AS n FROM mcp.drafts WHERE subject=$1',[g.subject])).rows[0].n,1);
  assert.equal(results[0].body.executes_actions,false);
});
test('new SQL resolves same-owner evidence atomically and denies fabricated/cross-owner references',async()=>{
  const {report}=await save();const g=await grant();
  for(const id of [report.report_id,randomUUID()])assert.equal((await call(g,'submit_marketing_recommendation',{idempotency_key:randomUUID(),...recommendation(id)})).status,422);
});
test('audit failure rolls back new draft and report transactions',async()=>{
  const g=await grant(),r=await call(g,'get_marketing_report',{}),input={idempotency_key:randomUUID(),...recommendation(r.body.report_id)};
  await db.admin.query(`CREATE FUNCTION fixture.reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event IN ('submit_marketing_recommendation','get_marketing_report') THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_audit BEFORE INSERT ON mcp.audit FOR EACH ROW EXECUTE FUNCTION fixture.reject_audit()`);
  try{
    assert.equal((await call(g,'submit_marketing_recommendation',input)).status,503);assert.equal((await call(g,'get_marketing_report',{})).status,503);
    assert.equal((await db.admin.query('SELECT count(*)::int AS n FROM mcp.drafts WHERE subject=$1',[g.subject])).rows[0].n,0);
    assert.equal((await db.admin.query('SELECT count(*)::int AS n FROM mcp.report_snapshots WHERE subject=$1',[g.subject])).rows[0].n,1);
  }finally{await db.admin.query('DROP TRIGGER reject_audit ON mcp.audit; DROP FUNCTION fixture.reject_audit()');}
});
test('new RPC OAuth code/refresh rotation, replay revocation and explicit revoke are atomic and durable',async()=>{
  const {params,tokens}=await exchangeCode();
  assert.equal((await call({access:tokens.access_token},'authenticate')).status,200);
  const refresh=await oauth(tokenRequest({grant_type:'refresh_token',refresh_token:tokens.refresh_token}));assert.equal(refresh.status,200);const next=await refresh.json();
  assert.equal((await oauth(tokenRequest({grant_type:'refresh_token',refresh_token:tokens.refresh_token}))).status,400);
  assert.equal((await call({access:next.access_token},'authenticate')).status,401);
  assert.ok((await db.admin.query("SELECT count(*)::int AS n FROM mcp.audit WHERE event='refresh_replay' AND outcome='revoked'")).rows[0].n>0);
  const another=await exchangeCode();assert.equal((await oauth(tokenRequest(another.params))).status,400);
  assert.equal((await call({access:another.tokens.access_token},'authenticate')).status,401);
  const third=await exchangeCode();
  const revoke=await oauth(new Request(`${config.origin}/api/marketing-director/oauth/revoke`,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.clientId,client_secret:clientSecret,token:third.tokens.access_token})}));assert.equal(revoke.status,200);
  assert.equal((await call({access:third.tokens.access_token},'authenticate')).status,401);
});
test('OAuth denies wrong resource/client secret/PKCE and preserves scope narrowing',async()=>{
  const {tokens,params}=await exchangeCode();
  assert.equal((await oauth(tokenRequest({...params,client_secret:gatewayKey}))).status,401);
  assert.equal((await oauth(tokenRequest({...params,resource:'https://wrong.test/mcp'}))).status,400);
  assert.equal((await oauth(tokenRequest({...params,code_verifier:randomSecret()}))).status,400);
  const r=await oauth(tokenRequest({grant_type:'refresh_token',refresh_token:tokens.refresh_token,scope:'marketing:read'}));assert.equal(r.status,200);const narrowed=await r.json();
  assert.equal((await call({access:narrowed.access_token},'submit_marketing_recommendation',{})).status,403);
  assert.equal((await oauth(tokenRequest({grant_type:'refresh_token',refresh_token:narrowed.refresh_token,scope:'marketing:read marketing:submit'}))).status,400);
});
test('MCP protocol exposes only two tools, relays aggregate/draft calls and returns same retry ID',async()=>{
  const g=await grant();
  const request=(method,params)=>new Request(config.resource,{method:'POST',headers:{authorization:`Bearer ${g.access}`,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
  const metadata=await (await transport(new Request('https://mcp.elitepocketpt.com/.well-known/oauth-protected-resource/mcp'))).json();assert.equal(metadata.authorization_servers[0],config.origin);assert.equal(metadata.resource,config.resource);
  const listing=await (await transport(request('tools/list'))).json();assert.deepEqual(listing.result.tools.map(t=>t.name),['get_marketing_report','submit_marketing_recommendation']);
  const [read, submit] = listing.result.tools.map(t => t.inputSchema.properties);
  assert.ok(read.sections.items.enum.includes('paid_advertising'));
  assert.ok(read.paid_compare_from && read.paid_campaign && read.paid_adset);
  assert.ok(submit.supporting_evidence.items.properties.section.enum.includes('paid_advertising'));
  assert.deepEqual(listing.result.tools.map(t=>t.securitySchemes[0].scopes),[['marketing:read'],['marketing:submit']]);
  const report=(await (await transport(request('tools/call',{name:'get_marketing_report',arguments:{}}))).json()).result.structuredContent;
  assert.equal(JSON.stringify(report).includes('DO_NOT_RETURN'),false);
  const args={idempotency_key:randomUUID(),...recommendation(report.report_id)};
  const first=(await (await transport(request('tools/call',{name:'submit_marketing_recommendation',arguments:args}))).json()).result.structuredContent;
  const retry=(await (await transport(request('tools/call',{name:'submit_marketing_recommendation',arguments:args}))).json()).result.structuredContent;
  assert.equal(first.recommendation_id,retry.recommendation_id);assert.equal(first.executes_actions,false);
});
test('transport forwards only opaque bearer plus gateway key; redirects and foreign origins fail closed',async()=>{
  const g=await grant();let seen=0;
  const handler=createTransport(transportOptions,async(url,init)=>{seen++;assert.equal(url,transportOptions.gateway);assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,`Bearer ${g.access}`);assert.equal(init.headers['X-EPPT-MCP-Gateway-Key'],gatewayKey);assert.deepEqual(JSON.parse(init.body),{operation:'authenticate'});return new Response(null,{status:302,headers:{location:'https://evil.test'}});});
  const r=await handler(new Request(config.resource,{method:'POST',headers:{authorization:`Bearer ${g.access}`,'content-type':'application/json'},body:'{}'}));assert.equal(r.status,503);assert.equal(seen,1);
  assert.equal((await handler(new Request('https://evil.test/mcp'))).status,403);assert.equal(seen,1);
});
test('new object ACLs block anonymous/authenticated RPC access and direct tables; review cannot be called by service role',async()=>{
  const funcs=(await db.admin.query("SELECT oid,proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'marketing_director_%_internal_v1'")).rows;assert.equal(funcs.length,10);
  for(const fn of funcs){const p=(await db.admin.query("SELECT has_function_privilege('anon',$1,'EXECUTE') AS anon,has_function_privilege('authenticated',$1,'EXECUTE') AS auth,has_function_privilege('service_role',$1,'EXECUTE') AS service",[fn.oid])).rows[0];assert.deepEqual(p,{anon:false,auth:false,service:true});}
  const tables=(await db.admin.query("SELECT c.relname,c.relrowsecurity FROM pg_class c WHERE c.relnamespace='mcp'::regnamespace AND c.relkind='r'")).rows;assert.equal(tables.length,9);assert.ok(tables.every(t=>t.relrowsecurity));
  for(const role of ['anon','authenticated','service_role'])assert.equal((await db.admin.query("SELECT has_schema_privilege($1,'mcp','USAGE') AS allowed",[role])).rows[0].allowed,false);
  assert.equal((await db.admin.query("SELECT has_function_privilege('service_role','public.marketing_director_review_v1(uuid,text,integer,uuid)','EXECUTE') AS allowed")).rows[0].allowed,false);
  const {draft}=await save();await db.admin.query('BEGIN');try{await db.admin.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[adminId]);await db.admin.query('SET LOCAL ROLE authenticated');const r=(await db.admin.query("SELECT public.marketing_director_review_v1($1,'Accepted',1,$2) AS data",[draft.recommendation_id,randomUUID()])).rows[0].data;assert.equal(r.executes_actions,false);await db.admin.query('COMMIT');}catch(e){await db.admin.query('ROLLBACK');throw e;}
  assert.equal((await db.admin.query('SELECT status FROM mcp.drafts WHERE id=$1',[draft.recommendation_id])).rows[0].status,'draft');
  assert.equal((await db.admin.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace='mcp'::regnamespace) AND NOT tgisinternal")).rows[0].n,0);
});
test('production RPC client pins existing project, fixed function names, HTTPS headers and redirect policy',async()=>{
  let call;
  const store=createHostedStore({SB_URL:'https://bbxhhjyvzwkddazcioqr.supabase.co',SB_SERVICE_ROLE_KEY:'synthetic-test-only'},async(url,init)=>{call={url,init};return Response.json({ok:true});});
  await store.audit({p_request_id:randomUUID(),p_event:'gateway',p_outcome:'denied'});
  assert.equal(call.url,'https://bbxhhjyvzwkddazcioqr.supabase.co/rest/v1/rpc/marketing_director_audit_internal_v1');assert.equal(call.init.redirect,'error');assert.equal(call.init.cache,'no-store');assert.equal(store.query,undefined);
  await store.paid({p_period:'30'});
  assert.equal(call.url,'https://bbxhhjyvzwkddazcioqr.supabase.co/rest/v1/rpc/marketing_paid_report_v1');
  assert.equal(call.init.redirect,'error');
  assert.throws(()=>createHostedStore({SB_URL:'https://wrong.supabase.co',SB_SERVICE_ROLE_KEY:'synthetic'}));
});
test('refresh audit failure rolls back consumption and minted tokens, permitting a safe retry',async()=>{
  const g=await grant();
  await db.admin.query(`CREATE FUNCTION fixture.reject_token_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event='token' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_token_audit BEFORE INSERT ON mcp.audit FOR EACH ROW EXECUTE FUNCTION fixture.reject_token_audit()`);
  try{
    assert.equal((await oauth(tokenRequest({grant_type:'refresh_token',refresh_token:g.refresh}))).status,503);
    assert.equal((await db.admin.query('SELECT used_at FROM mcp.tokens WHERE hash=$1',[hash(g.refresh)])).rows[0].used_at,null);
    assert.equal((await db.admin.query('SELECT count(*)::int AS n FROM mcp.tokens WHERE grant_id=$1',[g.id])).rows[0].n,2);
  }finally{await db.admin.query('DROP TRIGGER reject_token_audit ON mcp.audit; DROP FUNCTION fixture.reject_token_audit()');}
  assert.equal((await oauth(tokenRequest({grant_type:'refresh_token',refresh_token:g.refresh}))).status,200);
});
test('transport never exposes upstream exception text or follows upstream redirects on a tool call',async()=>{
  const g=await grant();
  const handler=createTransport(transportOptions,async(url,init)=>{
    if(JSON.parse(init.body).operation==='authenticate')return Response.json({scopes:['marketing:read']});
    throw new Error('PRIVATE_UPSTREAM_SENTINEL');
  });
  const response=await handler(new Request(config.resource,{method:'POST',headers:{authorization:`Bearer ${g.access}`,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_marketing_report',arguments:{}}})}));
  const text=await response.text();assert.equal(text.includes('PRIVATE_UPSTREAM_SENTINEL'),false);assert.equal(JSON.parse(text).result.isError,true);
});

test('paid RPC through both MCP tools stores only scoped evidence in a single review-only draft',
  { skip: !process.env.EPPT_MCP_TEST_SOCKET && 'Requires paid-postgres.py with the paid RPC migration' }, async t => {
    const g = await grant();
    const invoke = async (name, args) => {
      const response = await transport(new Request(config.resource, { method: 'POST',
        headers: { authorization: 'Bearer ' + g.access, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      }));
      const { result } = await response.json();
      assert.ok(result.structuredContent, result.content[0].text.slice(0, 150));
      return result.structuredContent;
    };
    const selection = { sections: ['paid_advertising'] };
    const read = async args => (await invoke('get_marketing_report', args)).sections.paid_advertising;
    const overview = await invoke('get_marketing_report', selection);
    const all = overview.sections.paid_advertising;
    assert.equal(all.status, 'available');
    assert.equal(all.entities, 9);
    assert.equal(all.next_page, 2);
    const check = (await db.admin.query("SELECT sum(spend) AS total FROM meta_paid.daily WHERE grain='campaign' AND report_day BETWEEN $1 AND $2",
      [all.sources[0].data.from, all.sources[0].data.to])).rows[0];
    assert.equal(Number(all.sources[0].data.metrics[0].value), Number(check.total));
    const campaign = all.sources.find(s => s.data.scope === 'entity' && s.data.coverage.observations > 0).data;
    const sets = await read({ ...selection, paid_campaign: campaign.campaign_ref });
    assert.equal(sets.sources[1].data.grain, 'adset');
    const report = await invoke('get_marketing_report', { ...selection, paid_campaign: campaign.campaign_ref,
      paid_adset: sets.sources[1].data.adset_ref });
    const ad = report.sections.paid_advertising.sources[1].data;
    assert.equal(ad.grain, 'ad');
    assert.equal(ad.name, 'Training film');
    const ref = index => ({ report_id: report.report_id, section: 'paid_advertising', metric_path: '/sources/1/data/metrics/' + index + '/value' });
    const input = { idempotency_key: randomUUID(), ...recommendation(report.report_id), title: 'Review the training film',
      supporting_evidence: [...ad.metrics.flatMap((m, i) => m.availability === 'available' ? [ref(i)] : []).slice(0, 11),
        { report_id: overview.report_id, section: 'paid_advertising', metric_path: '/sources/0/data/metrics/0/value' }] };
    assert.equal(input.supporting_evidence.length, 12);
    const submit = 'submit_marketing_recommendation';
    assert.equal((await call(await grant(), submit, input)).body.error, 'invalid_evidence');
    assert.equal((await call(g, submit, { ...input, supporting_evidence: [ref(8)] })).body.error, 'invalid_evidence');
    assert.equal((await call(g, submit, { ...input, supporting_evidence: [{ ...ref(0), metric_path: '/sources/1/data/name' }] })).status, 400);
    const first = await invoke(submit, input), retry = await invoke(submit, input);
    assert.equal(first.review_status, 'New');
    assert.equal(first.executes_actions, false);
    assert.equal(first.recommendation_id, retry.recommendation_id);
    const saved = (await db.admin.query('SELECT evidence_snapshot AS evidence, octet_length(evidence_snapshot::text) AS bytes FROM mcp.drafts WHERE subject=$1', [g.subject])).rows;
    assert.equal(saved.length, 1);
    assert.equal(saved[0].evidence[0].value, ad.metrics[0].value);
    assert.equal(saved[0].evidence[0].source.data.currency, 'AED');
    assert.ok(saved[0].bytes < 600000);
    t.diagnostic('12 paid evidence references in PostgreSQL: ' + saved[0].bytes + ' bytes');
    const revoked = createGateway(config, { ...db.store, paid: async args => {
      const paid = await db.store.paid(args);
      await db.admin.query('UPDATE mcp.grants SET revoked_at=now() WHERE id=$1', [g.id]);
      return paid;
    } });
    assert.equal((await call(g, 'get_marketing_report', selection, revoked)).status, 401);
  });
