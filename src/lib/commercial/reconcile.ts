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
  const line=s.line_items?.data[0];
  requireMatch(s.id===o.session && s.id.startsWith(liveMode() ? "cs_live_" : "cs_test_") && s.livemode===liveMode() &&
    s.customer===o.customer && s.metadata?.commercial_order===o.id && s.metadata.source===o.source_id &&
    s.metadata.user_id===o.uid && s.metadata.offer===o.offer && s.client_reference_id===o.uid &&
    s.mode===(vip?"subscription":"payment") && s.currency==="usd" && s.amount_subtotal===19900 &&
    s.amount_total===o.cents && o.cents===(vip?19900:9950) && !s.allow_promotion_codes &&
    s.total_details?.amount_discount===(vip?0:9950) && s.total_details.amount_tax===0 &&
    !s.line_items?.has_more && s.line_items?.data.length===1 && line?.quantity===1 &&
    line.price?.id===priceId(o.offer) && line.price.product===productId(o.offer) &&
    s.expires_at===Math.floor(Date.parse(o.expires_at)/1000) &&
    (vip ? !s.discounts?.length : !s.subscription && s.discounts?.length===1 &&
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
  if (o.offer==="challenge") requireMatch(pi.metadata.commercial_order===o.id && pi.metadata.user_id===o.uid);
  if (c.disputed || (c.amount_refunded>0 && !c.refunded)) return {state:"review"};
  if (c.refunded) return {state:"refunded"};
  return {state:"paid",paid_at:iso(c.created)};
}
async function subscription(s:Stripe,o:Order,id:string):Promise<Result> {
  const sub=await checked(s,()=>s.subscriptions.retrieve(id,{expand:["latest_invoice"]}));
  const item=sub.items.data[0];
  const inv=sub.latest_invoice;
  requireMatch(sub.id===id && sub.livemode===liveMode() && sub.customer===o.customer && sub.metadata.user_id===o.uid &&
    sub.metadata.commercial_order===o.id && sub.metadata.plan==="vip" && sub.metadata.tier==="vip" &&
    sub.items.data.length===1 && !sub.items.has_more && item.quantity===1 && item.price.id===priceId("vip") &&
    item.price.product===productId("vip") && item.price.recurring?.interval==="month" &&
    item.price.recurring.interval_count===1 && item.price.unit_amount===19900 && item.price.currency==="usd");
  const base={subscription:id,cancel_at_end:sub.cancel_at_period_end || !!sub.cancel_at};
  if (["canceled","incomplete_expired"].includes(sub.status)) return {...base,state:"ended"};
  if (sub.status!=="active" || sub.pause_collection || !inv || typeof inv==="string" || inv.status!=="paid")
    return {...base,state:"failed"};
  requireMatch(inv.livemode===liveMode() && inv.customer===o.customer && inv.parent?.subscription_details?.subscription===id &&
    inv.amount_paid===19900 && inv.amount_due===19900 && inv.currency==="usd" && inv.status_transitions.paid_at);
  const payments=await checked(s,()=>s.invoicePayments.list({invoice:inv.id,status:"paid",limit:2}));
  const pi=payments.data[0]?.payment.payment_intent;
  requireMatch(!payments.has_more && payments.data.length===1 && typeof pi==="string");
  const receipt=await charge(s,o,pi);
  // A refunded invoice does not cancel a subscription. Escalate for individual review.
  if (receipt.state!=="paid") return {...base,state:"review"};
  const end=Math.min(item.current_period_end,sub.cancel_at??item.current_period_end);
  return {...base,state:"paid",paid_at:iso(inv.status_transitions.paid_at),end_at:iso(end)};
}

// A verified callback and a signed-in status request both read the current Stripe objects.
// Neither redirect parameters nor event payloads can mark a purchase paid.
export async function reconcile(o:Order,event?:string,priorRefund=false):Promise<Order> {
  if (["expired","refunded","ended"].includes(o.state)) return o;
  const s=provider(o.offer);
  // Recover a lost bind response without creating another Checkout on a new key.
  if (!o.session) {
    const page=await checked(s,()=>s.checkout.sessions.list({customer:o.customer,limit:100}));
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
  if (session.status==="expired") result={state:"expired"};
  else {
    requireMatch(session.status==="complete" && session.payment_status==="paid" &&
      session.customer_details?.email?.trim().toLowerCase()===o.email);
    if (o.offer==="vip") {
      requireMatch(typeof session.subscription==="string");
      result=await subscription(s,o,session.subscription);
      if (priorRefund && result.state==="paid") result.state="review";
    } else {
      requireMatch(typeof session.payment_intent==="string");
      result={payment:session.payment_intent,...await charge(s,o,session.payment_intent)};
    }
  }
  if (o.state==="review" && !["refunded","ended"].includes(result.state)) return o;
  if (o.state===result.state && !event && !!result.cancel_at_end===o.cancel_at_end &&
      (!result.end_at || Date.parse(result.end_at)===Date.parse(o.end_at!))) return o;
  return rpc<Order>("settle",{...result,id:o.id,customer:o.customer,session:o.session,
    revision:o.revision,event:event??("read-"+randomUUID())});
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
  await reconcile(o,e.id,priorRefund && o.offer==="vip");
}
