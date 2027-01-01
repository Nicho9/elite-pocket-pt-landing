import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import ts from "typescript";
import { z } from "zod";
import Stripe from "stripe";

const env={
  COMMERCIAL_CHALLENGE_ENABLED:"true",COMMERCIAL_MODE:"sandbox",COMMERCIAL_STRIPE_KEY:"sk_test_fixture",COMMERCIAL_WEBHOOK_SECRET:"whsec_fixture",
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
function load(file,imports,settings=env,globals={}) {
  if (!sourceJs.has(file)) {
    const input=readFileSync(new URL("../src/"+file+".ts",import.meta.url),"utf8");
    sourceJs.set(file,ts.transpileModule(input,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText);
  }
  const exports={};
  vm.runInNewContext(sourceJs.get(file),{URL,Buffer,Response,exports,process:{env:settings},...globals,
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
      if(op==="vip_reservation")return {source,email};
      if(op==="vip_prepare"){
        Object.assign(o,{uid:null,vip_candidate:data.candidate,vip_live:false});
        return {...o,session:null,state:"creating"};
      }
      if(op==="prepare")return {...o,session:null,state:"creating"};
      if(op==="bind"){o.session=data.session;return {...o};}
      if(op==="order")return {...o};
      if(op==="settle" || op==="challenge_settle")return {...o,...data};
      if(op==="fulfil")return {...o};
      throw Error("Unexpected action "+op);
    }};
  stripe.customers={list:async()=>({data:[{id:o.customer,email,metadata:{vip_application:source},balance:0,livemode:false}]}),listPaymentMethods:async()=>({data:[]})};
  stripe.subscriptions.list=async()=>({data:[]});
  stripe.checkout.sessions.list=async()=>({data:[]});
  stripe.checkout.sessions.create=async(params,options)=>{
    assert.equal(options.idempotencyKey,"commercial-session-"+id);
    assert.equal(params.customer,o.customer);
    assert.equal(params.metadata.source,source);
    assert.equal(params.mode,session.mode);
    assert.equal(params.payment_method_types.join(","),"card");
    assert.equal(params.wallet_options.link.display,"never");
    if(vip) {
      assert.equal(params.subscription_data.metadata.tier,"vip");
      assert.equal(params.subscription_data.metadata.guest,"vip-v1");
      assert.equal(params.subscription_data.metadata.user_id,undefined);
      assert.equal(params.metadata.user_id,undefined);
      assert.equal(params.client_reference_id,id);
      assert.equal(params.allow_promotion_codes,true);
      assert.ok(params.success_url.startsWith(site+"/commercial/confirmation#"+id+"."));
      Object.assign(session,{metadata:params.metadata,allow_promotion_codes:true,client_reference_id:id});
    }
    else assert.equal(params.discounts[0].promotion_code,"promo_intent");
    return session;
  };
  const user={id:uid,email,email_confirmed_at:expires_at};
  const db={auth:{getUser:async()=>({data:{user}})},from:table=>({
    select(){return this},eq(){return this},in(){return this},
    single:async()=>({data:{email,subscription_status:"inactive"}}),
    limit:async()=>{assert.equal(table,"Subscription");return {data:overrides.active?[{status:"active"}]:[]}}
  })};
  const deps={"@/lib/commercial/band":{bandEvent:async()=>false},"node:crypto":crypto,"server-only":{},zod:{z},stripe:Stripe,
    "@/lib/vipCoaching/server":{HttpError,authorize:async()=>({actorId:actor})},
    "@/lib/newsletterDelivery/service":{serviceClient:()=>db},"@/lib/vipCoaching/intakeServer":store};
  const lib=load("lib/commercial/stripe",deps,{...env,...overrides});
  deps["./stripe"]=deps["@/lib/commercial/stripe"]={...lib,provider:()=>stripe,validateCatalog:async()=>{}};
  const rec=load("lib/commercial/reconcile",deps);
  deps["./reconcile"]=deps["@/lib/commercial/reconcile"]=rec;
  deps["./vipAccount"]={accountCheck:async addr=>{
    assert.equal(addr,email);
    if(overrides.active)lib.conflict();
    return {uid:null,customer:null};
  }};
  const checkout=load("lib/commercial/checkout",deps);
  deps["@/lib/commercial/checkout"]=checkout;
  return {lib,rec,stripe,o,calls,charge,session,sub,user,pi,store,checkout,route:path=>load(path,deps)};
}
const req=data=>new Request(site,{method:"POST",headers:{Authorization:"Bearer fixture"},body:JSON.stringify(data)});
test("sandbox refuses production configuration, live keys and other staging projects",async()=>{
  for(const config of [{SB_URL:"https://bbxhhjyvzwkddazcioqr.supabase.co"},{VERCEL_ENV:"production"},{COMMERCIAL_MODE:"live"},{COMMERCIAL_STRIPE_KEY:"sk_live_invalid"},
    {WEBSITE_INTAKE_REF:"other"}]){
    const {lib}=fixture("vip",config);
    for(const offer of ["vip","challenge"])assert.throws(()=>lib.provider(offer));
  }
  const {lib,stripe}=fixture();
  stripe.accounts.retrieve=async()=>({id:"wrong"});
  await assert.rejects(lib.checked(stripe,()=>assert.fail("financial operation")),/Wrong Stripe account/);
});
test("owner-only invitation is signed and expires, paid app subscribers stop before Stripe",async()=>{
  const {lib,route,calls}=fixture("vip",{active:true});
  const {url}=await route(adminPath).POST(req({action:"invite",id:source}));
  const token=new URL(url).hash.slice(1);
  assert.equal(lib.verifyInvitation(token).source,source);
  assert.throws(()=>lib.verifyInvitation(token+"x"));
  assert.throws(()=>lib.verifyInvitation(lib.invitation(source,new Date(0).toISOString())));
  await assert.rejects(route(customerPath).POST(req({action:"checkout",offer:"vip",token,accepted:true})),/individual review/);
  assert.deepEqual(calls.map(x=>x.op),["list","vip_reservation"]);
});
test("Signed expiry differs from damage and legacy status still requires verification",async()=>{
  const {lib,checkout,calls,user}=fixture("vip");
  const expired=lib.invitation(source,new Date(0).toISOString());
  assert.throws(()=>lib.verifyInvitation(expired),/expired/);
  assert.throws(()=>lib.verifyInvitation(expired+"x"),/incomplete or invalid/);
  const post=()=>checkout.identity(req({}));
  user.new_email="pending@example.test";
  await assert.rejects(post(),/email change is pending/);
  user.new_email=null;
  user.email_confirmed_at=null;
  await assert.rejects(post(),/confirm your email/);
  assert.deepEqual(calls,[]);
});
test("VIP reservation errors give safe next steps without revealing an applicant address",async()=>{
  let error="ineligible";
  const {rpc}=load("lib/vipCoaching/intakeServer",{
    "server-only":{},"node:crypto":crypto,zod:{z},resend:{},
    "@/lib/newsletterDelivery/service":{},"./server":{HttpError},"./intake":{ratings:[]},
  },{...env,WEBSITE_INTAKE_SECRET:"sb_secret_"+"x".repeat(32)},{
    AbortSignal,fetch:async()=>Response.json({error}),
  });
  for (const op of ["vip_reservation","vip_prepare"]) {
    for (const [reason,pattern] of [["ineligible",/active reservation/],
      ["deadline",/31 minutes/],["closed",/checkout is paused/]]) {
      error=reason;
      await assert.rejects(rpc(op,{offer:"vip",email}),(e)=>
        e.status===409 && pattern.test(e.message) && !e.message.includes(email));
    }
  }
  error="ineligible";
  await assert.rejects(rpc("challenge_prepare",{}),/original checkout tab/);
});
test("VIP invitation alone opens hosted Checkout and binds the application address",async()=>{
  const offer="vip";
  const {lib,session,route,calls}=fixture(offer);
  session.status="open";session.payment_status="unpaid";session.url="https://checkout.stripe.com/c/pay/cs_test_1";
  const payload={offer,action:"checkout",accepted:true,...(offer==="vip"?{token:lib.invitation(source,expires_at)}:{email})};
  const post=route(customerPath).POST;
  await assert.rejects(post(req({action:"checkout",offer:"challenge",email,accepted:true})));
  await assert.rejects(post(req({...payload,amount:1})));
  await assert.rejects(post(req({...payload,accepted:false})));
  assert.equal(calls.length,0);
  await assert.rejects(post(req({...payload,email:"other@example.test"})));
  await assert.rejects(post(req({...payload,uid})));
  assert.equal((await post(new Request(site,{method:"POST",body:JSON.stringify(payload)}))).url,session.url);
  assert.deepEqual(calls.map(x=>x.op),["vip_reservation","vip_prepare","bind"]);
  assert.equal(calls[1].email,email);
  assert.equal(calls[1].candidate,null);
  assert.equal(calls[1].uid,undefined);
});
test("Guest VIP never exposes a previously saved card or accepts a changed customer",async()=>{
  for(const saved of [false,true]){
    const {stripe,lib,route,calls}=fixture("vip");
    if(saved) stripe.customers.listPaymentMethods=async()=>({data:[{id:"pm_saved"}]});
    else stripe.customers.list=async()=>({data:[{id:"cus_2",email,metadata:{user_id:actor},balance:0,livemode:false}]});
    await assert.rejects(route(customerPath).POST(req({action:"checkout",offer:"vip",accepted:true,
      token:lib.invitation(source,expires_at)})),/individual review/);
    assert.deepEqual(calls.map(x=>x.op),["vip_reservation"]);
  }
});
test("Guest VIP status is a signed read-only receipt without identity or payment authority",async()=>{
  const {o,lib,route,calls}=fixture("vip");
  Object.assign(o,{vip_live:false,uid:null});
  const post=key=>route(customerPath).POST(req({action:"vip_status",key}));
  await assert.rejects(post(actor+"."+lib.vipReturn(id).split(".")[1]),/original Stripe/);
  const key=lib.vipReturn(id);
  assert.deepEqual({...await post(key)},{state:"open",active:false,sent:false});
  Object.assign(o,{state:"paid",end_at:expires_at,uid,vip_activated_at:expires_at,vip_sent_at:expires_at});
  assert.deepEqual({...await post(key)},{state:"paid",active:true,sent:true});
  assert.deepEqual(calls.map(x=>x.op),["order","order"]);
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
  await assert.rejects(post(req({action:"status",id})),/confirm your email/);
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
    redeem_by:null,applies_to:{products:[product.id]}};
  const promo={id:"promo_intent",code:"INTENT50",livemode:false,active:true,expires_at:null,
    promotion:{type:"coupon",coupon:coupon.id},restrictions:{first_time_transaction:false}};
  stripe.prices={retrieve:async()=>price};
  stripe.coupons={retrieve:async()=>coupon};
  stripe.promotionCodes={retrieve:async()=>promo};
  await lib.validateCatalog(stripe,"challenge");
  const params=lib.checkoutParams(o,site);
  assert.equal(params.discounts[0].promotion_code,promo.id);
  assert.match(params.custom_text.submit.message,/INTENT50.*99.50.*42 days.*selected start date.*No renewal/);
  for(const patch of [{code:"FIRST50"},{max_redemptions:1},{active:false},{expires_at:now+1}]) {
    stripe.promotionCodes.retrieve=async()=>({...promo,...patch});
    await assert.rejects(lib.validateCatalog(stripe,"challenge"));
  }
});

function guestFixture() {
  const f=fixture();
  const {o,session,pi,charge}=f;
  Object.assign(o,{customer:null,uid:null,name:"Test Buyer",start_at:"2027-01-04T00:00:00+04:00",end_at:"2027-02-15T00:00:00+04:00"});
  session.customer=null;
  session.customer_email=email;
  session.client_reference_id=o.id;
  delete session.metadata.user_id;
  session.metadata.guest="six-week-v1";
  pi.customer=charge.customer=null;
  return f;
}
test("live challenge switch is independent and pausing sales keeps reconciliation available",()=>{
  const production={COMMERCIAL_MODE:"production",VERCEL_ENV:"production",COMMERCIAL_STRIPE_KEY:"sk_live_fixture",
    RESEND_API_KEY:"fixture",NEXT_PUBLIC_SITE_URL:"https://legacy-origin.invalid",
    SB_URL:"https://bbxhhjyvzwkddazcioqr.supabase.co",COMMERCIAL_VIP_PRICE:"",COMMERCIAL_VIP_PRODUCT:""};
  const {lib}=fixture("challenge",production);
  assert.equal(lib.enabled("vip"),false);
  assert.equal(lib.enabled("challenge"),true);
  assert.equal(lib.challengeOrigin(),"https://www.elitepocketpt.com");
  const paused=fixture("challenge",{...production,COMMERCIAL_CHALLENGE_ENABLED:"false"}).lib;
  assert.equal(paused.enabled("challenge"),false);
  assert.equal(paused.configured("challenge"),true);
  for(const option of [{VERCEL_ENV:"preview"},{COMMERCIAL_STRIPE_KEY:"sk_test_fixture"},{RESEND_API_KEY:""},
    {COMMERCIAL_CHALLENGE_COUPON:""},{WEBSITE_INTAKE_REF:"bbxhhjyvzwkddazcioqr"},{COMMERCIAL_WEBHOOK_SECRET:""}])
    assert.equal(fixture("challenge",{...production,...option}).lib.enabled("challenge"),false);
  const vip=fixture("vip",{...production,COMMERCIAL_VIP_ENABLED:"true",COMMERCIAL_VIP_PRICE:"price_vip",
    COMMERCIAL_VIP_PRODUCT:"prod_vip",COMMERCIAL_CHALLENGE_ENABLED:"false",COMMERCIAL_CHALLENGE_PRODUCT:""}).lib;
  assert.equal(vip.enabled("vip"),true);
  assert.equal(vip.enabled("challenge"),false);
});
test("guest checkout has no app or stored customer and no client control over pricing",async()=>{
  const {checkout,session,stripe,o,store,user}=guestFixture();
  user.email_confirmed_at=null;
  const ops=[];
  store.rpc=async(op,p)=>{
    ops.push(op);
    if(op==="challenge_prepare"){
      assert.equal(p.email,email);
      assert.equal(p.startOn,"2027-01-04");
      assert.ok(!p.attempt && p.guest.length===43 && p.bucket.length===43);
      return {...o,session:null,state:"creating"};
    }
    assert.equal(op,"challenge_bind");
    return {...o};
  };
  stripe.checkout.sessions.create=async(params,opts)=>{
    assert.equal(opts.idempotencyKey,"commercial-session-"+id);
    assert.equal(params.mode,"payment");
    assert.equal(params.customer_email,email);
    assert.equal(params.customer_creation,"if_required");
    assert.equal(params.client_reference_id,id);
    assert.equal(params.discounts[0].promotion_code,"promo_intent");
    assert.equal(params.line_items[0].quantity,1);
    assert.equal(params.line_items[0].price,"price_challenge");
    assert.ok(!params.customer && !params.metadata.user_id && !params.subscription_data);
    assert.notEqual(params.success_url,params.cancel_url);
    assert.ok(!JSON.stringify(params.metadata).includes(email));
    return session;
  };
  session.status="open";session.payment_status="unpaid";session.url="https://checkout.stripe.com/c/pay/cs_test_1";
  const payload={name:o.name,email,startOn:"2027-01-04",attempt:"a".repeat(64),consent:true,code:"INTENT50"};
  assert.equal((await checkout.guestCheckout(new Request(site),payload)).url,session.url);
  assert.deepEqual(ops,["challenge_prepare","challenge_bind"]);
  await assert.rejects(checkout.guestCheckout(new Request(site),{...payload,startOn:"2027-01-05"}));
});
test("guest completed, asynchronous failure and late successful evidence are verified independently",async()=>{
  const {session,rec,pi,charge,calls,stripe}=guestFixture();
  const event=type=>({id:"evt_guest",type:"checkout.session."+type,livemode:false,data:{object:session}});
  session.payment_status="unpaid";
  await rec.consume(stripe,event("completed"));
  assert.deepEqual(calls.map(c=>c.op),["order"]);
  pi.status="requires_payment_method";pi.amount_received=0;
  await rec.consume(stripe,event("async_payment_failed"));
  assert.equal(calls.at(-1).op,"challenge_settle");
  assert.equal(calls.at(-1).state,"failed");
  assert.equal(calls.at(-1).paid_at,undefined);
  session.payment_status="paid";pi.status="succeeded";pi.amount_received=9950;
  await rec.consume(stripe,event("async_payment_succeeded"));
  assert.equal(calls.at(-1).state,"paid");
  assert.equal(calls.at(-1).payment,"pi_one");
  assert.equal(calls.at(-1).paid_at,new Date(charge.created*1000).toISOString());
  for(const mutate of [x=>x.pi.amount_received--,x=>x.session.customer_email="other@example.test",
    x=>x.session.client_reference_id=uid,x=>x.session.customer="cus_vip",x=>x.session.subscription="sub_bad",
    x=>x.pi.metadata={...x.pi.metadata,source:"other"},x=>x.session.amount_total=19900,
    x=>x.session.line_items.data[0].price.product="prod_vip",x=>x.charge.captured=false]){
    const h=guestFixture();mutate(h);
    await assert.rejects(h.rec.reconcile(h.o));
    assert.equal(h.calls.length,0);
  }
});
test("simultaneous browser and Stripe expiration acknowledge only the same committed guest cancellation",async()=>{
  const {session,o,store,rec,stripe}=guestFixture();
  Object.assign(session,{status:"expired",payment_status:"unpaid",payment_intent:null});
  let saved={...o};
  const event={id:"evt_expired",type:"checkout.session.expired",livemode:false,data:{object:session}};
  let writes=0;
  store.rpc=async(op,p)=>{
    if(op==="order")return {...saved};
    assert.equal(op,"challenge_settle");
    assert.equal(p.state,"expired");
    if(p.revision!==saved.revision)throw Error("stale revision");
    writes++;
    saved={...o,revision:o.revision+1,state:"expired"};
    return {...saved};
  };
  const [browser]=await Promise.all([rec.reconcile(o),rec.consume(stripe,event)]);
  assert.equal(browser.state,"expired");
  assert.equal(writes,1);
  assert.equal((await rec.reconcile(o)).state,"expired");
  for(const change of [{state:"open"},{state:"paid"},{session:"cs_test_wrong"},{payment:"pi_wrong"},{uid}]){
    saved={...o,state:"expired",revision:o.revision+1,...change};
    await assert.rejects(rec.reconcile(o),/stale revision/);
  }
});
test("only verified guest payment sends separate idempotent owner and buyer confirmations",async()=>{
  const {o}=guestFixture();
  const sent=new Set(),calls=[],outbox=[];
  let failure=true;
  const rpc=async(op,p)=>{
    calls.push(op);
    if(op==="challenge_claim")return sent.has(p.recipient)?{sent:true}:{claim:p.recipient};
    assert.equal(op,"challenge_sent");
    assert.equal(p.claim,p.recipient);
    assert.equal(p.payment,"pi_paid");
    sent.add(p.recipient);
    return {recorded:true};
  };
  class Resend {
    emails={send:async(data,opts)=>{
      outbox.push({data,key:opts.idempotencyKey});
      if(failure && data.to===email){failure=false;return {error:{}};}
      return {data:{id:"mail-id"}};
    }};
  }
  const notify=load("lib/commercial/guestNotification",{"server-only":{},resend:{Resend},"./stripe":{liveMode:()=>true},
    "@/lib/vipCoaching/intakeServer":{rpc}},{RESEND_API_KEY:"fixture"}).notifyGuestPurchase;
  await assert.rejects(notify(o));assert.equal(calls.length,0);
  const paid={...o,state:"paid",payment:"pi_paid",paid_at:new Date().toISOString()};
  await assert.rejects(notify(paid));
  await notify(paid);await notify(paid);
  assert.equal(sent.size,2);
  assert.equal(outbox.filter(m=>m.data.to==="mike@elitepocketpt.com").length,1);
  const buyer=outbox.filter(m=>m.data.to===email);
  assert.equal(buyer.length,2);assert.equal(buyer[0].key,buyer[1].key);
  assert.notEqual(buyer[0].key,outbox[0].key);
  assert.match(buyer[0].data.text,/99\.50.*No automatic renewal/);
  assert.match(buyer[0].data.text,/14 February 2027 inclusive/);
  assert.match(outbox[0].data.text,/15 February 2027/);
  assert.doesNotMatch(buyer[0].data.text,/admin|pi_paid|cs_test/);
});

test("signed guest webhook retries delivery failures and rejects an unrelated session",async()=>{
  const {o,session,pi,charge,stripe,store}=guestFixture();
  const live={...env,COMMERCIAL_MODE:"production",VERCEL_ENV:"production",RESEND_API_KEY:"fixture",
    COMMERCIAL_STRIPE_KEY:"sk_live_fixture",COMMERCIAL_CHALLENGE_ENABLED:"false",COMMERCIAL_VIP_ENABLED:"false"};
  for(const object of [session,pi,charge])object.livemode=true;
  session.id=o.session="cs_live_fixture";
  stripe.accounts.retrieve=async()=>({id:"acct_1L4aAoLuPG1NFWds"});
  const deps={"@/lib/commercial/band":{bandEvent:async()=>false},"server-only":{},"node:crypto":crypto,stripe:Stripe,
    "@/lib/vipCoaching/intakeServer":store,"@/lib/vipCoaching/server":{HttpError}};
  const lib=load("lib/commercial/stripe",deps,live);
  deps["./stripe"]=deps["@/lib/commercial/stripe"]={...lib,provider:()=>stripe};
  const events=new Set(),delivered=new Set(),mail=[];
  let drop=true;
  store.rpc=async(op,p)=>{
    if(op==="order")return {...o};
    if(op==="challenge_settle"){
      assert.equal(p.state,"paid");assert.equal(p.payment,"pi_one");
      events.add(p.event);
      Object.assign(o,{state:p.state,payment:p.payment,paid_at:p.paid_at});
      return {...o};
    }
    if(op==="challenge_claim")return delivered.has(p.recipient)?{sent:true}:{claim:p.recipient};
    assert.equal(op,"challenge_sent");
    delivered.add(p.recipient);
    return {recorded:true};
  };
  class Resend {
    emails={send:async(message,options)=>{
      mail.push([message.to,options.idempotencyKey]);
      if(drop && message.to===email){drop=false;throw Error("network lost");}
      return {data:{id:"delivery"}};
    }};
  }
  deps["./guestNotification"]=load("lib/commercial/guestNotification",{...deps,resend:{Resend}},live);
  deps["@/lib/commercial/reconcile"]=load("lib/commercial/reconcile",deps,live);
  const handler=load(webhookPath,deps,live);
  const post=async(object)=>{
    const payload=JSON.stringify({id:"evt_live_fixture",type:"checkout.session.completed",livemode:true,data:{object}});
    const signature=Stripe.webhooks.generateTestHeaderString({payload,secret:env.COMMERCIAL_WEBHOOK_SECRET});
    const result=await handler.POST(new Request(site,{method:"POST",body:payload,headers:{"stripe-signature":signature}}));
    return result.status;
  };
  assert.equal(await post({...session,id:"cs_live_unrelated"}),503);
  assert.equal(mail.length,0);
  charge.captured=false;
  assert.equal(await post(session),503);
  assert.equal(mail.length,0);
  charge.captured=true;
  assert.equal(await post(session),503);
  assert.equal(await post(session),204);
  assert.equal(await post(session),204);
  assert.equal(events.size,1);
  assert.deepEqual(mail.map(m=>m[0]),["mike@elitepocketpt.com",email,email]);
  assert.equal(mail[1][1],mail[2][1]);
  assert.equal(delivered.size,2);
});

test("VIP accepts a verified lifetime discount and requires matching monthly receipts",async()=>{
  const {rec,o,stripe,session,sub,pi,charge}=fixture("vip");
  session.allow_promotion_codes=true;
  assert.equal((await rec.reconcile(o)).state,"paid");
  session.amount_total=14925;
  session.total_details.amount_discount=4975;
  session.discounts=[{promotion_code:"promo_vip"}];
  const coupon={id:"vip_coupon",livemode:false,duration:"forever",percent_off:25,applies_to:{products:["prod_vip"]}};
  stripe.promotionCodes={retrieve:async id=>({id,livemode:false,promotion:{type:"coupon",coupon:coupon.id}})};
  stripe.coupons={retrieve:async()=>coupon};
  await assert.rejects(rec.reconcile(o));
  sub.latest_invoice.amount_paid=sub.latest_invoice.amount_due=14925;
  await assert.rejects(rec.reconcile(o));
  pi.amount=pi.amount_received=charge.amount_captured=14925;
  assert.equal((await rec.reconcile(o)).state,"paid");
  assert.equal(o.cents,19900);
  sub.latest_invoice.id="in_renewal";
  sub.items.data[0].current_period_end+=2592000;
  assert.equal((await rec.reconcile(o,"evt_renewal")).state,"paid");
  for(const patch of [{duration:"once"},{percent_off:50},{applies_to:{products:["prod_challenge"]}},
    {applies_to:{products:["prod_challenge","prod_vip"]}},{livemode:true}]) {
    stripe.coupons.retrieve=async()=>({...coupon,...patch});
    await assert.rejects(rec.reconcile(o));
  }
});

test("Guest VIP activation rejects bad evidence and waits for a committed paid place",async()=>{
  function guestVip() {
    const h=fixture("vip");
    Object.assign(h.o,{uid:null,vip_live:false,vip_candidate:null});
    delete h.session.metadata.user_id;
    h.session.metadata.guest="vip-v1";
    Object.assign(h.session,{client_reference_id:id,allow_promotion_codes:true});
    return h;
  }
  for(const change of [
    h=>h.sub.metadata.user_id=uid,h=>h.session.customer_details.email="other@example.test",
    h=>h.session.client_reference_id=actor,h=>h.session.metadata.source=actor,
    h=>h.session.payment_status="unpaid",h=>h.sub.latest_invoice.amount_paid--,
    h=>h.charge.captured=false,h=>h.pi.amount_received--,h=>h.o.vip_live=true,
  ]){
    const h=guestVip();
    change(h);
    await assert.rejects(h.rec.reconcile(h.o),/evidence mismatch/);
    assert.equal(h.calls.length,0);
  }
  const {o,rec,store,session}=guestVip();
  session.status="open";session.payment_status="unpaid";
  assert.equal((await rec.reconcile(o)).state,"open");
  session.status="complete";session.payment_status="paid";
  store.rpc=async op=>{assert.equal(op,"settle");return {...o,state:"review"}};
  assert.equal((await rec.reconcile(o)).state,"review");
});

test("VIP accounts are created only for a new paid buyer and onboarding is retry-safe",async()=>{
  for(const existing of [true,false]){
    const o={id,offer:"vip",vip_live:false,vip_candidate:existing?uid:null,email,source_id:source,
      session:"cs_test_fixture",customer:"cus_1",subscription:"sub_1",state:"paid",paid_at:new Date().toISOString(),end_at:expires_at};
    const calls=[];
    let created=false,mail;
    const db={rpc:async(op,{op:action,p})=>{
      assert.equal(op,"vip_paid_account_v1");assert.equal(action,"activate");assert.equal(p.email,email);
      assert.equal(p.amount,14925);assert.equal(p.candidate,o.vip_candidate);
      calls.push("resolve");
      return {data:created||existing?{uid,created}:{missing:true}};
    },auth:{admin:{createUser:async args=>{
      assert.equal(existing,false);assert.equal(args.email,email);assert.equal(args.app_metadata.vip_order,id);
      assert.equal(args.user_metadata.skip_automatic_newsletter,true);
      assert.ok(args.password.length>45);created=true;calls.push("create");return {};
    }}}};
    const store={origin:()=>site,rpc:async(op,key)=>{
      calls.push(op);assert.equal(key.uid,uid);assert.equal(key.email,email);
      return {...o,uid,vip_activated_at:expires_at,vip_sent_at:op==="vip_sent"?expires_at:null};
    }};
    const {activateVip}=load("lib/commercial/vipAccount",{
      "server-only":{},"node:crypto":crypto,"./stripe":fixture("vip").lib,
      "@/lib/newsletterDelivery/service":{serviceClient:()=>db},"@/lib/vipCoaching/intakeServer":store,
      resend:{Resend:class {emails={send:async(msg,options)=>{
        calls.push("mail");assert.equal(options.idempotencyKey,"vip-onboarding/"+id);mail=msg;return {data:{id:"sent"}};
      }}}}
    },{...env,RESEND_API_KEY:"fixture"});
    for(const patch of [{state:"open"},{state:"review"},{vip_live:true},{paid_at:null},{end_at:new Date(0).toISOString()}])
      await assert.rejects(activateVip({...o,...patch},14925));
    await assert.rejects(activateVip(o,1));
    assert.deepEqual(calls,[]);
    const sent=await activateVip(o,14925);
    await activateVip(sent,14925);
    assert.deepEqual(calls,["resolve",...(existing?[]:["create","resolve"]),"vip_link","mail","vip_sent"]);
    assert.equal(mail.to,email);assert.ok(!mail.text.includes(o.session));
    assert.match(mail.text,existing?/existing/:/Forgot password/);
    assert.ok(mail.text.includes("Coach Mike will personally send you a link to book your first one-to-one Zoom call within 24 hours of payment. You’ll discuss your goals, training history and daily routine before he prepares your personalised plan."));
    assert.ok(!mail.text.includes("Reply to this email with your coaching goals"));
  }
});
