import "server-only";
import type Stripe from "stripe";
import { serviceClient } from "@/lib/newsletterDelivery/service";
import { HttpError } from "@/lib/vipCoaching/server";
import { origin, rpc, sign } from "@/lib/vipCoaching/intakeServer";
import { challengeOrigin, liveMode, checked, checkoutParams, conflict, provider, validateCatalog, verifyInvitation,
  type Order } from "./stripe";
import { accountCheck } from "./vipAccount";
import { verifySession, reconcile } from "./reconcile";

export async function identity(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new HttpError(401,"Sign in to the verified account used for your application or registration.");
  const db = serviceClient();
  const result = await db.auth.getUser(token);
  const user = result.data.user;
  if (result.error || !user || !user.email || user.is_anonymous)
    throw new HttpError(403,"We couldn’t verify your session. Sign in again with your application email, then return to this tab.");
  if (user.new_email)
    throw new HttpError(403,"Your email change is pending. Finish verifying it, then sign in with the email you used to apply.");
  if (!user.email_confirmed_at)
    throw new HttpError(403,"Please confirm your email using the verification link in your inbox, then sign in again.");
  return {db,uid:user.id,email:user.email.trim().toLowerCase()};
}

// The browser supplies only a signed invitation. Never derive the purchaser
// from a browser session, an editable address or an admin previewing the link.
async function vipCustomer(s:Stripe,email:string,source:string,uid:string|null,linked:string|null) {
  const matches=await checked(s,()=>s.customers.list({email,limit:10}));
  if (matches.has_more || matches.data.length>1) conflict();
  const match=matches.data[0];
  if (linked && match?.id!==linked) conflict();
  if (match && !linked && match.metadata.vip_application!==source &&
      (!uid || match.metadata.user_id!==uid)) conflict();
  const c=match ?? await checked(s,()=>s.customers.create({
    email,metadata:{vip_application:source},
  },{idempotencyKey:"vip-customer-"+source}));
  if (c.livemode!==liveMode() || c.email?.trim().toLowerCase()!==email || c.balance!==0 ||
      (c.metadata.user_id && c.metadata.user_id!==uid) || c.deleted ||
      c.default_source || c.invoice_settings?.default_payment_method) conflict();
  // A private link must never offer previously saved billing instruments.
  if (match) {
    const methods=await checked(s,()=>s.customers.listPaymentMethods(c.id,{limit:1}));
    if (methods.data.length || methods.has_more) conflict();
  }
  const [subs,open]=await Promise.all([
    checked(s,()=>s.subscriptions.list({customer:c.id,status:"all",limit:100})),
    checked(s,()=>s.checkout.sessions.list({customer:c.id,status:"open",limit:100})),
  ]);
  if (subs.has_more || subs.data.some(x=>!["canceled","incomplete_expired"].includes(x.status)) ||
      open.has_more || open.data.some(x=>x.mode==="subscription" &&
        (x.metadata?.source!==source || x.metadata.guest!=="vip-v1"))) conflict();
  return c.id;
}
export async function checkout(_request:Request,offer:"vip",proofValue:string) {
  const stripe=provider(offer);
  const proof=verifyInvitation(proofValue);
  const reservation=await rpc<{source:string;email:string}>("vip_reservation",proof);
  if (reservation.source!==proof.source || !reservation.email) conflict();
  const {email}=reservation;
  const account=await accountCheck(email);
  await validateCatalog(stripe,offer);
  const customer=await vipCustomer(stripe,email,proof.source,account.uid,account.customer);
  const order=await rpc<Order>("vip_prepare",{...proof,email,customer,candidate:account.uid});
  if (order.vip_live!==liveMode() || order.offer!=="vip" || order.source_id!==proof.source ||
     order.email!==email || order.uid!==null || order.vip_candidate!==account.uid ||
     order.customer!==customer || order.cents!==19900 || !["creating","open"].includes(order.state) ||
     !(Date.parse(order.expires_at)<=Date.parse(proof.deadline))) conflict();
  const url = await openSession(stripe,order);
  if (liveMode() && process.env.WEBSITE_BEHAVIOUR_ENABLED === "true") {
    try {
      const { observeReceipt } = await import("@/lib/marketing/behaviourServer");
      observeReceipt(_request, "invitation", order.id, order.vip_candidate ?? null);
    } catch { /* Optional observation only. */ }
  }
  return url;
}

type Registration = {name:string; email:string; consent:true; code:string; attempt:string};
export const guestHash = (attempt:string) => sign("six-week-attempt:"+attempt);

export async function guestCheckout(request:Request,{attempt,...details}:Registration) {
  const stripe=provider("challenge");
  const bucket=sign("six-week-ip:"+(request.headers.get("x-vercel-forwarded-for") ||
    request.headers.get("x-real-ip") || "local"));
  const order=await rpc<Order>("challenge_prepare",{...details,terms:"six-week-v2",bucket,guest:guestHash(attempt)});
  if (order.uid!==null || order.customer!==null || order.offer!=="challenge" ||
      order.email!==details.email || order.name!==details.name || order.cents!==9950 ||
      !order.activate_on_login || order.start_at!==null || order.end_at!==null) conflict();
  await validateCatalog(stripe,"challenge");
  const checkout = await openSession(stripe,order);
  if (liveMode()) {
    try {
      const { recordMeasurement } = await import("@/lib/marketing/metaConversions");
      await recordMeasurement(request, "checkout", order.id);
    } catch { console.error("measurement_challenge_unavailable"); }
    if (process.env.WEBSITE_BEHAVIOUR_ENABLED === "true") {
      try {
        const { observeReceipt } = await import("@/lib/marketing/behaviourServer");
        observeReceipt(request, "challenge", order.id);
      } catch { /* Optional observation only. */ }
    }
  }
  return checkout;
}

async function openSession(stripe:Stripe,o:Order) {
  if (!o.session) {
    if (Date.parse(o.expires_at)-Date.now()<1801000) conflict();
    const params=checkoutParams(o,o.offer==="challenge" && o.uid===null ? challengeOrigin() : origin());
    const session=await checked(stripe,()=>stripe.checkout.sessions.create(params,{idempotencyKey:"commercial-session-"+o.id}));
    o=await rpc<Order>(o.offer==="challenge" && o.uid===null?"challenge_bind":"bind",{id:o.id,customer:o.customer,session:session.id});
  }
  const session=await checked(stripe,()=>stripe.checkout.sessions.retrieve(o.session!,{expand:["line_items"]}));
  verifySession(o,session);
  if (session.status!=="open" || session.payment_status!=="unpaid" || session.expires_at*1000<=Date.now()) {
    await reconcile(o);
    throw new HttpError(409,"This checkout is closed. Check payment status before trying again.");
  }
  if (!session.url || new URL(session.url).origin!=="https://checkout.stripe.com") throw Error("Invalid redirect");
  return {url:session.url};
}
