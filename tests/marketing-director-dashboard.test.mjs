import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { load, driver, nodes, text, button, token } from './helpers/marketing-director-harness.mjs';
import { reviewInput } from '../src/lib/marketing-director/validation.mjs';
import { recommendation, reportId, at, fixtures, trafficFixture } from '../staging/marketing-mcp/test/contracts-fixture.mjs';
const require=createRequire(import.meta.url), jsx=require('react/jsx-runtime');
const path='app/admin/marketing/MarketingDirectorRecommendations.tsx';
const item={id:reportId,created_at:at,review_status:'New',review_version:1,payload:recommendation(),evidence_snapshot:[{
  report_id:reportId,section:'commercial',metric_path:'/sources/0/data/accounts/paying',value:32,report_generated_at:at,
  environment:'staging',definition:'Eligible paying accounts; source currency retained.',source:{contract:'marketing_business_dashboard_v1',data:{accounts:{paying:32}}},
}]};
const presentation = load('lib/marketing/recommendationPresentation.ts', {});
const totals = {total:12,new:5,reviewed:2,accepted:3,dismissed:2,high:4,medium:6,low:2,latest_recommendation_at:'2026-12-17T23:09:00Z'};
const page = (items = [item], extra = {}) => Response.json({schema_version:2,totals,items,next:null,...extra});
const render = h => h.render({getToken:token});
const settle = async h => { await h.settle(); return render(h); };
const select = (tree, index, value) => nodes(tree, n => n.type === 'select')[index].props.onChange({target:{value}});
const statusCards = tree => nodes(tree, n => n.type === 'button' && typeof n.props['aria-pressed'] === 'boolean');
function screen(fetch) {
  return driver(hooks=>load(path,{react:hooks,'react/jsx-runtime':jsx,'../../../lib/marketing/recommendationPresentation':presentation},fetch,{crypto:{randomUUID}}).default);
}
async function rendered(h) { render(h); return settle(h); }

test('dashboard shows recommendation, evidence, rationale, action, priority, measurement and Dubai creation date',async()=>{
  const h=screen(async()=>page()), tree=await rendered(h), output=text(tree);
  for(const value of [item.payload.title,item.payload.recommendation,item.payload.commercial_rationale,item.payload.proposed_action,item.payload.success_measurement,'Medium','Supporting evidence','32','11:00','13 Dec 2026','Accepting only records your decision', 'Paying accounts', '18 Dec 2026', '03:09']) assert.ok(output.includes(value),value);
  assert.equal(nodes(tree,n=>n.props.dangerouslySetInnerHTML || n.type==='pre').length,0);
  assert.doesNotMatch(output,/marketing_business|report_id|8a61cffc|\/sources|staging|[{}]/);
  assert.deepEqual(statusCards(tree).map(n=>text(n).trim().split(' ').at(-1)), ['12','5','2','3','2']);
});
test('dashboard distinguishes empty, unavailable and revoked administrator access',async()=>{
  let status=200;
  const h=screen(async()=>status===200?page([], {totals:{total:0,new:0,reviewed:0,accepted:0,dismissed:0}}):Response.json({error:'PRIVATE_DIAGNOSTIC'},{status}));
  assert.match(text(render(h)),/Loading recommendations/);
  let tree=await rendered(h); assert.match(text(tree),/No recommendations yet/); assert.match(text(statusCards(tree)[0]),/ 0/);
  status=503; button(tree,'Refresh').props.onClick(); await h.settle(); tree=h.render({getToken:token});
  assert.match(text(tree),/could not be loaded/); assert.equal(nodes(tree,n=>n.props.role==='alert').length,1);
  status=403; button(tree,'Retry').props.onClick(); await h.settle(); tree=h.render({getToken:token});
  assert.match(text(tree),/Administrator access is required/);assert.doesNotMatch(text(tree),/PRIVATE|No recommendations/);
});
test('filter races cannot show records from the previous status; pagination uses server cursor',async()=>{
  const requests=[], replies=[];
  const h=screen((url,init)=>{requests.push({url,init});return new Promise(resolve=>replies.push(resolve));});
  let tree=h.render({getToken:token}); await h.settle(); tree=h.render({getToken:token});
  nodes(tree,n=>n.type==='select')[0].props.onChange({target:{value:'Accepted'}});
  h.render({getToken:token}); await h.settle();
  assert.equal(requests[0].init.signal.aborted,true);
  replies[1](Response.json({schema_version:2,totals:{total:12,new:5,reviewed:2,accepted:3,dismissed:2,high:4,medium:6,low:2},items:[{...item,review_status:'Accepted'}],next:{before:at,before_id:item.id}}));
  replies[0](Response.json({schema_version:2,totals:{total:12,new:5,reviewed:2,accepted:3,dismissed:2,high:4,medium:6,low:2},items:[{...item,payload:{...item.payload,title:'OBSOLETE'}}],next:null}));
  await h.settle(); tree=h.render({getToken:token}); assert.equal(text(tree).includes('OBSOLETE'),false);
  button(tree,'Load more').props.onClick(); await h.settle(); assert.match(requests[2].url,/status=Accepted/); assert.match(requests[2].url,/before_id=/);
  replies[2](Response.json({schema_version:2,totals:{total:12,new:5,reviewed:2,accepted:3,dismissed:2,high:4,medium:6,low:2},items:[],next:null})); await h.settle();
});
function api({denied=false,rpcError=null}={}) {
  const calls=[], clients=[];
  const route=load('app/api/admin/marketing/recommendations/route.ts',{
    '../../newsletter/auth':{requireNewsletterAdmin:async(_req,options)=>{assert.equal(options.requireServiceRole,false);return denied?{error:{status:403}}:{supabaseUrl:'https://fixture.invalid'};}},
    '../../../../../lib/marketing-director/validation.mjs':{reviewInput},
    '@supabase/supabase-js':{createClient:(url,key,options)=>{clients.push({url,key,options});return {rpc:(fn,args)=>{calls.push({fn,args});return {abortSignal:async()=>({error:rpcError,data:fn.endsWith('recommendations_v2')?{schema_version:2,totals:{total:12,new:5,reviewed:2,accepted:3,dismissed:2,high:4,medium:6,low:2},items:Array.from({length:6},(_,i)=>({...item,id:randomUUID()}))}:{id:args.p_id,review_status:args.p_status,review_version:2,executes_actions:false}})};}};}},
  },null,{process:{env:{SB_ANON_KEY:'public-anon-fixture'}},Buffer,TextDecoder});
  return {route,calls,clients};
}
const req=(method='GET',body,extra={})=>new Request('https://fixture.invalid/api/admin/marketing/recommendations',{method,headers:{Authorization:'Bearer synthetic-admin',Origin:'https://fixture.invalid','Content-Type':'application/json',...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});
test('admin API binds the user JWT, requests a bounded page and exposes a stable cursor',async()=>{
  const {route,calls,clients}=api();const response=await route.GET(req()),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.items.length,5);assert.equal(body.next.before_id,body.items[4].id);
  assert.equal(calls[0].args.p_limit,5);assert.equal(clients[0].options.global.headers.Authorization,'Bearer synthetic-admin');assert.equal(clients[0].key,'public-anon-fixture');
  assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('admin API rejects unauthorized requests, cross-origin changes, duplicate filters and malformed reviews before RPC',async()=>{
  const blocked=api({denied:true});assert.equal((await blocked.route.GET(req())).status,403);
  assert.equal((await blocked.route.PATCH(req('PATCH',{}))).status,403);assert.equal(blocked.calls.length,0);
  const {route,calls}=api();
  assert.equal((await route.GET(new Request('https://fixture.invalid/api/admin/marketing/recommendations?status=New&status=Accepted'))).status,400);
  const input={id:item.id,status:'Accepted',expected_version:1,request_id:randomUUID()};
  assert.equal((await route.PATCH(req('PATCH',input,{Origin:'https://evil.invalid'}))).status,403);
  assert.equal((await route.PATCH(req('PATCH',{...input,execute:true}))).status,400);
  assert.equal((await route.PATCH(req('PATCH',{...input,status:'Published'}))).status,400);
  assert.equal((await route.PATCH(req('PATCH',{...input,extra:'x'.repeat(3000)}))).status,413);
  assert.equal(calls.length,0);
});
test('admin API forwards only review fields and preserves conflict and unavailable states',async()=>{
  const input={id:item.id,status:'Accepted',expected_version:1,request_id:randomUUID()},good=api();
  const saved=await good.route.PATCH(req('PATCH',input));assert.equal(saved.status,200);assert.equal((await saved.json()).executes_actions,false);
  assert.equal(good.calls[0].fn,'marketing_director_review_v1');
  for(const [code,status] of [['40001',409],['42501',403],['P0002',404],['unknown',503]]) {
    const bad=api({rpcError:{code,message:'PRIVATE_DATABASE_ERROR'}}),response=await bad.route.PATCH(req('PATCH',input));
    assert.equal(response.status,status);assert.equal((await response.text()).includes('PRIVATE_DATABASE_ERROR'),false);
  }
});
// Hosted runtime security coverage now resides in marketing-director-gateway/runtime.test.mjs.

test('each summary card filters global totals, intersects with priority and can be cleared', async () => {
  const urls = [];
  const h = screen(async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer synthetic-admin');
    urls.push(new URL(url, 'https://fixture.invalid').searchParams);
    return page([]);
  });
  let tree = await rendered(h);
  select(tree, 1, 'Medium');
  tree = await rendered(h);
  for (const [i, status] of [[1,'New'],[2,'Reviewed'],[3,'Accepted'],[4,'Dismissed'],[0,null]]) {
    statusCards(tree)[i].props.onClick();
    tree = await rendered(h);
    assert.equal(urls.at(-1).get('status'), status);
    assert.equal(urls.at(-1).get('priority'), 'Medium');
    assert.equal(statusCards(tree)[i].props['aria-pressed'], true);
    assert.match(text(tree), /No recommendations match/);
    assert.match(text(statusCards(tree)[0]), /12/);
  }
  button(tree,'Clear filters').props.onClick();
  tree = await rendered(h);
  assert.equal(urls.at(-1).size, 0);
  assert.equal(button(tree,'Clear filters'), undefined);
});

test('priority and cursor reach v2, duplicate pages are de-duplicated, revoked access clears prior results', async () => {
  const {route, calls} = api();
  const query = new URLSearchParams({priority:'High',status:'New',before:at,before_id:item.id});
  assert.equal((await route.GET(new Request(req().url+'?'+query))).status,200);
  assert.equal(calls[0].fn,'marketing_director_recommendations_v2');
  assert.deepEqual({...calls[0].args}, {p_priority:'High',p_status:'New',p_before:at,p_before_id:item.id,p_limit:5});
  let more = 0;
  const next = {before:at,before_id:item.id};
  const h = screen(async url => {
    if (!url.includes('before_id')) return page([item],{next});
    if (++more === 1) return new Response(null, {status:503});
    if (more === 2) return page([item,{...item,id:randomUUID()}],{next});
    return new Response(null, {status:401});
  });
  let tree = await rendered(h);
  button(tree,'Load more').props.onClick();
  tree = await settle(h);
  assert.equal(nodes(tree,n=>n.type==='article').length,1);
  button(tree,'Retry').props.onClick();
  tree = await settle(h);
  assert.equal(nodes(tree,n=>n.type==='article').length,2);
  button(tree,'Load more').props.onClick();
  tree = await settle(h);
  assert.equal(nodes(tree,n=>n.type==='article').length,0);
  assert.match(text(tree),/Administrator access/);
  assert.doesNotMatch(text(statusCards(tree)[0]),/12/);
});

test('Accept and Dismiss only record decisions, retry a lost confirmation and reload server totals and versions', async () => {
  const sent = [];
  let saved = item;
  const h = screen(async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer synthetic-admin');
    if (!init.body) return page([saved],{totals:{...totals, accepted:saved.review_status==='Accepted'?4:3}});
    assert.equal(url, '/api/admin/marketing/recommendations');
    assert.equal(init.method, 'PATCH');
    const input = JSON.parse(init.body);
    sent.push(input);
    if (sent.length === 1) throw new Error('PRIVATE_DIAGNOSTIC');
    saved = {...saved,review_status:input.status,review_version:input.expected_version+1};
    return Response.json({id:item.id,review_status:saved.review_status,review_version:saved.review_version,executes_actions:false});
  });
  let tree = await rendered(h);
  assert.equal(sent.length,0);
  button(tree,'Accept').props.onClick();
  tree = await settle(h);
  assert.match(text(tree),/not confirmed/);
  assert.doesNotMatch(text(tree),/PRIVATE_DIAGNOSTIC/);
  button(tree,'Retry review').props.onClick();
  tree = await settle(h);
  assert.deepEqual(sent[0],sent[1]);
  assert.deepEqual(Object.keys(sent[0]).sort(),['expected_version','id','request_id','status']);
  assert.equal(sent[0].expected_version,1);
  assert.equal(sent[0].status,'Accepted');
  assert.equal(button(tree,'Accept').props.disabled,true);
  assert.match(text(statusCards(tree)[3]),/4/);
  for (const [label,status] of [['Dismiss','Dismissed'],['Mark reviewed','Reviewed'],['Mark as new','New']]) {
    button(tree,label).props.onClick();
    tree = await settle(h);
    assert.equal(sent.at(-1).status,status);
    assert.equal(sent.at(-1).expected_version,sent.length-1);
    assert.notEqual(sent.at(-1).request_id,sent.at(-2).request_id);
    assert.ok(text(tree).includes('Review saved as '+status));
  }
});

test('stale and unconfirmed review replies never report success or expose server errors', async () => {
  for (const response of [
    Response.json({message:'PRIVATE_DATABASE_ERROR'},{status:409}),
    Response.json({id:item.id,review_status:'Accepted',review_version:2,executes_actions:true}),
    Response.json({id:item.id,review_status:'Accepted',review_version:1,executes_actions:false}),
    Response.json({error:'PRIVATE_DATABASE_ERROR'},{status:403}),
  ]) {
    const h = screen(async (_,init)=>init.body?response:page());
    const start = await rendered(h);
    button(start,'Accept').props.onClick();
    const tree = await settle(h);
    assert.doesNotMatch(text(tree),/Review saved|PRIVATE_DATABASE_ERROR/);
    if (response.status===409) {
      assert.match(text(tree),/Another review/);
      assert.equal(button(tree,'Dismiss').props.disabled,true);
    } else if (response.status===403) assert.equal(nodes(tree,n=>n.type==='article').length,0);
    else assert.match(text(tree),/not confirmed/);
  }
});

test('authored copy, expanded evidence, labels, values, totals and network errors never echo technical data', async () => {
  const technical = 'marketing_director_recommendations_v2';
  const unsafe = {...item, payload:{...item.payload, title:reportId, recommendation:'Read /sources/0/data/accounts/paying',
    commercial_rationale:'{"value":42,"diagnostic":"PRIVATE"}', proposed_action:technical, success_measurement:'Error: PRIVATE'},
    evidence_snapshot:[...item.evidence_snapshot,...[reportId,technical,'{"id":3}','/sources/1/data',false].map(value=>({
      section:'private_field',metric_path:'/sources/0/data/report_id',value,definition:'PRIVATE',source:{data:{unknown:reportId}}})),
      {section:'newsletter',metric_path:'/sources/0/data/0/analytics/clicked',value:0,definition:technical,
        source:{data:[{subject:'private_field',analytics:{clicked:0}}]}}]};
  const tree = await rendered(screen(async()=>page([unsafe],{totals:{total:reportId,latest_recommendation_at:technical}})));
  const output = text(tree);
  assert.equal(nodes(tree,n=>n.type==='details').length,1);
  assert.match(output,/Recipients with clicks 0/);
  assert.doesNotMatch(output,/PRIVATE|8a61cffc|sources\/|[{}_]|Error:|diagnostic/i);
  assert.doesNotMatch(JSON.stringify(nodes(tree,n=>n.props['aria-label']).map(n=>n.props['aria-label'])),/8a61cffc/);
  const broken = screen(async()=>{throw new Error(technical);});
  assert.doesNotMatch(text(await rendered(broken)),/marketing_director/);
  assert.equal(presentation.prose('Compare YouTube and TikTok. Ignore openEvents.', ''), 'Compare YouTube and TikTok.');
});

test('evidence respects row currency, exact decimals, units, report periods, UTC daily bins and Dubai exclusive bounds', () => {
  const metric = (section, data, path, value, extra={}) => presentation.presentEvidence({
    section, source:{data,...extra}, metric_path:'/sources/0/data/'+path, value, report_generated_at:at,
  });
  const {payments,commercial,newsletter,organic_account,webinars,consultations} = fixtures;
  assert.equal(metric('commercial',payments,'currencies/1/verified_transaction_value','59.97').value,'USD 59.97');
  assert.equal(metric('commercial',commercial,'monetary_metrics/0/verified_purchase_value','1234567890123456789.50').value,'AED 1,234,567,890,123,456,789.50');
  assert.equal(metric('newsletter',newsletter,'0/analytics/completionPercent',99.5).value,'99.5%');
  assert.equal(metric('consultations',consultations,'appointment_statuses/booked',5).label,'Booked appointments');
  assert.match(metric('webinars',webinars,'webinars/0/server_participants',10).context,/Synthetic webinar/);
  const traffic = trafficFixture(7);
  assert.match(metric('traffic',traffic,'totals/data/visitors',120).period,/6.*12 Dec 2026 UTC/);
  assert.match(metric('traffic',traffic,'daily/data/0/pageviews',20).period,/6 Dec 2026 UTC/);
  traffic.reporting_period.until = '2026-12-13T00:00:00.000Z';
  assert.match(metric('traffic',traffic,'totals/data/visitors',120).period,/6.*12 Dec 2026 UTC/);
  const period = {from:'2026-12-01T20:00:00Z',to:'2026-12-09T20:00:00Z',end_exclusive:true};
  assert.match(metric('acquisition',fixtures.funnel,'unique_leads',0,{requested_period:period}).period,/2.*9 Dec 2026 Dubai/);
  const followers = metric('organic_social',organic_account,'metrics/0/value',500);
  assert.equal(followers.label,'Followers');
  assert.match(followers.context,/Instagram.*Snapshot.*Retained.*Cached.*out of date/);
  const social = {metrics:[{name:'youtube.averageViewDuration',unit:'seconds'}]};
  assert.equal(metric('organic_social',social,'metrics/0/value',42.25).value,'42.25 sec');
});
