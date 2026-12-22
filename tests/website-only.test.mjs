import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import ts from "typescript";
import { z } from "zod";

// Execute only the website handlers, with no real database, credentials or network.
function compile(path, imports={}, globals={}) {
  const source=readFileSync(new URL("../src/"+path,import.meta.url),"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};
  vm.runInNewContext(code,{exports,Response,URL,AbortSignal,require(id) {
    assert.ok(Object.hasOwn(imports,id),"Unexpected dependency "+id);
    return imports[id];
  },...globals});
  return exports;
}
for (const path of ["stripe/create-transformation-checkout-session","transformation/checkout","vip-coaching/[action]"]) {
  test(path+" is closed before payload handling", async()=>{
    const handler=compile("app/api/"+path+"/route.ts");
    const response=await handler.POST();
    assert.equal(response.status,410);
    assert.match(response.headers.get("cache-control"),/no-store/);
    assert.doesNotMatch(JSON.stringify(await response.json()),/https?:/);
  });
}
const site="https://website.example.test";
const ref="w".repeat(20);
const settings={NEXT_PUBLIC_SITE_URL:site,WEBSITE_INTAKE_REF:ref,WEBSITE_INTAKE_SECRET:"sb_secret_"+"x".repeat(30),WEBSITE_INTAKE_HASH_SECRET:"x".repeat(38)};
function harness(env=settings,reply={received:true}) {
  const calls=[];
  const terms=compile("lib/commercialOffers.ts");
  const intake=compile("lib/vipCoaching/intake.ts",{"../commercialOffers":terms});
  class HttpError extends Error { constructor(status,text){super(text);this.status=status;} }
  const server=compile("lib/vipCoaching/intakeServer.ts",{
    "server-only":{},"node:crypto":{createHmac},zod:{z},"./intake":intake,"./server":{HttpError},
    "@/lib/newsletterDelivery/service":{readObject:r=>r.json()}
  },{process:{env},fetch:async (url,options)=>{
    calls.push({url,body:JSON.parse(options.body),redirect:options.redirect});
    return Response.json(reply);
  }});
  const route=name=>compile("app/api/vip-coaching/"+name+"/route.ts",{"@/lib/vipCoaching/intakeServer":server});
  return {calls,get:route("availability").GET,post(payload,name="applications",origin=site){
    return route(name).POST(new Request(site,{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(payload)}));
  }};
}
const contact={name:"Fixture Adult",email:"fixture@example.test",consent:true};
const form={...contact,age:24,goals:"Strength",routine:"Daily",challenges:"Time",reason:"Planning",expectations:"Coaching",investment:true};
test("free application submits only the reviewed answers to the independent commercial service",async()=>{
  const h=harness(settings,{received:true,privateNotes:"hidden"});
  const response=await h.post(form);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{received:true});
  assert.equal(h.calls.length,1);
  const {url,body,redirect}=h.calls[0];
  assert.equal(url,"https://"+ref+".supabase.co/rest/v1/rpc/website_vip_intake");
  assert.equal(redirect,"error");
  assert.equal(body.target,ref);
  assert.equal(body.op,"application");
  assert.equal(body.p.answers.age,24);
  assert.equal(body.p.answers.consent,true);
  assert.equal(body.p.answers.investment,true);
  assert.doesNotMatch(JSON.stringify(body),/newsletter|password|stripe|subscribe/i);
});
test("waitlist is independent of newsletter and applications",async()=>{
  const h=harness();
  assert.equal((await h.post(contact,"waitlist")).status,200);
  assert.equal(h.calls[0].body.op,"wait");
  assert.deepEqual(h.calls[0].body.p.answers,{consent:true});
  assert.equal((await h.post(form,"waitlist")).status,400);
  assert.equal(h.calls.length,1);
});
test("adult, consent, origin and investment validation precede submission",async()=>{
  const h=harness();
  for (const bad of [{age:17},{investment:false},{consent:false},{newsletter:true},{routine:" "},{goals:""}]) {
    assert.equal((await h.post({...form,...bad})).status,400);
  }
  assert.equal((await h.post(form,"applications","https://elsewhere.invalid")).status,403);
  assert.equal(h.calls.length,0);
});
test("unset, shared and production targets fail closed without a service call",async()=>{
  for (const override of [{WEBSITE_INTAKE_REF:""},{SB_URL:"https://"+ref+".supabase.co"},{WEBSITE_INTAKE_REF:"bbxhhjyvzwkddazcioqr"},{SB_SERVICE_ROLE_KEY:settings.WEBSITE_INTAKE_SECRET}]) {
    const h=harness({...settings,...override});
    assert.equal((await h.get()).status,503);
    assert.equal((await h.post(form)).status,503);
    assert.equal(h.calls.length,0);
  }
});
test("availability exposes only verified aggregate places and keeps reservations separate",async()=>{
  for (const [reserved,available,state] of [[0,9,"open"],[3,6,"open"],[9,0,"full"]]) {
    const h=harness(settings,{occupied:1,reserved,reconciled:true,enabled:true,contact:"private"});
    const data=await (await h.get()).json();
    assert.equal(data.state,state);
    assert.equal(data.vip.occupied,1);
    assert.equal(data.vip.reserved,reserved);
    assert.equal(data.available,available);
    assert.equal(data.capacity,10);
    assert.doesNotMatch(JSON.stringify(data),/private/);
  }
  const invalid=harness(settings,{occupied:1,reserved:10,enabled:true,reconciled:true});
  assert.equal((await invalid.get()).status,503);
  const closed=harness(settings,{occupied:1,reserved:0,enabled:false,reconciled:true});
  assert.equal((await (await closed.get()).json()).state,"closed");
});
test("commercial service rechecks capacity on submission and does not accept a stale form",async()=>{
  const h=harness(settings,{error:"full"});
  assert.equal((await h.post(form)).status,409);
});
