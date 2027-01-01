import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { randomUUID } from "node:crypto";
import ts from "typescript";

function moduleFrom(file, imports, extras = {}) {
  const exports = {};
  const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
  const {outputText} = ts.transpileModule(source, {compilerOptions:{
    target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, esModuleInterop:true,
  }});
  runInNewContext(outputText, {
    exports, require: name => { assert(name in imports, name); return imports[name]; },
    AbortSignal, ...extras,
  });
  return exports;
}

const env = {VERCEL_ENV:"production", MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED:"true",
  META_CAPI_ACCESS_TOKEN:"synthetic-only", NEWSLETTER_WORKER_SECRET:"x".repeat(44), STRIPE_SECRET_KEY:"fake",
  STRIPE_FULL_APP_PRICE_ID:"price_app"};
function load(fetch, overrides = {}) {
  return moduleFrom("lib/marketing/metaConversions.ts", {
    "server-only":{}, "node:crypto":{randomUUID}, "./server":{}, "./requestSecurity":{}, "./recordRegistration":{}, ...overrides
  }, { process:{env:{...env}}, fetch });
}
const claim = (name) => ({name, time:Math.floor(Date.now()/1000), agent:"Safari/18", id:randomUUID(),
  fbc:"fb.1."+Date.now()+".Iw"+"X".repeat(45), cents:name==="Purchase"?9950:null,
  email:"private@example.invalid", path:"/private", answers:"private", profile:{}, diary:"private"});
for (const event of ["Lead","CompleteRegistration","Purchase","Subscribe","SubmitApplication"]) {
  test(event+" contains only allowed fields", async () => {
    const item=claim(event);
    const sent=[];
    const adapter=load(async (url,options)=>{
      sent.push({url,options});
      return Response.json({events_received:1});
    });
    assert.equal(await adapter.dispatch(item),"accepted");
    assert.equal(sent.length,1);
    assert.equal(sent[0].url,"https://graph.facebook.com/v27.0/1306023974661301/events");
    const actual=JSON.parse(sent[0].options.body);
    assert.deepEqual(actual,{data:[{event_name:event,event_time:item.time,event_id:item.id,
      action_source:"website",event_source_url:"https://www.elitepocketpt.com/",
      user_data:{fbc:item.fbc,client_user_agent:"Safari/18"},
      ...(event==="Purchase"?{custom_data:{currency:"USD",value:99.5}}:{})}]});
  });
}
test("malformed input never sends",async()=>{
  let count=0;
  const adapter=load(()=>{count++});
  for(const patch of [{name:"PageView"},{name:"Purchase",cents:0},{agent:"Safari/15 user=name"},
      {fbc:"fb.1.123.email@example.com"},{cents:2999},{id:"someone"}]) {
    assert.equal(await adapter.dispatch({...claim("Lead"),...patch}),"review");
  }
  assert.equal(count,0);
  assert.equal(adapter.browserFamily("Mozilla/5.0 Version/18.3 Safari/604.1"),"Safari/18");
  assert.equal(adapter.browserFamily("Chrome/148.0.1224.2 secret"),"Chrome/148");
  assert.equal(adapter.browserFamily("private"),null);
});
test("no blind replay after interruption, malformed acknowledgement or provider rejection",async()=>{
  for (const [fn,status] of [
    [()=>{throw Error("connection interrupted")},"review"],
    [()=>Response.json({}),"review"],
    [()=>Response.json({error:{}},{status:400}),"review"],
    [()=>Response.json({error:{is_transient:true}},{status:429}),"retry"],
  ]) assert.equal(await load(fn).dispatch(claim("Subscribe")),status);
});

test("refused, missing, cross-origin and unsigned marketing choices create no intent",async()=>{
  const calls=[];
  const a=load(null,{
    "./server":{createMarketingClient:()=>({rpc:(key,input)=>({abortSignal:async()=>{
      calls.push({key,input});return {data:true};
    }})})},
    "./requestSecurity":{isTrustedMarketingOrigin:r=>r.origin},
    "./recordRegistration":{registrationMarketingSession:r=>r.session},
  });
  const headers = new Headers();
  await a.recordMeasurement({headers,origin:false,session:"yes"},"vip","id");
  await a.recordMeasurement({headers,origin:true},"vip","id");
  headers.set("sec-gpc","1");
  await a.recordMeasurement({headers,origin:true,session:"yes"},"vip","id");
  assert.equal(calls.length,0);
  headers.delete("sec-gpc");
  await a.recordMeasurement({headers,origin:true,session:"yes"},"vip","id");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{key:"website_meta_delivery_v1",input:{op:"vip",p:{session:"yes",ref:"id"}}}]);
});

async function worker(order,session) {
  const observations=[];
  const result=moduleFrom("app/api/internal/meta-conversions/route.ts",{
    "node:crypto":{createHmac:()=>({update:()=>({digest:()=>"internal"})})},
    stripe:class {checkout={sessions:{retrieve:async()=>session}}},
    "@/lib/newsletterDelivery/service":{json:(body,status)=>({body,status}),workerAuthorized:r=>r.allowed},
    "@/lib/commercial/stripe":{liveMode:()=>true},
    "@/lib/vipCoaching/intakeServer":{rpc:async op=>{assert.equal(op,"order");return order}},
    "@/lib/marketing/metaConversions":{measurementEnabled:()=>true,delivery:async(op,p)=>{
      if(op==="collect")return {checks:[order?{ref:"order",member_id:null}:{member_id:"member",price:"price_app",ref:"cs_live_fake"}],review:0};
      if(op==="resolve")observations.push(p);
      if(op==="claim")return null;
    }},
  },{process:{env},console:{error(){}}});
  assert.equal((await result.POST({allowed:false})).status,401);
  await result.POST({allowed:true});
  return JSON.parse(JSON.stringify(observations));
}
test("only a verified settled live guest order releases its actual payment",async()=>{
  const order={id:"order",offer:"challenge",uid:null,session:"cs_live_fake",payment:"pi_fixture",
    state:"paid",cents:9950,paid_at:new Date().toISOString()};
  assert.deepEqual(await worker(order),[{ref:"order",outcome:"paid",currency:"usd",cents:9950,paid:order.paid_at}]);
  for(const patch of [{state:"review"},{state:"open"},{state:"refunded"},{state:"expired"},{state:"failed"},
    {session:"cs_test_x"},{payment:null},{offer:"vip"},{cents:0}]) {
    assert(!(await worker({...order,...patch})).some(x=>x.outcome==="paid"));
  }
});
test("even completed trial checkout can only bind its own membership, never send Subscribe",async()=>{
  const s={id:"cs_live_fake",status:"complete",mode:"subscription",livemode:true,metadata:{plan:"full_app",user_id:"member"},
    client_reference_id:"member",line_items:{data:[{quantity:1,price:{id:"price_app"}}]},subscription:"sub_fixture",amount_total:0};
  assert.deepEqual(await worker(null,s),[{ref:s.id,outcome:"subscription",subscription:"sub_fixture"}]);
  for(const patch of [{status:"open"},{mode:"payment"},{livemode:false},{client_reference_id:"other"},{metadata:{plan:"vip"}}])
    assert.deepEqual(await worker(null,{...s,...patch}),[]);
});

test("commissioning check is test-only, detached from all real records",async()=>{
  const bodies=[];
  const adapter=load(async (_,o)=>{bodies.push(JSON.parse(o.body));return Response.json({events_received:1})});
  await assert.rejects(adapter.testDelivery(""));
  const results=await adapter.testDelivery("TEST12345");
  assert.equal(bodies.length,5);
  assert.equal(new Set(results.map(r=>r.id)).size,5);
  for (const body of bodies) {
    assert.equal(body.test_event_code,"TEST12345");
    assert.deepEqual(body.data[0].user_data,{client_ip_address:"192.0.2.1",client_user_agent:"EPPT-Synthetic/1.0"});
  }
});
