import "server-only";
import Stripe from "stripe";
import { rpc } from "../vipCoaching/intakeServer";
import { liveMode, type Order } from "../commercial/stripe";
import { createMarketingClient } from "./server";
import type { Fact } from "./behaviourReport";
import type { Journey } from "./behaviour";

// Source readers are intentionally read-only. Never settle, activate, send or retry a payment.
export function paidOrder(fact: Fact, order: Order) {
  if (order.id !== fact.ref || order.offer !== (fact.kind === "invitation" ? "vip" : "challenge")
      || !order.session?.startsWith("cs_live_") || (order.offer === "vip" && order.vip_live !== true)) throw Error("Order mismatch");
  if (order.state !== "paid" || order.removed_at) return null;
  if (!order.paid_at || !Number.isFinite(Date.parse(order.paid_at)) || (order.offer === "vip" ? !order.subscription?.startsWith("sub_") : !order.payment?.startsWith("pi_"))
      || !Number.isSafeInteger(order.cents) || order.cents <= 0) throw Error("Unverified payment");
  return order.paid_at;
}
async function verifyReceipt(fact: Fact) {
  if (!fact.ref) return fact.at;
  if (fact.kind === "membership") {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key || !fact.ref.startsWith("cs_live_")) throw Error("No live website store");
    const session = await new Stripe(key,{maxNetworkRetries:0,timeout:4000})
      .checkout.sessions.retrieve(fact.ref,{expand:["line_items"]});
    const price = session.line_items?.data[0]?.price?.id;
    if (session.id !== fact.ref || !session.livemode || !price || session.mode !== "subscription"
        || session.metadata?.plan !== "full_app" || !session.client_reference_id
        || session.client_reference_id !== session.metadata.user_id || session.line_items?.has_more
        || session.line_items?.data.length !== 1 || session.line_items.data[0].quantity !== 1
        || ![process.env.STRIPE_FULL_APP_PRICE_ID,process.env.STRIPE_FULL_APP_ANNUAL_PRICE_ID].includes(price))
      throw Error("Unverified session");
    if (session.status !== "complete" || typeof session.subscription !== "string") return null;
    const { data,error } = await createMarketingClient().rpc("marketing_website_paid_v1",{
      sub:session.subscription,member:session.client_reference_id,price,
    }).abortSignal(AbortSignal.timeout(3000));
    if (error) throw error;
    return data as string | null;
  }
  if (!liveMode() || !["challenge","invitation"].includes(fact.kind)) throw Error("Unavailable");
  return paidOrder(fact,await rpc<Order>("order",{id:fact.ref}));
}

export async function verifiedFacts(facts: Fact[], hi: number, reader = verifyReceipt) {
  const available: Fact[] = [];
  const unavailable = new Set<Journey>();
  const checks = facts.filter(f => f.ref);
  // Bound fan-out. A service failure or excess volume cannot turn into zero sales.
  for (const fact of facts) {
    if (["analysis","webinar","vip","diary"].includes(fact.kind) && !fact.ref) available.push(fact);
    else if (!fact.ref || checks.length > 16) unavailable.add(fact.kind as Journey);
  }
  if (checks.length <= 16) await Promise.all(checks.map(async fact => {
    try {
      const paid = await reader(fact);
      if (paid && Date.parse(paid) >= Math.floor(Date.parse(fact.at)/1000)*1000 && Date.parse(paid)<hi) {
        available.push({visitor:fact.visitor,kind:fact.kind,at:paid});
      }
    } catch { unavailable.add(fact.kind as Journey); }
  }));
  return { facts:available, unavailable:[...unavailable] };
}
