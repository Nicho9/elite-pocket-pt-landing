import { createHmac } from "node:crypto";
import Stripe from "stripe";
import { json, workerAuthorized } from "@/lib/newsletterDelivery/service";
import { rpc } from "@/lib/vipCoaching/intakeServer";
import { liveMode, type Order } from "@/lib/commercial/stripe";
import { delivery, dispatch, measurementEnabled, testDelivery, type Claim } from "@/lib/marketing/metaConversions";

export const runtime = "nodejs";
export const maxDuration = 60;

type Check = { ref: string; member_id: string | null; price: string | null };

// Observe existing settlement. No webhook, order mutation, entitlement call or checkout redirect.
async function checkPayment({ ref, member_id, price }: Check) {
  const resolve = (outcome: string, data = {}) => delivery("resolve", { ref, outcome, ...data });
  if (member_id) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key || !price || ![process.env.STRIPE_FULL_APP_PRICE_ID, process.env.STRIPE_FULL_APP_ANNUAL_PRICE_ID].includes(price))
      throw Error("unconfigured");
    const s = await new Stripe(key, { maxNetworkRetries: 0, timeout: 5000 })
      .checkout.sessions.retrieve(ref, { expand: ["line_items"] });
    if (s.id !== ref || !s.livemode || s.mode !== "subscription" || s.metadata?.plan !== "full_app" ||
        s.metadata.user_id !== member_id || s.client_reference_id !== member_id ||
        s.line_items?.has_more || s.line_items?.data.length !== 1 ||
        s.line_items.data[0].price?.id !== price || s.line_items.data[0].quantity !== 1) throw Error("mismatch");
    if (s.status === "expired") return resolve("closed");
    if (s.status === "complete" && typeof s.subscription === "string") {
      // Binding only. Even a completed Checkout may be a trial. The DB checks actual paid history.
      return resolve("subscription", { subscription: s.subscription });
    }
    return;
  }

  if (!liveMode()) throw Error("not_live");
  const order = await rpc<Order>("order", { id: ref });
  if (order.id !== ref || order.offer !== "challenge" || order.uid !== null) throw Error("mismatch");
  if (["expired","refunded","failed","ended"].includes(order.state)) return resolve("closed");
  if (order.state !== "paid") return;
  // challenge_settle is committed only after reconcile verifies the USD session, capture,
  // currency, actual order cents, charge and discount. Never trust a browser-supplied total.
  if (!order.paid_at || !order.payment?.startsWith("pi_") || !order.session?.startsWith("cs_live_") ||
      !Number.isSafeInteger(order.cents) || order.cents <= 0 || order.removed_at) throw Error("mismatch");
  return resolve("paid", { cents: order.cents, currency: "usd", paid: order.paid_at });
}

export async function POST(request: Request) {
  const secret = process.env.NEWSLETTER_WORKER_SECRET;
  if (!secret || secret.length < 43 || !workerAuthorized(request,
    createHmac("sha256", secret).update("eppt/meta-delivery/v1").digest("hex"))) {
    return json({ error: "unauthorized" }, 401);
  }
  if (!measurementEnabled()) return json({ disabled: true }, 503);

  try {
    const until = Date.now() + 34000;
    const batch = await delivery<{ checks: Check[]; review: number; probe?: string }>("collect");
    if (batch.probe) return json({ synthetic: await testDelivery(batch.probe) });
    const checks = await Promise.allSettled(batch.checks.map(checkPayment));
    const failed = checks.filter(r => r.status === "rejected").length;
    let accepted = 0, review = batch.review;
    for (let i = 0; i < 10 && Date.now() < until; i++) {
      const item = await delivery<Claim | null>("claim");
      if (!item) break;
      const outcome = await dispatch(item);
      await delivery("finish", { id: item.id, outcome });
      if (outcome === "accepted") accepted++;
      if (outcome === "review") review++;
    }
    if (review || failed) console.error("measurement_reconciliation_required", { review, failed });
    return json({ accepted, review, failed });
  } catch {
    console.error("measurement_worker_unavailable");
    return json({ error: "unavailable" }, 503);
  }
}
