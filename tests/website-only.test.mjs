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
  },{Buffer,process:{env},fetch:async (url,options)=>{
    calls.push({url,body:JSON.parse(options.body),redirect:options.redirect});
    return Response.json(reply);
  }});
  const route=name=>compile("app/api/vip-coaching/"+name+"/route.ts",{"@/lib/vipCoaching/intakeServer":server});
  return {calls,intake:{...intake,questionnaire:server.questionnaire},get:route("availability").GET,post(payload,name="applications",origin=site){
    return route(name).POST(new Request(site,{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(payload)}));
  }};
}
const contact={name:"Fixture Adult",email:"fixture@example.test",consent:true};
const form={...contact,age:24,appearance:1,performance:10,trainingPriority:3,nutritionPriority:4,
  trainingKnowledge:5,nutritionKnowledge:6,commitment:7,experience:"Time and practice",health:"Fixture note",
  motivation:"Plan consistently",investment:true};
test("all ten answers survive the service payload and management review, including a skipped health question",async()=>{
  for(const health of [form.health,"",undefined,"  "]) {
    const h=harness();
    assert.equal((await h.post({...form,health})).status,200);
    const stored=h.calls[0].body.p.answers;
    const rows=h.intake.reviewAnswers(stored);
    assert.equal(stored.questionnaire,2);
    assert.equal(rows.length,10);
    assert.deepEqual(Array.from(rows,r=>r.value),["1 / 10","10 / 10","3 / 10","4 / 10","5 / 10","6 / 10","7 / 10",
      form.experience,health?.trim()||"Skipped",form.motivation]);
    assert.doesNotMatch(JSON.stringify(stored),/score|rank|rejected|approved/i);
  }
  const old={goals:"one",routine:"two",challenges:"three",reason:"four",expectations:"five"};
  assert.deepEqual(Array.from(harness().intake.reviewAnswers(old),r=>r.value),Object.values(old));
});
test("all seven ratings are individually required and bounded without automated selection",async()=>{
  const h=harness();
  assert.equal(h.intake.ratings.length,7);
  for(const [key] of h.intake.ratings) for(const invalid of [0,11,undefined,1.5,"5",null])
    assert.equal(h.intake.questionnaire.safeParse({...form,[key]:invalid}).success,false);
  for(const n of [1,10]) assert.equal(h.intake.questionnaire.safeParse({...form,...Object.fromEntries(h.intake.ratings.map(([key])=>[key,n]))}).success,true);
});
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
  for (const bad of [{age:17},{investment:false},{consent:false},{newsletter:true},{experience:" "},{motivation:""},{health:"x".repeat(601)},{score:5}]) {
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
test("staging service credential is restricted to its own project, role, lifetime and sandbox",async()=>{
  const project="xihextvkmyznsunuyquy";
  const credential=claims=>"eyJfixture."+Buffer.from(JSON.stringify({
    iss:"supabase",ref:project,role:"service_role",exp:Math.floor(Date.now()/1000)+1800,...claims,
  })).toString("base64url")+".fixture";
  const config={...settings,COMMERCIAL_MODE:"sandbox",WEBSITE_INTAKE_REF:project,WEBSITE_INTAKE_SECRET:credential({})};
  const allowed=harness(config);
  assert.equal((await allowed.post(form)).status,200);
  assert.equal(allowed.calls.length,1);
  for(const overrides of [{COMMERCIAL_MODE:""},{VERCEL_ENV:"production"},{WEBSITE_INTAKE_REF:ref},
    {SB_SERVICE_ROLE_KEY:config.WEBSITE_INTAKE_SECRET},
    ...[{ref},{role:"anon"},{exp:100},{iss:"unknown"}].map(claims=>({WEBSITE_INTAKE_SECRET:credential(claims)}))]){
    const h=harness({...config,...overrides});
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

const cutoff = Date.parse("2027-01-01T00:00:00+04:00");
function registrationFixture(now, result) {
  const calls = [];
  const terms = compile("lib/commercialOffers.ts");
  const intake = compile("lib/vipCoaching/intake.ts", {"../commercialOffers": terms});
  class HttpError extends Error {constructor(status, message){super(message);this.status=status;}}
  const server=compile("lib/vipCoaching/intakeServer.ts",{
    "server-only":{},"node:crypto":{createHmac},zod:{z},"./intake":intake,"./server":{HttpError},
    "@/lib/newsletterDelivery/service":{readObject:r=>r.json()}
  },{process:{env:settings},fetch:async (url,options)=>{
    calls.push({url,body:JSON.parse(options.body),redirect:options.redirect});
    return Response.json(result);
  }});
  const route=compile("app/api/transformation/registration/route.ts",{
    zod:{z}, "@/lib/vipCoaching/intakeServer":server, "@/lib/commercialOffers":terms,
  },{Date: class extends Date { static now(){return now;} }});
  return {calls,get:route.GET,post:(patch={})=>route.POST(new Request(site,{
    method:"POST",headers:{"Content-Type":"application/json",origin:site},
    body:JSON.stringify({...contact,code:"INTENT50",...patch}),
  }))};
}
test("free registration exposes only the server quote and never a Checkout URL", async()=>{
  const h=registrationFixture(cutoff-1,{received:true,checkout:false,url:"https://untrusted.invalid"});
  const response=await h.post();
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{received:true,checkout:false,currency:"USD",code:"INTENT50",standardCents:19900,promotionalCents:9950});
  assert.equal(h.calls.length,1);
  assert.equal(h.calls[0].body.op,"register");
  assert.equal(h.calls[0].body.target,ref);
  assert.equal(h.calls[0].body.p.version,"jan27-interest-v1");
  assert.equal(h.calls[0].redirect,"error");
  assert.doesNotMatch(JSON.stringify(h.calls),/newsletter|verification|stripe|subscription|entitlement/);
});
test("registration rejects changed price, consent, promotion and subscription fields before storage",async()=>{
  const h=registrationFixture(cutoff-10,{received:true,checkout:false});
  for (const patch of [{consent:false},{code:"OTHER"},{code:"FIRST50"},{amount:100},{newsletter:true},{subscription:true}])
    assert.equal((await h.post(patch)).status,400);
  assert.equal(h.calls.length,0);
});
test("registration cutoff is exclusive at Dubai midnight and prevents calls even if provider is open",async()=>{
  for (const now of [cutoff,cutoff+1,cutoff+86400000]){
    const h=registrationFixture(now,{received:true,registration:true,checkout:false});
    assert.equal((await h.post()).status,410);
    assert.equal((await h.get()).status,410);
    assert.equal(h.calls.length,0);
  }
});
test("registration is closed by default and cannot be converted into a purchase by the service",async()=>{
  const h=registrationFixture(cutoff-1,{registration:true,checkout:true,received:true});
  assert.equal((await h.get()).status,410);
  assert.equal((await h.post()).status,503);
  const paused=registrationFixture(cutoff-1,{error:"closed"});
  assert.equal((await paused.post()).status,409);
  const stale=registrationFixture(cutoff-1,{registration:true,checkout:false,code:"FIRST50"});
  assert.equal((await stale.get()).status,410);
  const free=registrationFixture(cutoff-1,{registration:true,checkout:false,code:"INTENT50"});
  assert.deepEqual(await (await free.get()).json(),{registration:true,checkout:false,deadline:cutoff,code:"INTENT50"});
});

test("management operations bind the operator server-side and reject payment or unverifiable holds",async()=>{
  const calls=[];
  const route=compile("app/api/admin/vip-clients/applications/route.ts",{
    zod:{z},"@/lib/vipCoaching/server":{authorize:async()=>({actorId:"operator-fixture"})},
    "@/lib/vipCoaching/intakeServer":{handle:fn=>fn(),body:r=>r,rpc:async(op,p)=>calls.push([op,{...p}])},
  });
  const id="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  for(const data of [{action:"approve",id},{action:"approve",id,reviewed:true,actor:"impostor"},
    {action:"roster",occupied:11,verified:true,revision:0},{action:"roster",occupied:2,verified:false,revision:0},
    {action:"pay",id},{action:"mark_paid",id},{action:"grant",id},{action:"invite",id},{action:"revoke"}])
    await assert.rejects(route.POST(data));
  assert.equal(calls.length,0);
  for(const data of [{action:"review",id},{action:"approve",id,reviewed:true},{action:"revoke",id},
    {action:"decline",id},{action:"roster",occupied:1,verified:true,revision:0}])
    await route.POST(data);
  assert.equal(calls.length,5);
  assert.ok(calls.every(([,p])=>p.actor==="operator-fixture"));
});
