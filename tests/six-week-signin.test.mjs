import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, randomBytes, timingSafeEqual, randomUUID } from "node:crypto";
import ts from "typescript";

function load(name, imports={}) {
  const input = readFileSync(new URL("../src/lib/"+name+".ts", import.meta.url),"utf8");
  const {outputText} = ts.transpileModule(input,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }});
  const out={};
  Function("exports","require",outputText)(out,id=>{
    assert.ok(Object.hasOwn(imports,id),id);
    return imports[id];
  });
  return out;
}
const config=load("commercialOffers");
const {challengeEmail}=load("commercial/challengeEmail",{"../commercialOffers":config});
const secret=randomBytes(32);
const sign=s=>createHmac("sha256",secret).update(s).digest("base64url");
class HttpError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
function fixture(overrides={}) {
  const order={id:randomUUID(),email:"buyer@example.test",activate_on_login:true,
    paid_at:new Date().toISOString(),state:"paid",payment:"pi_test",...overrides};
  const calls=[];
  const api=load("commercial/challengeSetup",{
    "server-only":{}, "node:crypto":{timingSafeEqual},
    "@supabase/supabase-js":{},
    "@/lib/newsletterDelivery/service":{serviceClient:()=>({
      rpc:async(op,p)=>{calls.push(p.op);return {data:{state:"new"}};},
    })},
    "@/lib/vipCoaching/intakeServer":{sign,rpc:async(op,p)=>{
      calls.push(op);assert.equal(order.id,p.id);return order;
    }},
    "@/lib/vipCoaching/server":{HttpError},
    "./stripe":{liveMode:()=>false},
    "./reconcile":{verifyLoginPayment:async()=>{throw new Error("Payment no longer valid");}},
  });
  return {order,calls,api,token:api.setupToken(order.id)};
}
test("Payment receipt gives Dubai deadline, both store destinations and access terms",()=>{
  const {order,api,token}=fixture({paid_at:"2027-01-01T19:59:59Z"});
  const until=api.deadline(order.paid_at);
  assert.equal(until,Date.parse("2027-01-08T23:59:59+04:00"));
  const link="https://example.test/6-week-transformation/setup#"+token;
  const mail=challengeEmail(order.id,link,until);
  for (const part of [mail.text,mail.html]) {
    for (const term of ["99.50","INTENT50","Set Up My Account",link,"8 January 2027","23:59:59",
      "7 days","42 consecutive","midnight Dubai time","existing","automatic renewal","mike@elitepocketpt.com",
      ...config.appStores.map(s=>s.href)]) assert.ok(part.includes(term),term);
  }
});
test("A link preview never creates credentials or links a purchase",async()=>{
  const {api,token,calls}=fixture();
  assert.equal((await api.setup(token)).state,"new");
  assert.deepEqual(calls,["challenge_setup","inspect"]);
});
test("Order substitution and email proof used for the app callback fail closed",async()=>{
  const {api,order,token,calls}=fixture();
  await assert.rejects(api.setup(token.replace(order.id,randomUUID())),{status:409});
  assert.deepEqual(calls,[]);
  await assert.rejects(api.checkAtSignIn(order.id,token.split(".")[1]),{status:409});
});
test("Expired links direct the customer to Coach Mike before touching Auth",async()=>{
  const {api,token,calls}=fixture({paid_at:new Date(Date.now()-168*3600000).toISOString()});
  await assert.rejects(api.setup(token,"example-input"),e=>e.status===410&&e.message.includes("mike@elitepocketpt.com"));
  assert.deepEqual(calls,["challenge_setup"]);
});
test("An unpaid, refunded, legacy or stale order cannot create an app account",async()=>{
  for(const change of [{state:"open"},{state:"refunded"},{payment:null},{activate_on_login:false}]){
    const {api,token,calls}=fixture(change);
    await assert.rejects(api.setup(token,"example-input"),{status:409});
    assert.deepEqual(calls,["challenge_setup"]);
  }
  const {api,token,calls}=fixture();
  await assert.rejects(api.setup(token,"example-input"),/Payment no longer valid/);
  assert.deepEqual(calls,["challenge_setup","inspect"]);
});
