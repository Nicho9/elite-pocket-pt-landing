import "server-only";
import Stripe from "stripe";
import { origin, rpc, sign } from "@/lib/vipCoaching/intakeServer";
import { HttpError } from "@/lib/vipCoaching/server";
import { timingSafeEqual } from "node:crypto";

export type Offer = "vip" | "challenge";
export type Order = {
  id: string; offer: Offer; source_id: string; uid: string | null; email: string; name: string;
  customer: string | null; session: string | null; subscription: string | null; payment: string | null;
  expires_at: string; revision: number; state: string; cents: number; start_at: string | null;
  end_at: string | null; paid_at: string | null; fulfilled_at: string | null; removed_at: string | null;
  cancel_at_end: boolean; activate_on_login?: boolean;
  vip_live?: boolean | null; vip_candidate?: string | null;
  vip_activated_at?: string | null; vip_sent_at?: string | null;
};

const account = "acct_1Up0vaLnxHPzqcwq";
const env = process.env;

export function liveMode() {
  return env.COMMERCIAL_MODE === "production";
}

// Keep the browser's tab secret on the canonical public domain through Stripe.
// Never construct the return URL from a Host header or a submitted redirect.
export const challengeOrigin = () => liveMode() ? "https://www.elitepocketpt.com" : origin();

// Pausing new sales must not block webhooks for sessions already in flight.
export function enabled(offer: Offer) {
  return configured(offer) && (offer === "vip" || env.COMMERCIAL_CHALLENGE_ENABLED === "true");
}

export function configured(offer: Offer) {
  if (liveMode()) {
    return env.VERCEL_ENV === "production" &&
      env.WEBSITE_INTAKE_REF === "xihextvkmyznsunuyquy" &&
      !!env.WEBSITE_INTAKE_SECRET &&
      !!env.WEBSITE_INTAKE_HASH_SECRET &&
      /^[sr]k_live_/.test(env.COMMERCIAL_STRIPE_KEY || "") &&
      /^whsec_/.test(env.COMMERCIAL_WEBHOOK_SECRET || "") &&
      (offer === "vip" ?
        env.COMMERCIAL_VIP_ENABLED === "true" && !!env.COMMERCIAL_VIP_PRICE && !!env.COMMERCIAL_VIP_PRODUCT :
        !!(env.COMMERCIAL_CHALLENGE_PRICE && env.COMMERCIAL_CHALLENGE_PRODUCT &&
           env.COMMERCIAL_CHALLENGE_PROMO && env.COMMERCIAL_CHALLENGE_COUPON && env.RESEND_API_KEY) &&
        env.WEBSITE_INTAKE_HASH_SECRET.length >= 32);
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
export function provider(offer: Offer, existing = false) {
  if (!(existing ? configured(offer) : enabled(offer))) throw new HttpError(503,"Payments are closed.");
  return new Stripe(env.COMMERCIAL_STRIPE_KEY!, { maxNetworkRetries: 1, timeout: 7500 });
}
// A provider instance is scoped to one request. Validate it before the first
// API operation, including parallel catalogue reads, without extra round trips.
const accounts=new WeakMap<Stripe,Promise<string>>();
export async function checked<T>(s: Stripe, task: () => Promise<T>) {
  let accountId=accounts.get(s);
  if (!accountId) {
    accountId=s.accounts.retrieve(null).then(a=>a.id);
    accounts.set(s,accountId);
  }
  if (await accountId !== (liveMode() ? "acct_1L4aAoLuPG1NFWds" : account)) throw Error("Wrong Stripe account");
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
    if (actual.length===expected.length && timingSafeEqual(actual,expected) && Number.isFinite(Date.parse(deadline))) {
      if (Date.parse(deadline)<=Date.now())
        throw new HttpError(403,"This VIP invitation has expired. Ask Coach Mike for a new invitation.");
      return { source, deadline };
    }
  }
  throw new HttpError(403,"This VIP link is incomplete or invalid. Open the full link from Coach Mike or ask him to resend it.");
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
  const [promo,coupon]=await Promise.all([
    checked(s,()=>s.promotionCodes.retrieve(env.COMMERCIAL_CHALLENGE_PROMO!)),
    checked(s,()=>s.coupons.retrieve(env.COMMERCIAL_CHALLENGE_COUPON!,{expand:["applies_to"]})),
  ]);
  if (p.type!=="one_time" || p.recurring || promo.livemode!==liveMode() || coupon.livemode!==liveMode() ||
      promo.id!==env.COMMERCIAL_CHALLENGE_PROMO || coupon.id!==env.COMMERCIAL_CHALLENGE_COUPON ||
      !promo.active || promo.code!=="INTENT50" || promo.promotion.type!=="coupon" ||
      promo.promotion.coupon!==coupon.id || promo.customer || promo.max_redemptions!=null ||
      promo.restrictions.first_time_transaction || promo.restrictions.minimum_amount!=null ||
      promo.expires_at!=null || coupon.redeem_by!=null || !coupon.valid || coupon.percent_off!==50 ||
      coupon.duration!=="once" || coupon.max_redemptions!=null || coupon.applies_to?.products.length!==1 ||
      coupon.applies_to.products[0]!==p.product.id) throw Error("Invalid INTENT50 terms");
}
export function vipReturn(id:string) {
  return id+"."+sign("vip-status:"+id);
}
export function checkoutParams(o: Order, site: string): Stripe.Checkout.SessionCreateParams {
  const vip = o.offer==="vip";
  const guest = !vip && o.uid===null;
  const metadata: Stripe.MetadataParam = { commercial_order:o.id, source:o.source_id, offer:o.offer };
  const invited = vip && o.vip_live!=null;
  if (invited) metadata.guest="vip-v1";
  else if (o.uid) metadata.user_id=o.uid;
  if (guest) metadata.guest=o.activate_on_login?"six-week-v2":"six-week-v1";
  if (vip) Object.assign(metadata,{plan:"vip",tier:"vip"});
  const redirect = invited ? site+"/commercial/confirmation#"+vipReturn(o.id)
    : guest ? site+"/6-week-transformation/confirmation" : site+"/commercial/confirmation?order="+o.id;
  const start = guest && !o.activate_on_login ? new Date(o.start_at!).toLocaleDateString("en-GB",{
    timeZone:"Asia/Dubai", dateStyle:"long",
  }) : null;
  const terms = vip
    ? "USD 199 monthly before discounts. The final monthly amount shown here recurs until cancelled. Your VIP app subscription activates automatically after successful payment. Coach Mike then personalises your coaching."
    : o.activate_on_login
    ? "INTENT50 • USD 99.50 once. Use your setup email and sign in to the app within 7 days of payment. Sign-in day is day 1 of 42 consecutive days, ending at midnight Dubai time after day 42. No renewal."
    : "INTENT50 • USD 99.50 once. Coach Mike arranges 42 days of access from your selected start date"+
      (start ? " ("+start+")" : "")+", Dubai time. No renewal.";
  return {
    mode:vip?"subscription":"payment", client_reference_id:invited ? o.id : o.uid ?? o.id, metadata,
    ...(guest ? {
      customer_email:o.email, customer_creation:"if_required" as const,
      // Stable per order so a retry sends identical Stripe parameters.
      integration_identifier:"eppt_transformation_"+o.id.slice(0,8).replace(/\d/g,d=>"ghijklmnop"[Number(d)]),
    } : {customer:o.customer!, payment_method_types:["card" as const]}),
    ...(vip?{subscription_data:{metadata},allow_promotion_codes:true}:
      {payment_intent_data:{metadata},discounts:[{promotion_code:env.COMMERCIAL_CHALLENGE_PROMO!}]}),
    line_items:[{price:priceId(o.offer),quantity:1}],currency:"usd",
    wallet_options:{link:{display:"never"}},
    adaptive_pricing:{enabled:false}, expires_at:Math.floor(Date.parse(o.expires_at)/1000),
    success_url:guest ? redirect+"#"+o.id : redirect,
    cancel_url:invited ? site+"/commercial/confirmation?cancelled=1#"+vipReturn(o.id) : guest ? redirect+"?cancelled=1#"+o.id : redirect,custom_text:{submit:{message:terms}},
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
