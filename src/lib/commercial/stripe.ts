import "server-only";
import Stripe from "stripe";
import { origin, rpc, sign } from "@/lib/vipCoaching/intakeServer";
import { HttpError } from "@/lib/vipCoaching/server";
import { timingSafeEqual } from "node:crypto";

export type Offer = "vip" | "challenge";
export type Order = {
  id: string; offer: Offer; source_id: string; uid: string; email: string; name: string;
  customer: string; session: string | null; subscription: string | null; payment: string | null;
  expires_at: string; revision: number; state: string; cents: number; start_at: string | null;
  end_at: string | null; paid_at: string | null; fulfilled_at: string | null; removed_at: string | null;
  cancel_at_end: boolean;
};
export const cutoff = Date.parse("2027-01-01T00:00:00+04:00") / 1000;
const account = "acct_1Up0vaLnxHPzqcwq";
const env = process.env;

// Production VIP payments are independently enabled. Transformation payments remain closed.
export function liveMode() {
  return env.COMMERCIAL_MODE === "production";
}

export function enabled(offer: Offer) {
  if (liveMode()) {
    return offer === "vip" &&
      env.COMMERCIAL_VIP_ENABLED === "true" &&
      env.VERCEL_ENV === "production" &&
      env.WEBSITE_INTAKE_REF === "xihextvkmyznsunuyquy" &&
      !!env.WEBSITE_INTAKE_SECRET &&
      !!env.WEBSITE_INTAKE_HASH_SECRET &&
      /^[sr]k_live_/.test(env.COMMERCIAL_STRIPE_KEY || "") &&
      /^whsec_/.test(env.COMMERCIAL_WEBHOOK_SECRET || "") &&
      !!env.COMMERCIAL_VIP_PRICE &&
      !!env.COMMERCIAL_VIP_PRODUCT;
  }

  const prefix = offer === "vip" ? "COMMERCIAL_VIP_" : "COMMERCIAL_CHALLENGE_";
  return env.COMMERCIAL_MODE === "sandbox" && env.VERCEL_ENV !== "production" &&
    ![env.SB_URL,env.NEXT_PUBLIC_SUPABASE_URL].some(url=>url?.includes("bbxhhjyvzwkddazcioqr")) &&
    env.WEBSITE_INTAKE_REF === "xihextvkmyznsunuyquy" && !!env.WEBSITE_INTAKE_SECRET &&
    !!env.WEBSITE_INTAKE_HASH_SECRET && /^[sr]k_test_/.test(env.COMMERCIAL_STRIPE_KEY || "") &&
    /^whsec_/.test(env.COMMERCIAL_WEBHOOK_SECRET || "") &&
    !!env[prefix+"PRICE"] && !!env[prefix+"PRODUCT"] &&
    (offer === "vip" || !!(env.COMMERCIAL_CHALLENGE_PROMO && env.COMMERCIAL_CHALLENGE_COUPON));
}
export function provider(offer: Offer) {
  if (!enabled(offer)) throw new HttpError(503,"Payments are closed.");
  return new Stripe(env.COMMERCIAL_STRIPE_KEY!, { maxNetworkRetries: 1, timeout: 7500 });
}
export async function checked<T>(s: Stripe, task: () => Promise<T>) {
  if ((await s.accounts.retrieve(null)).id !== (liveMode() ? "acct_1L4aAoLuPG1NFWds" : account)) throw Error("Wrong Stripe account");
  return task();
}
export function invitation(id: string, deadline: string) {
  const text = id+"."+Buffer.from(deadline).toString("base64url");
  return text+"."+sign("vip-invite:"+text);
}
export function verifyInvitation(value: string) {
  const [source, encoded] = value.split(".");
  if (/^[a-f0-9-]{36}$/.test(source) && encoded && value.length < 200) {
    const deadline = Buffer.from(encoded,"base64url").toString();
    const expected = Buffer.from(invitation(source, deadline));
    const actual = Buffer.from(value);
    if (Date.parse(deadline)>Date.now() && actual.length===expected.length && timingSafeEqual(actual,expected))
      return { source, deadline };
  }
  throw new HttpError(403,"This invitation is invalid or expired.");
}
export const priceId = (offer: Offer) => offer==="vip" ? env.COMMERCIAL_VIP_PRICE! : env.COMMERCIAL_CHALLENGE_PRICE!;
export const productId = (offer: Offer) => offer==="vip" ? env.COMMERCIAL_VIP_PRODUCT! : env.COMMERCIAL_CHALLENGE_PRODUCT!;

export async function validateCatalog(s: Stripe, offer: Offer) {
  const p = await checked(s,()=>s.prices.retrieve(priceId(offer),{expand:["product"]}));
  if (p.livemode !== liveMode() || !p.active || p.id!==priceId(offer) || typeof p.product==="string" || p.product.deleted ||
      !p.product.active || p.product.livemode !== liveMode() || p.product.id!==productId(offer) || p.currency!=="usd" ||
      p.unit_amount!==19900 || p.billing_scheme!=="per_unit" || p.transform_quantity || p.custom_unit_amount)
    throw Error("Invalid price");
  if (offer==="vip") {
    if (p.type!=="recurring" || p.recurring?.interval!=="month" || p.recurring.interval_count!==1 ||
        p.recurring.usage_type!=="licensed" || p.recurring.trial_period_days) throw Error("Invalid VIP terms");
    return;
  }
  const promo = await checked(s,()=>s.promotionCodes.retrieve(env.COMMERCIAL_CHALLENGE_PROMO!));
  const coupon = await checked(s,()=>s.coupons.retrieve(env.COMMERCIAL_CHALLENGE_COUPON!,{expand:["applies_to"]}));
  if (p.type!=="one_time" || p.recurring || promo.livemode || coupon.livemode ||
      !promo.active || promo.code!=="INTENT50" || promo.promotion.type!=="coupon" ||
      promo.promotion.coupon!==coupon.id || promo.customer || promo.max_redemptions!=null ||
      promo.restrictions.first_time_transaction || promo.restrictions.minimum_amount!=null ||
      promo.expires_at!==cutoff || coupon.redeem_by!==cutoff || !coupon.valid || coupon.percent_off!==50 ||
      coupon.duration!=="once" || coupon.max_redemptions!=null || coupon.applies_to?.products.length!==1 ||
      coupon.applies_to.products[0]!==p.product.id) throw Error("Invalid INTENT50 terms");
}
export function checkoutParams(o: Order, site: string): Stripe.Checkout.SessionCreateParams {
  const vip = o.offer==="vip";
  const metadata: Stripe.MetadataParam = { commercial_order:o.id, source:o.source_id, user_id:o.uid, offer:o.offer };
  if (vip) Object.assign(metadata,{plan:"vip",tier:"vip"});
  const redirect = site+"/commercial/confirmation?order="+o.id;
  const terms = vip
    ? "USD 199 monthly until cancelled. Your VIP app subscription activates automatically after successful payment. Coach Mike then personalises your coaching."
    : "INTENT50 • USD 99.50 once. Coach Mike manages onboarding on 31 December 2026 and activates access manually. Training starts 1 January 2027 and finishes 11 February 2027. Dubai time. No renewal.";
  return {
    mode:vip?"subscription":"payment", customer:o.customer, client_reference_id:o.uid, metadata,
    ...(vip?{subscription_data:{metadata},allow_promotion_codes:false}:
      {payment_intent_data:{metadata},discounts:[{promotion_code:env.COMMERCIAL_CHALLENGE_PROMO!}]}),
    line_items:[{price:priceId(o.offer),quantity:1}],currency:"usd",payment_method_types:["card"],
    wallet_options:{link:{display:"never"}},
    adaptive_pricing:{enabled:false}, expires_at:Math.floor(Date.parse(o.expires_at)/1000),
    success_url:redirect,cancel_url:redirect,custom_text:{submit:{message:terms}},
  };
}

export function conflict(): never {
  throw new HttpError(409,"An existing membership, checkout or account needs individual review with Coach Mike.");
}
export async function memberProtection(email:string,uid:string,price:string,key:string) {
  const s=provider("vip");
  if (key!==env.COMMERCIAL_STRIPE_KEY || price===priceId("vip")) conflict();
  await checked(s,async()=>true);
  return rpc<{attempt:string;expires_at:string}>("member_hold",{email,uid,price});
}
export function inviteUrl(id:string, deadline:string) {
  return origin()+"/vip-coaching/invite#"+invitation(id,deadline);
}
