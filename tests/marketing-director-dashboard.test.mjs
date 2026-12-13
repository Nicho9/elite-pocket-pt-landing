import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { load, driver, nodes, text, button, token } from './helpers/marketing-director-harness.mjs';
import { reviewInput } from '../src/lib/marketing-director/validation.mjs';
import { recommendation, reportId, at } from '../staging/marketing-mcp/test/contracts-fixture.mjs';
const require=createRequire(import.meta.url), jsx=require('react/jsx-runtime');
const path='app/admin/marketing/MarketingDirectorRecommendations.tsx';
const item={id:reportId,created_at:at,review_status:'New',review_version:1,payload:recommendation(),evidence_snapshot:[{
  report_id:reportId,section:'commercial',metric_path:'/sources/0/data/accounts/paying',value:32,report_generated_at:at,
  environment:'staging',definition:'Eligible paying accounts; source currency retained.',source:{contract:'marketing_business_dashboard_v1',data:{accounts:{paying:32}}},
}]};
function screen(fetch) {
  return driver(hooks=>load(path,{react:hooks,'react/jsx-runtime':jsx},fetch,{crypto:{randomUUID}}).default);
}
async function rendered(h) { h.render({getToken:token}); await h.settle(); return h.render({getToken:token}); }

test('dashboard shows recommendation, evidence, rationale, action, priority, measurement and Dubai creation date',async()=>{
  const h=screen(async()=>Response.json({schema_version:1,items:[item],next:null})), tree=await rendered(h), output=text(tree);
  for(const value of [item.payload.title,item.payload.recommendation,item.payload.commercial_rationale,item.payload.proposed_action,item.payload.success_measurement,'Medium','Supporting evidence','32','11:00','13 Dec 2026','never sends, publishes, schedules or changes spend']) assert.ok(output.includes(value),value);
  assert.equal(nodes(tree,n=>n.props.dangerouslySetInnerHTML).length,0);
});
test('dashboard distinguishes empty, unavailable and revoked administrator access',async()=>{
  let status=200;
  const h=screen(async()=>Response.json({schema_version:1,items:[],next:null},{status}));
  let tree=await rendered(h); assert.match(text(tree),/No recommendations/);
  status=503; button(tree,'Refresh').props.onClick(); await h.settle(); tree=h.render({getToken:token});
  assert.match(text(tree),/could not be loaded/); assert.equal(nodes(tree,n=>n.props.role==='alert').length,1);
  status=403; button(tree,'Retry').props.onClick(); await h.settle(); tree=h.render({getToken:token});
  assert.match(text(tree),/Administrator access is required/);
});
test('filter races cannot show records from the previous status; pagination uses server cursor',async()=>{
  const requests=[], replies=[];
  const h=screen((url,init)=>{requests.push({url,init});return new Promise(resolve=>replies.push(resolve));});
  let tree=h.render({getToken:token}); await h.settle(); tree=h.render({getToken:token});
  nodes(tree,n=>n.type==='select')[0].props.onChange({target:{value:'Accepted'}});
  h.render({getToken:token}); await h.settle();
  assert.equal(requests[0].init.signal.aborted,true);
  replies[1](Response.json({schema_version:1,items:[{...item,review_status:'Accepted'}],next:{before:at,before_id:item.id}}));
  replies[0](Response.json({schema_version:1,items:[{...item,payload:{...item.payload,title:'OBSOLETE'}}],next:null}));
  await h.settle(); tree=h.render({getToken:token}); assert.equal(text(tree).includes('OBSOLETE'),false);
  button(tree,'Load more').props.onClick(); await h.settle(); assert.match(requests[2].url,/status=Accepted/); assert.match(requests[2].url,/before_id=/);
  replies[2](Response.json({schema_version:1,items:[],next:null})); await h.settle();
});
test('review saves explicitly, retries the same decision idempotently and never requests execution',async()=>{
  const parent=screen(async()=>Response.json({schema_version:1,items:[item],next:null}));
  const tree=await rendered(parent), child=nodes(tree,n=>typeof n.type==='function' && n.props.item)[0];
  const sent=[]; let fail=true,saved=0;
  // Render the real nested Review using its own hook slots.
  let Review;
  // Capture Review from the component tree created with the same hook dispatcher.
  let hookReference;
  const capture=driver(hooks=>{hookReference=hooks;return load(path,{react:hooks,'react/jsx-runtime':jsx},async(_url,init)=>{
    if(!init.body)return Response.json({schema_version:1,items:[item],next:null});
    sent.push(JSON.parse(init.body));if(fail)throw new Error('network');return Response.json({id:item.id,review_status:'Accepted',review_version:2,executes_actions:false});
  },{crypto:{randomUUID}}).default;});
  const captured=await rendered(capture); Review=nodes(captured,n=>typeof n.type==='function' && n.props.item)[0].type;
  // Replace captured hook methods with the independent review dispatcher.
  const reviewDriver=driver(hooks=>{Object.assign(hookReference,hooks);return Review;});
  const props={...child.props,onSaved:()=>saved++};
  let r=reviewDriver.render(props);nodes(r,n=>n.type==='select')[0].props.onChange({target:{value:'Accepted'}});
  r=reviewDriver.render(props);assert.equal(sent.length,0);button(r,'Save review').props.onClick();await reviewDriver.settle();r=reviewDriver.render(props);
  assert.match(text(r),/not confirmed/);assert.equal(saved,0);fail=false;
  button(r,'Save review').props.onClick();await reviewDriver.settle();
  assert.equal(saved,1);assert.equal(sent.length,2);assert.deepEqual(sent[0],sent[1]);assert.deepEqual(Object.keys(sent[0]).sort(),['expected_version','id','request_id','status']);
  assert.equal(sent[0].status,'Accepted');assert.equal(sent[0].expected_version,1);
});

function api({denied=false,rpcError=null}={}) {
  const calls=[], clients=[];
  const route=load('app/api/admin/marketing/recommendations/route.ts',{
    '../../newsletter/auth':{requireNewsletterAdmin:async(_req,options)=>{assert.equal(options.requireServiceRole,false);return denied?{error:{status:403}}:{supabaseUrl:'https://fixture.invalid'};}},
    '../../../../../lib/marketing-director/validation.mjs':{reviewInput},
    '@supabase/supabase-js':{createClient:(url,key,options)=>{clients.push({url,key,options});return {rpc:(fn,args)=>{calls.push({fn,args});return {abortSignal:async()=>({error:rpcError,data:fn.endsWith('recommendations_v1')?{schema_version:1,items:Array.from({length:6},(_,i)=>({...item,id:randomUUID()}))}:{id:args.p_id,review_status:args.p_status,review_version:2,executes_actions:false}})};}};}},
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
  const blocked=api({denied:true});assert.equal((await blocked.route.GET(req())).status,403);assert.equal(blocked.calls.length,0);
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
test('hosted runtime is disabled by default and refuses privileged or unverified database configurations',async()=>{
  let connections=0;
  const env={EPPT_MCP_ORIGIN:'https://www.elitepocketpt.com',EPPT_MCP_REDIRECT_URIS:'["https://chatgpt.com/connector/oauth/synthetic"]',
    EPPT_MCP_DB_USER:'eppt_mcp_runtime.synthetic',EPPT_MCP_DB_HOST:'aws-synthetic.pooler.supabase.com',EPPT_MCP_DB_PORT:'6543',EPPT_MCP_DB_NAME:'postgres',
    EPPT_MCP_DB_PASSWORD:'synthetic-not-a-password',EPPT_MCP_DB_CA:'synthetic-not-a-certificate'};
  const module=load('lib/marketing-director/runtime.mjs',{
    pg:{Pool:class {constructor(){connections++;}on(){}}},'./mcp.mjs':{createApp:()=>()=>Response.json({test:true})},
    '../marketing/trafficReport.ts':{readTrafficReport:async()=>{throw new Error('must not read provider');}},
  },null,{process:{env}});
  assert.equal((await module.handleMarketingDirector(req())).status,503);assert.equal(connections,0);
  const config=module.hostedConfig(env);assert.equal(config.database.max,1);assert.equal(config.database.ssl.rejectUnauthorized,true);
  for(const bad of [{EPPT_MCP_DB_USER:'postgres.synthetic'},{EPPT_MCP_DB_USER:'service_role'},{EPPT_MCP_DB_HOST:'production.example'},
    {EPPT_MCP_DB_PORT:'5432'},{EPPT_MCP_DB_CA:''},{EPPT_MCP_ORIGIN:'http://www.elitepocketpt.com'},{EPPT_MCP_REDIRECT_URIS:'["https://evil.example/oauth"]'}]) assert.throws(()=>module.hostedConfig({...env,...bad}));
});
