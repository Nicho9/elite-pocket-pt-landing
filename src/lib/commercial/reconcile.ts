import "server-only";
import type Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { rpc } from "@/lib/vipCoaching/intakeServer";
import { liveMode, checked, provider, priceId, productId, type Order } from "./stripe";

const iso=(t:number)=>new Date(t*1000).toISOString();
function requireMatch(ok:unknown): asserts ok {
  if (!ok) throw Error("Commercial payment evidence mismatch");
}
export function verifySession(o:Order,s:Stripe.Checkout.Session) {
  const vip=o.offer==="vip";
  const guest=!vip && o.uid===null;
  const invited=vip && o.vip_live!=null;
  const line=s.line_items?.data[0];
  const discounted=vip && s.allow_promotion_codes===true && s.amount_total===14925;
  requireMatch(s.id===o.session && s.id.startsWith(liveMode() ? "cs_live_" : "cs_test_") && s.livemode===liveMode() &&
    s.customer===o.customer && s.metadata?.commercial_order===o.id && s.metadata.source===o.source_id &&
    (invited ? o.vip_live===liveMode() && !!o.customer && s.metadata.guest==="vip-v1" &&
      !s.metadata.user_id && s.metadata.plan==="vip" && s.metadata.tier==="vip" && s.allow_promotion_codes===true
      : guest ? s.metadata.guest===(o.activate_on_login?"six-week-v2":"six-week-v1") && !s.metadata.user_id && s.customer===null &&
      s.customer_email?.trim().toLowerCase()===o.email : s.metadata.user_id===o.uid) &&
    s.metadata.offer===o.offer && s.client_reference_id===(invited ? o.id : o.uid ?? o.id) &&
    s.mode===(vip?"subscription":"payment") && s.currency==="usd" && s.amount_subtotal===19900 &&
    s.amount_total===(discounted?14925:o.cents) && o.cents===(vip?19900:9950) && (vip || !s.allow_promotion_codes) &&
    s.total_details?.amount_discount===(discounted?4975:vip?0:9950) && s.total_details.amount_tax===0 &&
    !s.line_items?.has_more && s.line_items?.data.length===1 && line?.quantity===1 &&
    line.price?.id===priceId(o.offer) && line.price.product===productId(o.offer) &&
    s.expires_at===Math.floor(Date.parse(o.expires_at)/1000) &&
    (discounted ? s.discounts?.length===1 && typeof s.discounts[0].promotion_code==="string"
      : vip ? !s.discounts?.length : !s.subscription && s.discounts?.length===1 &&
      s.discounts[0].promotion_code===process.env.COMMERCIAL_CHALLENGE_PROMO));
}
type Result={state:string;payment?:string;subscription?:string;paid_at?:string;end_at?:string;cancel_at_end?:boolean};

async function charge(s:Stripe,o:Order,id:string) {
  const pi=await checked(s,()=>s.paymentIntents.retrieve(id,{expand:["latest_charge"]}));
  const c=pi.latest_charge;
  requireMatch(pi.livemode===liveMode() && pi.id===id && pi.customer===o.customer && pi.status==="succeeded" &&
    pi.amount===o.cents && pi.amount_received===o.cents && pi.currency==="usd" &&
    c && typeof c!=="string" && c.customer===o.customer && c.payment_intent===id && c.livemode===liveMode() &&
    c.paid && c.captured && c.amount_captured===o.cents && c.currency==="usd" && c.status==="succeeded");
  if (o.offer==="challenge") requireMatch(pi.metadata.commercial_order===o.id &&
    (o.uid===null ? pi.metadata.guest===(o.activate_on_login?"six-week-v2":"six-week-v1") && pi.metadata.source===o.source_id &&
      pi.metadata.offer==="challenge" && !pi.metadata.user_id : pi.metadata.user_id===o.uid));
  if (c.disputed || (c.amount_refunded>0 && !c.refunded)) return {state:"review"};
  if (c.refunded) return {state:"refunded"};
  return {state:"paid",paid_at:iso(c.created)};
}
// Read only. No settlement, email or account creation on an app access check.
export async function verifyLoginPayment(o: Order) {
  requireMatch(o.activate_on_login && o.offer==="challenge" && o.uid===null && o.customer===null &&
    o.cents===9950 && o.state==="paid" && o.paid_at && o.session && o.payment &&
    !o.subscription && !o.removed_at && !o.fulfilled_at && !o.start_at && !o.end_at);
  const stripe=provider("challenge",true);
  const [session,receipt,refunds]=await Promise.all([
    checked(stripe,()=>stripe.checkout.sessions.retrieve(o.session!,{expand:["line_items"]})),
    charge(stripe,o,o.payment),
    checked(stripe,()=>stripe.refunds.list({payment_intent:o.payment!,limit:1})),
  ]);
  verifySession(o,session);
  requireMatch(session.status==="complete" && session.payment_status==="paid" && session.payment_intent===o.payment &&
    session.customer_details?.email?.trim().toLowerCase()===o.email && receipt.state==="paid" &&
    Date.parse(receipt.paid_at!)===Date.parse(o.paid_at) && !refunds.data.length && !refunds.has_more);
}

// Intake stores the list price. Derive the contracted amount only from Stripe,
// including on renewal callbacks. A later code deactivation must not undo a sale.
async function vipReceipt(s:Stripe,o:Order,session:Stripe.Checkout.Session):Promise<Order> {
  if (session.amount_total===o.cents) return o;
  const code=session.discounts?.[0]?.promotion_code;
  requireMatch(typeof code==="string" && session.amount_total===14925);
  const promo=await checked(s,()=>s.promotionCodes.retrieve(code));
  const couponId=promo.promotion.coupon;
  requireMatch(promo.id===code && promo.livemode===liveMode() &&
    promo.promotion.type==="coupon" && typeof couponId==="string");
  const coupon=await checked(s,()=>s.coupons.retrieve(couponId,{expand:["applies_to"]}));
  requireMatch(coupon.id===couponId && coupon.livemode===liveMode() &&
    coupon.duration==="forever" && coupon.percent_off===25 &&
    coupon.applies_to?.products.length===1 && coupon.applies_to.products[0]===productId("vip"));
  return {...o,cents:session.amount_total};
}

async function subscription(s:Stripe,o:Order,id:string):Promise<Result> {
  const sub=await checked(s,()=>s.subscriptions.retrieve(id,{expand:["latest_invoice"]}));
  const item=sub.items.data[0];
  const inv=sub.latest_invoice;
  requireMatch(sub.id===id && sub.livemode===liveMode() && sub.customer===o.customer && (o.vip_live!=null ? sub.metadata.guest==="vip-v1" && !sub.metadata.user_id &&
      sub.metadata.source===o.source_id && sub.metadata.offer==="vip" : sub.metadata.user_id===o.uid) &&
    sub.metadata.commercial_order===o.id && sub.metadata.plan==="vip" && sub.metadata.tier==="vip" &&
    sub.items.data.length===1 && !sub.items.has_more && item.quantity===1 && item.price.id===priceId("vip") &&
    item.price.product===productId("vip") && item.price.recurring?.interval==="month" &&
    item.price.recurring.interval_count===1 && item.price.unit_amount===19900 && item.price.currency==="usd");
  const base={subscription:id,cancel_at_end:sub.cancel_at_period_end || !!sub.cancel_at};
  if (["canceled","incomplete_expired"].includes(sub.status)) return {...base,state:"ended"};
  if (sub.status!=="active" || sub.pause_collection || !inv || typeof inv==="string" || inv.status!=="paid")
    return {...base,state:"failed"};
  requireMatch(inv.livemode===liveMode() && inv.customer===o.customer && inv.parent?.subscription_details?.subscription===id &&
    inv.amount_paid===o.cents && inv.amount_due===o.cents && inv.currency==="usd" && inv.status_transitions.paid_at);
  const payments=await checked(s,()=>s.invoicePayments.list({invoice:inv.id,status:"paid",limit:2}));
  const pi=payments.data[0]?.payment.payment_intent;
  requireMatch(!payments.has_more && payments.data.length===1 && typeof pi==="string");
  const receipt=await charge(s,o,pi);
  // A refunded invoice does not cancel a subscription. Escalate for individual review.
  if (receipt.state!=="paid") return {...base,state:"review"};
  const end=Math.min(item.current_period_end,sub.cancel_at??item.current_period_end);
  return {...base,state:"paid",paid_at:iso(inv.status_transitions.paid_at),end_at:iso(end)};
}

// Recheck Stripe on callbacks and authorised reconciliation. Guest receipts are read-only.
// Neither redirect parameters nor event payloads can mark a purchase paid.
export async function reconcile(o:Order,event?:string,priorRefund=false,failed=false,eventSession?:string):Promise<Order> {
  const guest=o.offer==="challenge" && o.uid===null;
  if (guest && o.state==="failed") return o;
  if (["expired","refunded","ended"].includes(o.state)) return o;
  const s=provider(o.offer,true);
  // Recover a lost bind response without creating another Checkout on a new key.
  if (!o.session && guest) {
    requireMatch(eventSession);
    const recovered=await checked(s,()=>s.checkout.sessions.retrieve(eventSession,{expand:["line_items"]}));
    verifySession({...o,session:recovered.id},recovered);
    o=await rpc<Order>("challenge_bind",{id:o.id,session:recovered.id});
  } else if (!o.session) {
    const page=await checked(s,()=>s.checkout.sessions.list({customer:o.customer!,limit:100}));
    const matches=page.data.filter(x=>x.metadata?.commercial_order===o.id);
    requireMatch(!page.has_more && matches.length===1);
    const recovered=await checked(s,()=>s.checkout.sessions.retrieve(matches[0].id,{expand:["line_items"]}));
    verifySession({...o,session:recovered.id},recovered);
    o=await rpc<Order>("bind",{id:o.id,customer:o.customer,session:recovered.id});
  }
  const session=await checked(s,()=>s.checkout.sessions.retrieve(o.session!,{expand:["line_items"]}));
  verifySession(o,session);
  if (session.status==="open") return o;
  let result:Result;
  if (session.status==="expired") {
    requireMatch(!guest || session.payment_status==="unpaid");
    result={state:"expired"};
  } else if (guest && session.status==="complete" && session.payment_status==="unpaid") {
    if (!failed) return o; // Asynchronous payment still processing.
    const id=session.payment_intent;
    requireMatch(typeof id==="string");
    const pi=await checked(s,()=>s.paymentIntents.retrieve(id));
    requireMatch(pi.id===id && pi.livemode===liveMode() && pi.customer===null &&
      pi.metadata.commercial_order===o.id && pi.metadata.source===o.source_id &&
      pi.amount===9950 && pi.currency==="usd" && pi.amount_received===0 &&
      ["requires_payment_method","canceled"].includes(pi.status));
    result={state:"failed",payment:id};
  }
  else {
    requireMatch(session.status==="complete" && session.payment_status==="paid" &&
      session.customer_details?.email?.trim().toLowerCase()===o.email);
    if (o.offer==="vip") {
      requireMatch(typeof session.subscription==="string");
      result=await subscription(s,await vipReceipt(s,o,session),session.subscription);
      if (priorRefund && result.state==="paid") result.state="review";
    } else {
      requireMatch(typeof session.payment_intent==="string");
      result={payment:session.payment_intent,...await charge(s,o,session.payment_intent)};
    }
  }
  if (o.state==="review" && !["refunded","ended"].includes(result.state)) return o;
  if (!(o.vip_live!=null && !o.vip_sent_at) && o.state===result.state && !event && !!result.cancel_at_end===o.cancel_at_end &&
      (!result.end_at || Date.parse(result.end_at)===Date.parse(o.end_at!))) return o;
  const settlement={...result,id:o.id,customer:o.customer,session:o.session,
    revision:o.revision,event:event??("read-"+randomUUID())};
  if (!guest || result.state!=="expired") {
    const saved=await rpc<Order>(guest?"challenge_settle":"settle",settlement);
    if (o.offer==="vip" && o.vip_live!=null && result.state==="paid" && saved.state==="paid" && !saved.vip_sent_at) {
      requireMatch(saved.id===o.id && saved.source_id===o.source_id && saved.email===o.email &&
        saved.session===session.id && saved.subscription===session.subscription && saved.customer===session.customer &&
        saved.vip_live===liveMode() && saved.vip_candidate===o.vip_candidate && session.amount_total!=null);
      const {activateVip}=await import("./vipAccount");
      return activateVip(saved,session.amount_total);
    }
    return saved;
  }
  try {
    return await rpc<Order>("challenge_settle",settlement);
  } catch (error) {
    // Stripe sends the expiry event while the browser is cancelling. Either
    // can commit first. Acknowledge only the identical, persisted expiration.
    const saved=await rpc<Order>("order",{id:o.id});
    if (saved.id===o.id && saved.offer==="challenge" && saved.uid===null && saved.session===o.session &&
        saved.revision>o.revision && saved.state==="expired" && !saved.payment && !saved.paid_at) return saved;
    throw error;
  }
}

export async function consume(s:Stripe,e:Stripe.Event) {
  requireMatch(e.livemode===liveMode() && !e.account && e.id.startsWith("evt_"));
  let id:string|undefined, priorRefund=false;
  switch (e.type) {
    case "checkout.session.completed":
    case "checkout.session.expired":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      id=e.data.object.metadata?.commercial_order;
      break;
    case "invoice.paid":
    case "invoice.payment_failed":
      id=e.data.object.parent?.subscription_details?.metadata?.commercial_order;
      break;
    case "charge.refunded":
    case "charge.dispute.created": {
      const pi=e.data.object.payment_intent;
      if (typeof pi!=="string") return;
      const payment=await checked(s,()=>s.paymentIntents.retrieve(pi));
      if (payment.metadata.elite_band_order) {
        const { band }=await import("./band");
        if (e.type==="charge.dispute.created" || e.data.object.refunded)
          await band("flag",{id:payment.metadata.elite_band_order,payment:pi,
            state:e.type==="charge.refunded"?"refunded":"disputed"});
        return;
      }
      id=payment.metadata.commercial_order;
      if (!id) {
        const links=await checked(s,()=>s.invoicePayments.list({payment:{type:"payment_intent",payment_intent:pi},limit:1}));
        const invoice=links.data[0]?.invoice;
        if (typeof invoice!=="string") return;
        const inv=await checked(s,()=>s.invoices.retrieve(invoice));
        id=inv.parent?.subscription_details?.metadata?.commercial_order;
        priorRefund=true;
      }
      break;
    }
    default:return;
  }
  if (!id) return;
  const o=await rpc<Order>("order",{id});
  const eventSession=e.type.startsWith("checkout.session.") ? (e.data.object as Stripe.Checkout.Session).id : undefined;
  if ((o.uid===null || o.vip_live!=null) && eventSession && o.session) requireMatch(eventSession===o.session);
  const settled=await reconcile(o,e.id,priorRefund && o.offer==="vip",e.type==="checkout.session.async_payment_failed",eventSession);
  if (settled.offer==="challenge" && settled.uid===null && settled.state==="paid" && liveMode()) {
    const { notifyGuestPurchase }=await import("./guestNotification");
    await notifyGuestPurchase(settled);
  }
}
