import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/lib/subscriptionCommercialReporting.ts',import.meta.url),'utf8');
const reportingModule={exports:{}};
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:reportingModule,exports:reportingModule.exports});
const {commercialKpis,matchesCommercialFilter,commercialLabel}=reportingModule.exports;
const row=(kind,paid=false)=>({user_id:'one',provider:'apple',kind,payment_status:paid?'paid':'free',environment:'Production',active_period:true,paying:paid});
for(const kind of ['introductory_trial','free_voucher','discounted','full_price','unknown']) test(`admin ${kind} never substitutes application access for payment`,()=>{
 const r=row(kind,['discounted','full_price'].includes(kind)); const before=JSON.stringify(r);
 assert.equal(matchesCommercialFilter([r],'paid_active_users'),r.paying);
 assert.equal(matchesCommercialFilter([r],'active_trials'),kind==='introductory_trial');
 assert.equal(matchesCommercialFilter([r],'free_vouchers'),kind==='free_voucher');
 assert.equal(matchesCommercialFilter([{...r,environment:'Sandbox'}],'paid_active_users'),false);
 assert.equal(JSON.stringify(r),before);
});
test('unavailable evidence displays unavailable counts instead of inherited access counts',()=>{
 const previous={paid_active_users:400,active_subscriptions:400,stripe_subscribers:3,total_users:500};
 const current={...previous,...commercialKpis(null)};
 assert.equal(current.paid_active_users,null); assert.equal(current.active_subscriptions,400); assert.equal(current.stripe_subscribers,null); assert.equal(current.total_users,500);
});
test('verified report maps all provider payment counts independently from access',()=>{
 const counts={paying_subscribers:2,apple_paying_subscribers:1,google_paying_subscribers:1,stripe_paying_subscribers:1,introductory_trials:1,free_vouchers:2,discounted_subscribers:1,full_price_subscribers:1,unclassified_active:1};
 const current=commercialKpis({counts,rows:[],scope:'apple_google_stripe'});
 assert.equal(current.paid_active_users,2); assert.equal(current.active_trials,1);assert.equal(current.free_vouchers,2);assert.equal(current.discounted_subscribers,1);assert.equal(current.full_price_subscribers,1);
 assert.equal(current.stripe_subscribers,1); assert.equal('active_subscriptions' in current,false);
});
test('commercial labels distinguish free vouchers from introductory trials and preserve discounts',()=>{
 assert.equal(commercialLabel([row('introductory_trial')]),'Introductory trial');assert.equal(commercialLabel([row('free_voucher')]),'Free voucher');assert.equal(commercialLabel([row('discounted',true)]),'Discounted');
 assert.equal(commercialLabel([{...row('full_price',true),active_period:false}]),'—');
});

// Exercise the new route, its existing administrator authentication, and the real
// adapter together. The SDK port is in memory; production is never contacted.
function load(file, imports = {}, globals = {}) {
 const mod = {exports:{}};
 const code = ts.transpileModule(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{module:mod,exports:mod.exports,require(name){assert.ok(name in imports,`Unexpected dependency ${name}`);return imports[name];},Response,Request,AbortSignal,URL,console:{error(){}},...globals});
 return mod.exports;
}
const shared = reportingModule.exports;
const adapter = load('src/lib/subscriptionCommercialReportAdapter.ts',{'./subscriptionCommercialReporting':shared});
const snapshot = '2026-12-04T01:00:00.000Z';
const userId = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const lineage = n => n.toString(16).padStart(64,'0');
function ledger(n=1, extra={}) {
 return {schema_version:1,verification:'verified',environment:'Production',provider:'apple',
  lineage_key:lineage(n),user_id:userId(n),kind:'full_price',payment_status:'paid',
  provider_access_active:true,paying:true,paying_at_read:true,transaction_refunded:false,
  period_end:'2027-01-01T00:00:00.000Z',...extra};
}
function page(rows=[],extra={}) {
 return {schema_version:1,environment:'Production',access_authority:false,snapshot_at:snapshot,
  rows,next_cursor:rows.length===500?rows.at(-1).lineage_key:null,...extra};
}
function harness(options={}) {
 const env={SB_URL:'https://fixture.invalid',SB_ANON_KEY:'fixture-anon',SB_SERVICE_ROLE_KEY:'fixture-service',...options.env};
 const calls=[];
 const sdk={createClient(url,key,config){
  calls.push({operation:'client',key});
  assert.equal(url,'https://fixture.invalid');
  return {
   auth:{async getUser(token){calls.push({operation:'getUser',token});return options.invalidToken?{data:{user:null},error:{message:'invalid'}}:{data:{user:{id:userId(999),email:'admin@example.test'}},error:null};}},
   from(table){assert.equal(table,'User');assert.equal(key,'fixture-anon');assert.match(config.global.headers.Authorization,/^Bearer /);
    return {select(columns){assert.equal(columns,'role');return this;},eq(column,value){assert.equal(column,'id');assert.equal(value,userId(999));return this;},async maybeSingle(){calls.push({operation:'role'});return {data:options.missingProfile?null:{role:options.role||'admin'},error:options.roleError?{message:'failed'}:null};}};},
   rpc(name,params,mode){
    assert.equal(key,'fixture-service');assert.equal(name,'commercial_subscription_report_v1');assert.deepEqual(JSON.parse(JSON.stringify(mode)),{get:true});
    assert.equal(params.p_environment,'Production');assert.equal(params.p_limit,500);
    calls.push({operation:'rpc',after:params.p_after});
    return {async abortSignal(signal){signal.throwIfAborted();
     if(options.rpcError) return {data:null,error:{message:'private provider payload must not escape'}};
     return {data:await (options.readPage||(()=>page()))(params.p_after,params.p_limit),error:null};}};
   },
  };
 }};
 const responses={errorResponse:(error,status)=>Response.json({success:false,error},{status})};
 const auth=load('src/app/api/admin/newsletter/auth.ts',{'@supabase/supabase-js':sdk,'./responses':responses},{process:{env}});
 const route=load('src/app/api/admin/subscriptions/summary/route.ts',{'@supabase/supabase-js':sdk,'../../newsletter/auth':auth,'../../../../../lib/subscriptionCommercialReportAdapter':adapter});
 return {calls,route,get:(token='fixture-admin',signal)=>route.GET(new Request('https://website.invalid/api/admin/subscriptions/summary?environment=Sandbox',{headers:token?{Authorization:`Bearer ${token}`}:{},signal}))};
}
for(const [name,options,token,status] of [
 ['missing bearer',{},'',401],['expired bearer',{invalidToken:true},'expired',401],
 ['ordinary account',{role:'user'},'member',403],['missing profile',{missingProfile:true},'admin',403],
 ['role lookup failure',{roleError:true},'admin',500],['missing server credential',{env:{SB_SERVICE_ROLE_KEY:''}},'admin',500],
]) test(`adapter authenticates ${name} before private reporting`,async()=>{
 const h=harness(options),response=await h.get(token);
 assert.equal(response.status,status);assert.equal(h.calls.some(c=>c.operation==='rpc'),false);
 assert.equal(h.calls.some(c=>c.key==='fixture-service'),false);
 assert.match(response.headers.get('cache-control'),/private, no-store/);
});
test('adapter uses verified admin identity, GET-only Production RPC and a private response',async()=>{
 const h=harness({readPage:()=>page([ledger()])}),response=await h.get(),body=await response.json();
 assert.equal(response.status,200);assert.equal(body.counts.apple_paying_subscribers,1);
 assert.equal(body.environment,'Production');assert.equal(body.schema_version,1);
 assert.deepEqual(h.calls.filter(c=>['getUser','role','rpc'].includes(c.operation)).map(c=>c.operation),['getUser','role','rpc']);
 assert.match(response.headers.get('vary'),/Authorization/);assert.match(response.headers.get('cache-control'),/no-store/);
 assert.equal(JSON.stringify(body).includes('fixture-service'),false);
 assert.deepEqual(Object.keys(body.rows[0]).sort(),['active_period','environment','kind','paying','payment_status','provider','user_id']);
 assert.equal(Object.keys(h.route).sort().join(','),'GET,dynamic');
});
test('all pages are retrieved and total/provider counts deduplicate customers across lineages and providers',async()=>{
 const first=Array.from({length:500},(_,i)=>ledger(i+1));
 const second=[ledger(501,{user_id:userId(1)}),ledger(502,{user_id:userId(1),provider:'google'}),ledger(503,{provider:'google'})];
 const h=harness({readPage:after=>page(after?second:first)}),response=await h.get(),report=await response.json();
 assert.equal(response.status,200);assert.equal(report.rows.length,503);
 assert.equal(report.counts.paying_subscribers,501);assert.equal(report.counts.apple_paying_subscribers,500);assert.equal(report.counts.google_paying_subscribers,2);
 assert.deepEqual(h.calls.filter(c=>c.operation==='rpc').map(c=>c.after),['',lineage(500)]);
});
test('an exactly full final page requires the terminating empty page',async()=>{
 const calls=[];const report=await adapter.loadCommercialReport(async after=>{calls.push(after);return page(after?[]:Array.from({length:500},(_,i)=>ledger(i+1)));});
 assert.equal(calls.length,2);assert.equal(report.counts.paying_subscribers,500);
});
test('genuine empty ledger returns verified zeros, not unavailable',async()=>{
 const response=await harness().get(),report=await response.json();
 assert.equal(response.status,200);assert.ok(Object.values(report.counts).every(n=>n===0));assert.ok(shared.readCommercialReport(report));
});
test('expired periods, grace/nonpaying access, trials, vouchers and unknown evidence stay out of paying counts',async()=>{
 const rows=[ledger(1,{kind:'introductory_trial',payment_status:'free',paying:false,paying_at_read:false}),
  ledger(2,{kind:'free_voucher',payment_status:'free',paying:false,paying_at_read:false}),
  ledger(3,{kind:'unknown',payment_status:'unknown',paying:false,paying_at_read:false}),
  ledger(4,{period_end:'2026-12-03T00:00:00Z',paying_at_read:false}),
  ledger(5,{kind:'discounted'}),ledger(6),ledger(7,{paying:false,paying_at_read:false})];
 const report=await adapter.loadCommercialReport(async()=>page(rows));
 assert.deepEqual(JSON.parse(JSON.stringify(report.counts)),{paying_subscribers:2,apple_paying_subscribers:2,google_paying_subscribers:0,stripe_paying_subscribers:0,introductory_trials:1,free_vouchers:1,discounted_subscribers:1,full_price_subscribers:1,unclassified_active:1});
 assert.equal(report.rows[3].active_period,false);
});
test('a period expiring during pagination is not counted at the final snapshot',async()=>{
 const report=await adapter.loadCommercialReport(async after=>page(after?[]:Array.from({length:500},(_,i)=>ledger(i+1,{period_end:'2026-12-04T01:00:01Z'})),after?{snapshot_at:'2026-12-04T01:00:02Z'}:{}));
 assert.equal(report.counts.paying_subscribers,0);assert.ok(report.rows.every(r=>!r.active_period));
});
for(const [name,change] of [
 ['schema version',p=>({...p,schema_version:2})],['missing rows',p=>({...p,rows:undefined})],
 ['sandbox page',p=>({...p,environment:'Sandbox'})],['access-authoritative report',p=>({...p,access_authority:true})],
 ['legacy summary',()=>({scope:'apple_google',rows:[],counts:{}})],['invalid snapshot',p=>({...p,snapshot_at:'invalid'})],
 ['sandbox row',p=>({...p,rows:[ledger(1,{environment:'Sandbox'})]})],
 ['unverified row',p=>({...p,rows:[ledger(1,{verification:'unknown'})]})],
 ['unsupported provider',p=>({...p,rows:[ledger(1,{provider:'unsupported-provider'})]})],
 ['missing payment evidence',p=>({...p,rows:[ledger(1,{paying_at_read:undefined})]})],
 ['invalid identity',p=>({...p,rows:[ledger(1,{user_id:'not-a-uuid'})]})],
 ['unknown classification',p=>({...p,rows:[ledger(1,{kind:'new-kind'})]})],
 ['free trial marked paying',p=>({...p,rows:[ledger(1,{kind:'introductory_trial'})]})],
 ['refunded marked paying',p=>({...p,rows:[ledger(1,{transaction_refunded:true})]})],
 ['expired marked paying',p=>({...p,rows:[ledger(1,{period_end:'2026-12-01T00:00:00Z'})]})],
 ['invalid period end',p=>({...p,rows:[ledger(1,{period_end:null})]})],
 ['short continuing page',p=>({...p,next_cursor:lineage(1)})],
 ['duplicate lineage',p=>({...p,rows:[ledger(1),ledger(1)]})],
 ['out-of-order lineage',p=>({...p,rows:[ledger(2),ledger(1)]})],
 ['truncated full page',p=>({...p,rows:Array.from({length:500},(_,i)=>ledger(i+1)),next_cursor:null})],
]) test(`incompatible ${name} fails unavailable without exposing partial totals`,async()=>{
 const response=await harness({readPage:()=>change(page([ledger()]))}).get(),body=await response.json();
 assert.equal(response.status,503);assert.equal('counts' in body,false);assert.equal('rows' in body,false);
});
test('second-page failure never returns first-page counts',async()=>{
 const response=await harness({readPage:after=>{if(after)throw new Error('private token');return page(Array.from({length:500},(_,i)=>ledger(i+1)));}}).get();
 assert.equal(response.status,503);const text=await response.text();assert.equal(text.includes('private token'),false);assert.equal(text.includes('counts'),false);
});
test('replayed cursors and backwards snapshots fail closed',async()=>{
 for(const bad of [page(Array.from({length:500},(_,i)=>ledger(i+1))),page([],{snapshot_at:'2026-01-01T00:00:00Z'})]) {
  let calls=0;await assert.rejects(adapter.loadCommercialReport(async()=>++calls===1?page(Array.from({length:500},(_,i)=>ledger(i+1))):bad));assert.equal(calls,2);
 }
});
test('upstream permission errors and aborted requests remain unavailable',async()=>{
 const response=await harness({rpcError:true}).get();assert.equal(response.status,503);assert.equal((await response.text()).includes('private provider'),false);
 const controller=new AbortController();controller.abort();const h=harness();assert.equal((await h.get('admin',controller.signal)).status,503);assert.equal(h.calls.some(c=>c.operation==='rpc'),false);
});
test('browser contract rejects malformed/mismatched counts and sandbox rows; accepts genuine zeros',async()=>{
 const report=await adapter.loadCommercialReport(async()=>page([ledger()]));assert.ok(shared.readCommercialReport(report));
 for(const bad of [null,{}, {...report,schema_version:2},{...report,rows:[]},{...report,counts:{...report.counts,apple_paying_subscribers:null}},
  {...report,rows:[{...report.rows[0],environment:'Sandbox'}]},{...report,rows:[{...report.rows[0],kind:'free_voucher'}]}]) assert.equal(shared.readCommercialReport(bad),null);
 assert.ok(shared.readCommercialReport(await adapter.loadCommercialReport(async()=>page())));
});
test('commercial filter boundary includes verified Stripe while preserving access and engagement filters',()=>{
 for(const key of ['paid_active_users','apple_subscribers','google_subscribers','stripe_subscribers','active_trials','free_vouchers','discounted_subscribers','full_price_subscribers','unclassified_subscriptions'])assert.equal(shared.isCommercialFilter(key),true);
 for(const key of ['active_subscriptions','total_users','users_active_today','toString'])assert.equal(shared.isCommercialFilter(key),false);
});
test('commercial presentation distinguishes unavailable values from verified zero',()=>{
 for(const value of [null,undefined,NaN,Infinity])assert.equal(shared.formatCommercialCount(value),'Unavailable');
 assert.equal(shared.formatCommercialCount(0),'0');assert.equal(shared.formatCommercialCount(9),'9');
});

const stripe = (n, extra={}) => ledger(n, {provider:'stripe',product_id:'prod_fixture',plan:'monthly',
 subscription_id:userId(n),money:{status:'verified',amount:'29.00',currency:'USD',basis:'stripe_captured_charge'},...extra});
test('a verified unpaid Stripe renewal preserves nine Apple and one Google paying customers',async()=>{
 const rows=[...Array.from({length:9},(_,i)=>ledger(i+1)),ledger(10,{provider:'google'}),
  stripe(11,{kind:'unknown',payment_status:'unknown',paying:false,paying_at_read:false,provider_access_active:false,
   facts:{status:'past_due',invoice_status:'open'},money:{status:'unavailable',amount:null,currency:null,basis:null,reason:'invoice_not_paid'}})];
 const before=JSON.stringify(rows),response=await harness({readPage:()=>page(rows)}).get(),report=await response.json();
 assert.equal(response.status,200);assert.equal(report.scope,'apple_google_stripe');
 assert.equal(report.counts.apple_paying_subscribers,9);assert.equal(report.counts.google_paying_subscribers,1);
 assert.equal(report.counts.stripe_paying_subscribers,0);assert.equal(report.counts.paying_subscribers,10);
 assert.ok(shared.readCommercialReport(report));assert.equal(JSON.stringify(rows),before);
});
test('Stripe monthly, annual, discounted and duplicate lineages count distinct customers across all providers',async()=>{
 const rows=[ledger(1),ledger(2,{provider:'google'}),stripe(3),
  stripe(4,{plan:'annual',money:{status:'verified',amount:'199.00',currency:'USD',basis:'stripe_captured_charge'}}),
  stripe(5,{user_id:userId(3)}),stripe(6,{user_id:userId(1),kind:'discounted',money:{status:'verified',amount:'149.25',currency:'USD',basis:'stripe_captured_charge'}})];
 const before=JSON.stringify(rows),response=await harness({readPage:()=>page(rows)}).get(),report=await response.json();
 assert.equal(response.status,200);assert.equal(report.counts.paying_subscribers,4);
 assert.equal(report.counts.apple_paying_subscribers,1);assert.equal(report.counts.google_paying_subscribers,1);
 assert.equal(report.counts.stripe_paying_subscribers,3);assert.equal(report.counts.discounted_subscribers,1);
 assert.equal(shared.commercialKpis(report).stripe_subscribers,3);
 assert.equal(shared.matchesCommercialFilter(report.rows.filter(r=>r.user_id===userId(3)),'stripe_subscribers'),true);
 assert.equal(JSON.stringify(rows),before);assert.ok(shared.readCommercialReport(report));
 // Financial/provider payloads remain server-side; this adapter is not a revenue endpoint.
 assert.ok(report.rows.every(r=>Object.keys(r).sort().join(',')==='active_period,environment,kind,paying,payment_status,provider,user_id'));
});
test('a full Stripe-only page advances the unfiltered cursor and retains later Apple and Google records',async()=>{
 const first=Array.from({length:500},(_,i)=>stripe(i+1)),second=[ledger(501),ledger(502,{provider:'google'})];
 const h=harness({readPage:after=>page(after?second:first)}),response=await h.get(),report=await response.json();
 assert.equal(response.status,200);assert.equal(report.counts.paying_subscribers,502);
 assert.equal(report.counts.stripe_paying_subscribers,500);assert.equal(report.counts.apple_paying_subscribers,1);assert.equal(report.counts.google_paying_subscribers,1);
 assert.deepEqual(h.calls.filter(c=>c.operation==='rpc').map(c=>c.after),['',lineage(500)]);
});
test('a full final Stripe page requires the terminating empty read and expiry uses its snapshot',async()=>{
 const calls=[];const report=await adapter.loadCommercialReport(async after=>{
  calls.push(after);return page(after?[]:Array.from({length:500},(_,i)=>stripe(i+1,{period_end:'2026-12-04T01:00:01Z'})),after?{snapshot_at:'2026-12-04T01:00:02Z'}:{});
 });
 assert.deepEqual(calls,['',lineage(500)]);assert.equal(report.counts.paying_subscribers,0);assert.equal(report.counts.stripe_paying_subscribers,0);
});
for(const [name,extra] of [
 ['unpaid VIP renewal',{kind:'unknown',payment_status:'unknown',provider_access_active:false,has_app_access:true,role:'vip',money:{status:'unavailable',amount:null,reason:'invoice_not_paid'}}],
 ['complimentary access',{kind:'unknown',payment_status:'unknown',has_app_access:true,membership:'complimentary'}],
 ['trial',{kind:'introductory_trial',payment_status:'free'}],
 ['zero-value voucher',{kind:'free_voucher',payment_status:'free',money:{status:'verified',amount:'0.00',currency:'AED',basis:'stripe_zero_invoice'}}],
 ['cancelled with historical captured payment',{provider_access_active:false,period_end:'2026-01-01T00:00:00Z'}],
 ['expired',{period_end:'2026-12-03T00:00:00Z'}],
 ['refunded',{transaction_refunded:true}],
]) test(`Stripe ${name} never becomes a paying customer from access, catalogue price or history`,async()=>{
 const rows=[stripe(1,{paying:false,paying_at_read:false,...extra})],before=JSON.stringify(rows);
 const report=await adapter.loadCommercialReport(async()=>page(rows));
 assert.equal(report.counts.paying_subscribers,0);assert.equal(report.counts.stripe_paying_subscribers,0);
 assert.equal(shared.matchesCommercialFilter(report.rows,'stripe_subscribers'),false);assert.ok(shared.readCommercialReport(report));
 assert.equal(JSON.stringify(rows),before);
});
for(const [name,extra] of [
 ['Sandbox',{environment:'Sandbox'}],['unverified',{verification:'unverified'}],
 ['unpaid marked paying',{kind:'unknown',payment_status:'unknown'}],['refunded marked paying',{transaction_refunded:true}],
 ['trial marked paying',{kind:'introductory_trial',payment_status:'free'}],
]) test(`mixed report containing ${name} Stripe evidence is unavailable, never a partial Apple/Google count`,async()=>{
 const response=await harness({readPage:()=>page([ledger(1),ledger(2,{provider:'google'}),stripe(3,extra)])}).get();
 assert.equal(response.status,503);assert.equal('counts' in await response.json(),false);
});
test('browser contract requires the all-provider scope and Stripe count; genuine verified Stripe zero remains valid',async()=>{
 const report=await adapter.loadCommercialReport(async()=>page([ledger()]));
 assert.ok(shared.readCommercialReport(report));assert.equal(shared.commercialKpis(report).stripe_subscribers,0);
 for(const changed of [{scope:'apple_google'},{counts:{...report.counts,stripe_paying_subscribers:undefined}},
  {counts:{...report.counts,stripe_paying_subscribers:null}},{counts:{...report.counts,paying_subscribers:2}}])assert.equal(shared.readCommercialReport({...report,...changed}),null);
 assert.equal(shared.matchesCommercialFilter([{...row('full_price',true),provider:'stripe',environment:'Sandbox'}],'stripe_subscribers'),false);
});
