import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import ts from "typescript";
import { z } from "zod";
import Stripe from "stripe";

const env={
  COMMERCIAL_MODE:"sandbox",COMMERCIAL_STRIPE_KEY:"sk_test_fixture",COMMERCIAL_WEBHOOK_SECRET:"whsec_fixture",
  WEBSITE_INTAKE_REF:"xihextvkmyznsunuyquy",WEBSITE_INTAKE_SECRET:"fixture",WEBSITE_INTAKE_HASH_SECRET:"x".repeat(32),
  COMMERCIAL_CHALLENGE_PRICE:"price_challenge",COMMERCIAL_CHALLENGE_PRODUCT:"prod_challenge",
  COMMERCIAL_CHALLENGE_PROMO:"promo_intent",COMMERCIAL_CHALLENGE_COUPON:"coupon_intent",
  COMMERCIAL_VIP_PRICE:"price_vip",COMMERCIAL_VIP_PRODUCT:"prod_vip",
};
const id=crypto.randomUUID(),uid=crypto.randomUUID(),source=crypto.randomUUID(),actor=crypto.randomUUID();
const email="buyer@example.test", now=Math.floor(Date.now()/1000);
const expires_at=new Date((now+3600)*1000).toISOString();
const site="https://example.test";
const adminPath="app/api/admin/vip-clients/purchases/route";
const webhookPath="app/api/commercial/webhook/route";
const customerPath="app/api/commercial/checkout/route";
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
const sourceJs=new Map();
function load(file,imports,settings=env) {
  if (!sourceJs.has(file)) {
    const input=readFileSync(new URL("../src/"+file+".ts",import.meta.url),"utf8");
    sourceJs.set(file,ts.transpileModule(input,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText);
  }
  const exports={};
  vm.runInNewContext(sourceJs.get(file),{URL,Buffer,Response,exports,process:{env:settings},
    require(name){assert.ok(Object.hasOwn(imports,name),name);return imports[name]}});
  return exports;
}
function fixture(offer="challenge",overrides={}) {
  const vip=offer==="vip",cents=vip?19900:9950;
  const o={id,email,uid,source_id:source,offer,cents,revision:0,session:"cs_test_1",state:"open",customer:"cus_1",expires_at};
  const calls=[];
  const metadata={user_id:uid,commercial_order:id,source,offer,...(vip?{plan:"vip",tier:"vip"}:{})};
  const price={id:"price_"+offer,product:"prod_"+offer,unit_amount:19900,currency:"usd",recurring:vip?{interval:"month",interval_count:1}:null};
  const session={id:o.session,customer:o.customer,mode:vip?"subscription":"payment",metadata,
    customer_details:{email},status:"complete",payment_status:"paid",payment_intent:vip?null:"pi_one",
    subscription:vip?"sub_1":null,currency:"usd",amount_subtotal:19900,amount_total:cents,
    discounts:vip?[]:[{promotion_code:"promo_intent"}],total_details:{amount_tax:0,amount_discount:vip?0:9950},
    client_reference_id:uid,livemode:false,expires_at:now+3600,line_items:{data:[{quantity:1,price}]}};
  const charge={payment_intent:"pi_one",customer:o.customer,amount_captured:cents,created:now,paid:true,
    captured:true,currency:"usd",status:"succeeded",refunded:false,amount_refunded:0,livemode:false};
  const invoice={id:"in_1",amount_due:cents,amount_paid:cents,currency:"usd",status:"paid",customer:o.customer,
    parent:{subscription_details:{subscription:"sub_1",metadata}},status_transitions:{paid_at:now},livemode:false};
  const sub={id:"sub_1",status:"active",customer:o.customer,livemode:false,metadata,latest_invoice:invoice,
    items:{data:[{quantity:1,price,current_period_end:now+2592000}]}};
  const pi={id:"pi_one",customer:o.customer,currency:"usd",amount:cents,amount_received:cents,
    livemode:false,status:"succeeded",metadata,latest_charge:charge};
  const stripe={accounts:{retrieve:async()=>({id:"acct_1Up0vaLnxHPzqcwq"})},
    checkout:{sessions:{retrieve:async()=>session}},subscriptions:{retrieve:async()=>sub},
    invoicePayments:{list:async()=>({data:[{payment:{payment_intent:"pi_one"}}]})},
    paymentIntents:{retrieve:async()=>pi},webhooks:Stripe.webhooks};
  const store={origin:()=>site,body:async req=>req.json(),handle:fn=>fn(),
    sign:x=>crypto.createHmac("sha256",env.WEBSITE_INTAKE_HASH_SECRET).update(x).digest("base64url"),
    rpc:async(op,data)=>{
      calls.push({op,...data});
      if(op==="list")return {counts:{enabled:true},items:[{id:source,state:"approved",deadline:expires_at}]};
      if(op==="eligible")return {source};
      if(op==="prepare")return {...o,session:null,state:"creating"};
      if(op==="bind"){o.session=data.session;return {...o};}
      if(op==="order")return {...o};
      if(op==="settle")return {...o,...data};
      if(op==="fulfil")return {...o};
      throw Error("Unexpected action "+op);
    }};
  stripe.customers={list:async()=>({data:[{id:o.customer,email,metadata:{user_id:uid},balance:0,livemode:false}]})};
  stripe.subscriptions.list=async()=>({data:[]});
  stripe.checkout.sessions.list=async()=>({data:[]});
  stripe.checkout.sessions.create=async(params,options)=>{
    assert.equal(options.idempotencyKey,"commercial-session-"+id);
    assert.equal(params.customer,o.customer);
    assert.equal(params.metadata.source,source);
    assert.equal(params.mode,session.mode);
    assert.equal(params.payment_method_types.join(","),"card");
    assert.equal(params.wallet_options.link.display,"never");
    if(vip) assert.equal(params.subscription_data.metadata.tier,"vip");
    else assert.equal(params.discounts[0].promotion_code,"promo_intent");
    return session;
  };
  const user={id:uid,email,email_confirmed_at:expires_at};
  const db={auth:{getUser:async()=>({data:{user}})},from:table=>({
    select(){return this},eq(){return this},in(){return this},
    single:async()=>({data:{email,subscription_status:"inactive"}}),
    limit:async()=>{assert.equal(table,"Subscription");return {data:overrides.active?[{status:"active"}]:[]}}
  })};
  const deps={"node:crypto":crypto,"server-only":{},zod:{z},stripe:Stripe,
    "@/lib/vipCoaching/server":{HttpError,authorize:async()=>({actorId:actor})},
    "@/lib/newsletterDelivery/service":{serviceClient:()=>db},"@/lib/vipCoaching/intakeServer":store};
  const lib=load("lib/commercial/stripe",deps,{...env,...overrides});
  deps["./stripe"]=deps["@/lib/commercial/stripe"]={...lib,provider:()=>stripe,validateCatalog:async()=>{}};
  const rec=load("lib/commercial/reconcile",deps);
  deps["./reconcile"]=deps["@/lib/commercial/reconcile"]=rec;
  const checkout=load("lib/commercial/checkout",deps);
  deps["@/lib/commercial/checkout"]=checkout;
  return {lib,rec,stripe,o,calls,charge,session,sub,user,pi,route:path=>load(path,deps)};
}
const req=data=>new Request(site,{method:"POST",headers:{Authorization:"Bearer fixture"},body:JSON.stringify(data)});
test("production, live keys and other staging projects cannot accept commercial payments",async()=>{
  for(const config of [{SB_URL:"https://bbxhhjyvzwkddazcioqr.supabase.co"},{VERCEL_ENV:"production"},{COMMERCIAL_MODE:"live"},{COMMERCIAL_STRIPE_KEY:"sk_live_invalid"},
    {WEBSITE_INTAKE_REF:"other"}]){
    const {lib}=fixture("vip",config);
    for(const offer of ["vip","challenge"])assert.throws(()=>lib.provider(offer));
  }
  const {lib,stripe}=fixture();
  stripe.accounts.retrieve=async()=>({id:"wrong"});
  await assert.rejects(lib.checked(stripe,()=>assert.fail("financial operation")),/Wrong sandbox/);
});
test("owner-only invitation is signed and expires, paid app subscribers stop before Stripe",async()=>{
  const {lib,route,calls}=fixture("vip",{active:true});
  const {url}=await route(adminPath).POST(req({action:"invite",id:source}));
  const token=new URL(url).hash.slice(1);
  assert.equal(lib.verifyInvitation(token).source,source);
  assert.throws(()=>lib.verifyInvitation(token+"x"));
  assert.throws(()=>lib.verifyInvitation(lib.invitation(source,new Date(0).toISOString())));
  await assert.rejects(route(customerPath).POST(req({action:"checkout",offer:"vip",token,accepted:true})),/individual review/);
  assert.deepEqual(calls.map(x=>x.op),["list","eligible"]);
});
for(const offer of ["vip","challenge"])test(offer+" approved or registered identity opens the correct hosted Checkout",async()=>{
  const {lib,session,route,calls}=fixture(offer);
  session.status="open";session.payment_status="unpaid";session.url="https://checkout.stripe.com/c/pay/cs_test_1";
  const payload={offer,action:"checkout",accepted:true,...(offer==="vip"?{token:lib.invitation(source,expires_at)}:{email})};
  const post=route(customerPath).POST;
  if(offer==="challenge") await assert.rejects(post(req({...payload,email:"other@example.test"})),/same email/);
  await assert.rejects(post(req({...payload,amount:1})));
  await assert.rejects(post(req({...payload,accepted:false})));
  assert.equal(calls.length,0);
  assert.equal((await post(req(payload))).url,session.url);
  assert.deepEqual(calls.map(x=>x.op),["eligible","prepare","bind"]);
  assert.equal(calls[1].email,email);
  assert.equal(calls[1].uid,uid);
});
test("an ambiguous bind is recovered only from an exact Stripe session match",async()=>{
  const {o,rec,stripe,calls,session}=fixture();
  o.session=null;
  await assert.rejects(rec.reconcile(o));
  stripe.checkout.sessions.list=async()=>({data:[session]});
  assert.equal((await rec.reconcile(o)).state,"paid");
  assert.deepEqual(calls.map(x=>x.op),["bind","settle"]);
});
test("an account cannot confirm another purchase or substitute a client payment state",async()=>{
  const {route,user,calls}=fixture();
  const post=route(customerPath).POST;
  await assert.rejects(post(req({action:"status",id,paid:true})));
  user.id=crypto.randomUUID();
  await assert.rejects(post(req({action:"status",id})),/signed-in/);
  user.email_confirmed_at=null;
  await assert.rejects(post(req({action:"status",id})),/verified matching/);
  assert.ok(!calls.some(x=>x.op==="settle"));
});
test("same-account confirmation retrieves the canonical payment, cancellation redirects never grant access",async()=>{
  const {route,session,calls}=fixture();
  session.status="open";session.payment_status="unpaid";
  assert.equal((await route(customerPath).POST(req({action:"status",id}))).state,"open");
  assert.equal(calls.length,1);
  session.status="complete";session.payment_status="paid";
  const r=await route(customerPath).POST(req({action:"status",id}));
  assert.equal(r.state,"paid");assert.equal(r.cents,9950);
  for(const key of ["session","uid","email","customer"])assert.ok(!(key in r));
});
test("signed raw webhook, tampering, wrong mode and unrelated Stripe traffic",async()=>{
  const {route,calls,session}=fixture();
  const send=(event,tamper=false)=>{
    const payload=JSON.stringify(event);
    const header=Stripe.webhooks.generateTestHeaderString({payload,secret:env.COMMERCIAL_WEBHOOK_SECRET});
    return route(webhookPath).POST(new Request(site,{method:"POST",body:payload+(tamper?" ":""),headers:{"stripe-signature":header}}));
  };
  const e={id:"evt_fixture",livemode:false,type:"checkout.session.completed",data:{object:session}};
  assert.equal((await send(e,true)).status,400);
  assert.equal((await send({...e,livemode:true})).status,400);
  assert.equal((await send({...e,data:{object:{metadata:{}}}})).status,204);
  assert.equal(calls.length,0);
  assert.equal((await send(e)).status,204);
  assert.equal(calls.at(-1).event,"evt_fixture");
  assert.equal(calls.at(-1).state,"paid");
  assert.equal(calls.at(-1).payment,"pi_one");
});
test("mismatched money, discount, customer, line item, identity, unsettled charge fail closed",async()=>{
  for (const mutate of [x=>x.session.amount_total++,x=>x.session.discounts=[],x=>x.session.customer="wrong",
    x=>x.session.line_items.data[0].quantity=2,x=>x.session.metadata.user_id="wrong",x=>x.charge.captured=false,
    x=>x.session.payment_status="unpaid",x=>x.session.customer_details.email="wrong",x=>x.pi.amount_received--]){
    const h=fixture();mutate(h);
    await assert.rejects(h.rec.reconcile(h.o));
    assert.equal(h.calls.length,0);
  }
});
test("charge reversal, dispute and expired checkout cannot be marked fulfilled",async()=>{
  const {charge,session,rec,o}=fixture();
  charge.refunded=true;charge.amount_refunded=9950;
  assert.equal((await rec.reconcile(o)).state,"refunded");
  charge.disputed=true;
  assert.equal((await rec.reconcile(o)).state,"review");
  session.status="expired";session.payment_status="unpaid";
  assert.equal((await rec.reconcile(o)).state,"expired");
});
test("VIP paid period comes from current invoice, payment failure and cancellation supersede old events",async()=>{
  const {rec,o,sub}=fixture("vip");
  sub.cancel_at_period_end=true;
  const result=await rec.reconcile(o);
  assert.equal(result.state,"paid");assert.equal(result.subscription,"sub_1");
  assert.equal(result.cancel_at_end,true);assert.equal(Date.parse(result.end_at),(now+2592000)*1000);
  sub.status="past_due";assert.equal((await rec.reconcile(o)).state,"failed");
  sub.status="canceled";assert.equal((await rec.reconcile(o)).state,"ended");
});
test("owner records a grant with server-bound actor, cannot set payment or forge audit fields",async()=>{
  const {route,o,calls}=fixture();
  o.state="paid";o.cancel_at_end=false;
  const post=route(adminPath).POST;
  const data={id,action:"fulfil",revision:0,confirmed:true};
  for(const fields of [{actor:"forged"},{confirmed:false},{action:"mark_paid"},{revision:2}])
    await assert.rejects(post(req({...data,...fields})));
  await post(req(data));
  assert.equal(calls.at(-1).op,"fulfil");
  assert.equal(calls.at(-1).actor,actor);
});

test("INTENT50 applies only to the exact one-time challenge price and unrestricted single-use coupon", async()=>{
  const {lib,stripe,o}=fixture();
  const product={id:"prod_challenge",active:true,livemode:false};
  const price={id:"price_challenge",product,active:true,livemode:false,currency:"usd",unit_amount:19900,
    billing_scheme:"per_unit",type:"one_time",recurring:null};
  const coupon={id:"coupon_intent",livemode:false,valid:true,duration:"once",percent_off:50,
    redeem_by:lib.cutoff,applies_to:{products:[product.id]}};
  const promo={id:"promo_intent",code:"INTENT50",livemode:false,active:true,expires_at:lib.cutoff,
    promotion:{type:"coupon",coupon:coupon.id},restrictions:{first_time_transaction:false}};
  stripe.prices={retrieve:async()=>price};
  stripe.coupons={retrieve:async()=>coupon};
  stripe.promotionCodes={retrieve:async()=>promo};
  await lib.validateCatalog(stripe,"challenge");
  const params=lib.checkoutParams(o,site);
  assert.equal(params.discounts[0].promotion_code,promo.id);
  assert.match(params.custom_text.submit.message,/INTENT50.*99.50.*31 December 2026.*1 January 2027.*11 February 2027/);
  for(const patch of [{code:"FIRST50"},{max_redemptions:1},{active:false},{expires_at:lib.cutoff+1}]) {
    stripe.promotionCodes.retrieve=async()=>({...promo,...patch});
    await assert.rejects(lib.validateCatalog(stripe,"challenge"));
  }
});
