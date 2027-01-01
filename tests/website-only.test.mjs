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
const www="https://www.elitepocketpt.com";
const ref="w".repeat(20);
const settings={NEXT_PUBLIC_SITE_URL:site,WEBSITE_INTAKE_REF:ref,WEBSITE_INTAKE_SECRET:"sb_secret_"+"x".repeat(30),WEBSITE_INTAKE_HASH_SECRET:"x".repeat(38)};
function harness(env=settings,reply={received:true}) {
  const calls=[];
  const emails=[];
  const terms=compile("lib/commercialOffers.ts");
  const intake=compile("lib/vipCoaching/intake.ts",{"../commercialOffers":terms});
  class HttpError extends Error { constructor(status,text){super(text);this.status=status;} }
  const server=compile("lib/vipCoaching/intakeServer.ts",{
    resend:{Resend:class{emails={send:async message=>{emails.push(message);return {error:null}}}}},"server-only":{},"node:crypto":{createHmac},zod:{z},"./intake":intake,"./server":{HttpError},
    "@/lib/newsletterDelivery/service":{readObject:r=>r.json()}
  },{Buffer,process:{env},fetch:async (url,options)=>{
    calls.push({url,body:JSON.parse(options.body),redirect:options.redirect});
    return Response.json(url.endsWith("/api/waitlist")?{success:true}:reply);
  }});
  const route=name=>compile("app/api/vip-coaching/"+name+"/route.ts",{"@/lib/vipCoaching/intakeServer":server});
  return {calls,emails,intake:{...intake,questionnaire:server.questionnaire,origin:server.origin,body:server.body},get:route("availability").GET,post(payload,name="applications",origin=site,type="application/json"){
    return route(name).POST(new Request(site,{method:"POST",headers:{...(origin?{origin}:{}),"Content-Type":type},body:JSON.stringify(payload)}));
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
  assert.equal(body.p.answers.newsletterConsent,false);
  assert.doesNotMatch(JSON.stringify(body).replace('"newsletterConsent":false',""),/newsletter|password|stripe|subscribe/i);
});
test("production VIP applications require the canonical origin even with a stale site URL",async()=>{
  const env={...settings,VERCEL_ENV:"production",COMMERCIAL_MODE:"production",RESEND_API_KEY:"fixture"};
  const h=harness(env,{received:true,created:true});
  for(const bad of ["","null",site,"https://elitepocketpt.com",www+".invalid","http://www.elitepocketpt.com"]) {
    assert.equal((await h.post(form,"applications",bad)).status,403);
  }
  assert.equal((await h.post(form,"applications",www,"text/plain")).status,403);
  assert.equal((await h.post({...form,website:"spam"},"applications",www)).status,400);
  assert.equal((await h.post({...form,consent:false},"applications",www)).status,400);
  assert.equal(h.calls.length,0);
  assert.equal((await h.post(form,"applications",www)).status,200);
  assert.deepEqual(h.calls.map(c=>c.body.op),["application"]);
  assert.equal(h.emails.length,1);
  assert.equal(h.emails[0].subject,"New VIP Coaching application");
  const optedIn={...form,newsletterConsent:true};
  const opt=harness(env,{received:true,created:true});
  assert.equal((await opt.post(optedIn,"applications",www)).status,200);
  assert.equal(opt.calls[1].url,www+"/api/waitlist");
  const duplicate=harness(env,{received:true,created:false});
  assert.equal((await duplicate.post(optedIn,"applications",www)).status,200);
  assert.equal(duplicate.calls.length,1);
  assert.equal(duplicate.emails.length,0);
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
    const origin=overrides.VERCEL_ENV==="production"?www:site;
    assert.equal((await h.post(form,"applications",origin)).status,503);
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

function registrationFixture({open=true,code="INTENT50",min,max}={}) {
  const calls = [];
  const terms = compile("lib/commercialOffers.ts");
  const dates = compile("lib/transformationDates.ts");
  const window = dates.transformationWindow();
  const intake = compile("lib/vipCoaching/intake.ts", {"../commercialOffers": terms});
  class HttpError extends Error {constructor(status, message){super(message);this.status=status;}}
  const server=compile("lib/vipCoaching/intakeServer.ts",{
    resend:{}, "server-only":{},"node:crypto":{createHmac},zod:{z},"./intake":intake,"./server":{HttpError},
    "@/lib/newsletterDelivery/service":{readObject:r=>r.json()}
  },{process:{env:{...settings,WEBSITE_INTAKE_REF:"xihextvkmyznsunuyquy",COMMERCIAL_MODE:"sandbox"}},fetch:async (url,options)=>{
    calls.push({url,body:JSON.parse(options.body),redirect:options.redirect});
    return Response.json({code,min:min??window.min,max:max??window.max,private:"no"});
  }});
  const availability=compile("lib/commercial/registration.ts",{
    "server-only":{}, "./stripe":{enabled:()=>open}, "../vipCoaching/intakeServer":server,
    "../commercialOffers":terms,"../transformationDates":dates,
  });
  const route=compile("app/api/transformation/registration/route.ts",{
    "@/lib/commercial/registration":availability,
    zod:{z}, "@/lib/vipCoaching/intakeServer":server, "@/lib/commercialOffers":terms,
    "@/lib/vipCoaching/server":{HttpError}, "@/lib/transformationDates":dates,
    "@/lib/commercial/stripe":{enabled:()=>open,challengeOrigin:()=>site}, "@/lib/commercial/reconcile":{},
    "@/lib/commercial/checkout":{guestCheckout:async(_request,data)=>{calls.push(data);return {url:"https://checkout.stripe.com/"}}}
  });
  return {calls,window,get:route.GET,post:(patch={},origin=site)=>route.POST(new Request(site,{
    method:"POST",headers:{"Content-Type":"application/json",origin},
    body:JSON.stringify({...contact,code:"INTENT50",startOn:window.min,attempt:"a".repeat(64),...patch}),
  }))};
}
test("registration exposes only the verified commercial booking window", async()=>{
  const h=registrationFixture();
  const response=await h.get();
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{registration:true,checkout:true,code:"INTENT50",...h.window});
  assert.equal(h.calls[0].body.op,"challenge_ready");
  assert.equal(h.calls[0].body.target,"xihextvkmyznsunuyquy");
  assert.equal(h.calls[0].body.p.live,false);
  assert.match(h.calls[0].url,/rpc\/website_transformation_intake$/);
  assert.equal(h.calls[0].redirect,"error");
});
test("registration rejects tampering, invalid calendar dates and cross-origin posts before storage",async()=>{
  const h=registrationFixture();
  for (const patch of [{consent:false},{code:"FIRST50"},{amount:100},{newsletter:true},{subscription:true},
      {name:"a\nb"},{attempt:"x"},{startOn:"2027-02-30"},{startOn:"2026-12-31"},{startOn:"9999-12-31"},
      {startOn:"2027-01-01Z"},{email:"no"},{state:"paid"},{uid:"forged"}])
    assert.equal((await h.post(patch)).status,400,JSON.stringify(patch));
  assert.equal((await h.post({},"https://wrong.test")).status,403);
  assert.equal(h.calls.length,0);
});
test("a guest proceeds directly to Stripe with a normalized email and chosen date",async()=>{
  const h=registrationFixture();
  const r=await h.post({email:" BUYER@Example.Test ",startOn:h.window.max});
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{url:"https://checkout.stripe.com/"});
  assert.equal(h.calls[0].email,"buyer@example.test");
  assert.equal(h.calls[0].startOn,h.window.max);
});
test("closed switch, stale booking data or old promotion never open registration",async()=>{
  for (const options of [{open:false},{code:"FIRST50"},{min:"2026-12-31"},{max:"2099-01-01"}])
    assert.equal((await registrationFixture(options).get()).status,410);
});

test("management operations bind the operator server-side and reject payment or unverifiable holds",async()=>{
  const calls=[];
  const route=compile("app/api/admin/vip-clients/applications/route.ts",{
    zod:{z},"@/lib/vipCoaching/server":{authorize:async()=>({actorId:"operator-fixture"})},
    "@/lib/vipCoaching/approvalMail":{approveAndInvite:async(actor,id)=>calls.push(["approve",{actor,id}])},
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

test("production waitlist, VIP review and payment links use the same exact origin",async()=>{
  const h=harness({...settings,VERCEL_ENV:"production"});
  assert.equal(h.intake.origin(),www);
  for (const host of [site,"https://elitepocketpt.com",www+".invalid","null",""]) {
    assert.equal((await h.post(contact,"waitlist",host)).status,403);
    await assert.rejects(h.intake.body(new Request(www,{method:"POST",headers:{"Content-Type":"application/json",Origin:host},body:"{}"})),e=>e.status===403);
  }
  assert.equal(h.calls.length,0);
  assert.equal((await h.post(contact,"waitlist",www)).status,200);
  assert.equal(harness().intake.origin(),site);
});

test("diary validates production origin independently of stale site settings and fails closed",()=>{
  const env={VERCEL_ENV:"production",VERCEL:"1",SB_URL:"https://bbxhhjyvzwkddazcioqr.supabase.co",ANALYSIS48_ENABLED:"true\n"};
  const diary=compile("lib/analysis/server.ts",{"server-only":{},"node:crypto":{createHmac},zod:{z},"@/lib/newsletterDelivery/service":{}},{process:{env}});
  assert.equal(diary.origin(),www);
  env.NEXT_PUBLIC_SITE_URL=site;
  assert.equal(diary.origin(),www);
  for (const flag of ["false","1","TRUE","",undefined]) {
    env.ANALYSIS48_ENABLED=flag;
    assert.throws(()=>diary.origin());
  }
  env.ANALYSIS48_ENABLED="true";
  env.SB_URL="https://elsewhere.invalid";
  assert.throws(()=>diary.origin());
  env.NEXT_PUBLIC_SITE_URL=env.SB_URL="http://127.0.0.1:1234";
  assert.throws(()=>diary.origin());
  delete env.VERCEL;
  delete env.VERCEL_ENV;
  assert.equal(diary.origin(),env.SB_URL);
});
