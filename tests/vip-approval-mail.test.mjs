import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import vm from "node:vm";
import ts from "typescript";
import {z} from "zod";

const moduleCache=new Map();
function load(file,deps) {
  const path=new URL("../src/"+file+".ts",import.meta.url);
  if(!moduleCache.has(file)) moduleCache.set(file,ts.transpileModule(readFileSync(path,"utf8"),
    {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText);
  const exports={};
  vm.runInNewContext(moduleCache.get(file),{exports,process:{env:{RESEND_API_KEY:"fixture"}},
    require(name){if(name==="server-only")return {};assert.ok(Object.hasOwn(deps,name),name);return deps[name];}});
  return exports;
}
const template=load("lib/vipCoaching/acceptanceEmail",{});
const subject="You’ve been accepted for VIP Coaching with Coach Mike";
const deadline="2037-01-03T12:00:59.555Z";
const link="https://www.elitepocketpt.com/vip-coaching/invite#isolated.signed.reference";
for(const [name,expected] of [[" Alice Smith ","Alice"],["Élodie-Anne","Élodie-Anne"],["محمد عمر","محمد"],["吴","吴"],["O’Neil","O’Neil"],["   ","there"],[null,"there"],["<img>","there"]]){
  test("personal greeting for "+String(name),()=>{
    const {html,text}=template.acceptanceEmail(name,deadline,link);
    assert.ok(html.includes("Hi "+expected+",")&&text.includes("Hi "+expected+","));
    assert.ok(!html.includes("<img>"));
  });
}
test("HTML, plain text and bound link keep the approved wording and Dubai cutoffs",()=>{
  const {html,text}=template.acceptanceEmail("O'Brien & Co",deadline,link);
  assert.ok(html.includes("O&#39;Brien")&&text.includes("O'Brien"));
  assert.ok(html.includes('href="'+link+'"')&&text.includes(link));
  assert.equal((html.match(/<a /g)||[]).length,1);
  assert.equal((html.match(/<img /g)||[]).length,3);
  for(const img of ["Home-PageV2.PNG","health-dashboardV2.png","nutrition-pageV2.png"])assert.ok(html.includes(img));
  assert.ok(Buffer.byteLength(html)<45000);
  assert.doesNotMatch(html,/coach-mike-profile|data:image|<(script|form|button)\b|display:\s*(grid|flex)/i);
  for(const line of ["Individual training programme","Personal nutrition plan","Two private calls each month",
    "Full Elite Pocket PT membership","$199 USD per month","Have a promotion code? Enter it at Stripe Checkout.",
    "3 January 2037 at 16:00 Dubai time (UTC+4)","3 January 2037 at 15:29 Dubai time (UTC+4)",
    "Secure my VIP place","Within 24 hours of payment, I’ll personally send you a link to book your first one-to-one Zoom call.",
    "You won’t need to buy another subscription.","Be independent for longer.","Download Elite Pocket PT from the App Store or Google Play"])
    assert.ok(text.includes(line)&&html.includes(line),line);
  assert.ok(html.includes("Your place is reserved for 48 hours. I’ll send your Zoom booking link within 24 hours of payment."));
  assert.ok(template.acceptanceEmail("Name","2037-01-01T20:04:37Z",link).text.includes("1 January 2037 at 23:33"));
});

function harness(opts={}) {
  const id=randomUUID(), actor=randomUUID(),address="stored@example.test",sent=[],events=[];
  let approved=!!opts.historical,revision=0,saved;
  const intake={
    async rpc(op,p){
      events.push(op);
      if(op==="list")return {items:[{id,deadline}]};
      if(op==="vip_mail_status")return {items:{}};
      if(op==="vip_reservation")return {source:id,email:opts.wrong?"other@example.test":address};
      assert.equal(p.actor,actor);
      if(op==="vip_mail_approve"){
        if(approved||opts.invalid)throw Error("invalid transition");
        approved=true;return {state:"approved",deadline};
      }
      if(op==="vip_mail_claim"){
        if(opts.claimFails||!approved||opts.historical||p.revision!==revision||saved==="accepted")throw Error("no claim");
        return {id,deadline:opts.expired?"2020-01-01T00:00:00Z":deadline,email:address,name:"Renée O'Connor",revision:++revision};
      }
      if(op==="vip_mail_finish"){
        if(opts.lostAck)throw Error("response lost");
        saved=p.outcome;revision++;return {state:saved};
      }
      return {state:op};
    },handle:fn=>fn(),body:async r=>r,
  };
  const service=load("lib/vipCoaching/approvalMail",{
    "./intakeServer":intake,"./acceptanceEmail":template,
    "../commercial/stripe":{enabled:()=>true,liveMode:()=>false,inviteUrl:(source,end)=>{assert.equal(source,id);assert.equal(end,deadline);return link;}},
    "../commercial/vipAccount":{accountCheck:async email=>{if(opts.protected)throw Error("conflict");assert.equal(email,address);}},
    resend:{Resend:class{emails={send:async(msg,options)=>{
      sent.push({msg,options});
      if(opts.timeout&&sent.length===1)throw Error("timeout");
      if(opts.rejected)return {error:{statusCode:422}};
      return {data:{id:randomUUID()}};
    }}}},
  });
  const route=load("app/api/admin/vip-clients/applications/route",{
    zod:{z},"@/lib/vipCoaching/approvalMail":service,"@/lib/vipCoaching/intakeServer":intake,
    "@/lib/vipCoaching/server":{authorize:async()=>{if(opts.unauthorized)throw Error("unauthorized");return {actorId:actor};}},
  });
  return {approve:extra=>route.POST({action:"approve",id,reviewed:true,...extra}),route,id,events,sent,
    retry:revision=>route.POST({id,action:"retryInvitation",revision,deadline}),approved:()=>approved};
}
test("only the winning staff approval sends, using the committed record",async()=>{
  const h=harness();
  const results=await Promise.allSettled([h.approve(),h.approve()]);
  assert.equal(results.filter(v=>v.status==="fulfilled").length,1);
  assert.equal(h.sent.length,1);const {msg,options}=h.sent[0];
  assert.equal(msg.subject,subject);assert.equal(msg.from,"Elite Pocket PT <hello@elitepocketpt.com>");
  assert.equal(msg.replyTo,"mike@elitepocketpt.com");assert.equal(msg.to,"stored@example.test");
  assert.ok(msg.html.includes("Hi Renée,")&&msg.text.includes(link));
  assert.equal(options.idempotencyKey,"vip-approval/"+h.id+"/"+Date.parse(deadline));
  await assert.rejects(h.approve());await assert.rejects(h.retry(2));assert.equal(h.sent.length,1);
});
test("client cannot override the stored recipient or review",async()=>{
  const h=harness();await assert.rejects(h.approve({email:"other@example.test"}));await assert.rejects(h.approve({reviewed:false}));
  assert.deepEqual(h.events,[]);
});
for(const flag of ["unauthorized","invalid","historical","protected","claimFails","expired","wrong"]){
  test("no send for "+flag,async()=>{
    const h=harness({[flag]:true});await Promise.allSettled([h.approve()]);assert.equal(h.sent.length,0);
  });
}
test("review, decline, revoke, queue refresh never send",async()=>{
  const h=harness();for(const action of ["review","decline","revoke"])await h.route.POST({id:h.id,action});
  await h.route.GET({});assert.equal(h.sent.length,0);
});
for(const flag of ["timeout","rejected","lostAck"]){
  test(flag+" preserves approval and reports only what is known",async()=>{
    const h=harness({[flag]:true});const r=await h.approve();
    assert.ok(h.approved());assert.equal(r.invitation,flag==="rejected"?"failed":"unknown");
    await assert.rejects(h.approve());assert.equal(h.sent.length,1);
    if(flag==="timeout"){
      await assert.rejects(h.retry(0));await h.retry(2);
      assert.equal(h.sent.length,2);assert.equal(JSON.stringify(h.sent[0]),JSON.stringify(h.sent[1]));
    }
  });
}
