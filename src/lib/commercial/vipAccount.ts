import "server-only";
import { randomBytes } from "node:crypto";
import { Resend } from "resend";
import { serviceClient } from "@/lib/newsletterDelivery/service";
import { origin, rpc } from "@/lib/vipCoaching/intakeServer";
import { conflict, liveMode, priceId, type Order } from "./stripe";

type Resolution={conflict?:boolean;missing?:boolean;uid?:string;customer?:string|null;created?:boolean};
async function resolve(op:"check"|"activate",p:Record<string,unknown>):Promise<Resolution> {
  const db=serviceClient();
  const {data,error}=await db.rpc("vip_paid_account_v1",{op,p});
  if (error || !data) throw Error("VIP account service unavailable");
  if (data.conflict) conflict();
  return data;
}

export async function accountCheck(email:string) {
  if (liveMode() && !process.env.RESEND_API_KEY) throw Error("Onboarding unavailable");
  const result=await resolve("check",{email});
  if (!result.missing && !result.uid) conflict();
  return {uid:result.uid??null,customer:result.customer??null};
}

// Called only from Stripe reconciliation with a verified invoice and a
// committed paid reservation. Nothing in the return URL can select an owner.
export async function activateVip(order:Order,amount:number):Promise<Order> {
  if (order.vip_live!==liveMode() || order.offer!=="vip" || order.state!=="paid" ||
      !order.paid_at || !order.session || !order.subscription || !order.customer ||
      !order.end_at || Date.parse(order.end_at)<=Date.now() || order.removed_at ||
      ![19900,14925].includes(amount)) throw Error("VIP payment required");
  if (order.vip_sent_at) return order;
  const evidence={
    order:order.id,source:order.source_id,email:order.email,candidate:order.vip_candidate,
    price:priceId("vip"),session:order.session,customer:order.customer,subscription:order.subscription,
    amount,paid_at:order.paid_at,end_at:order.end_at,cancel_at_end:order.cancel_at_end,
  };
  let account=await resolve("activate",evidence);
  if (account.missing && !order.vip_candidate && !order.uid) {
    // Never update an existing user's password, email or metadata. Use an
    // inaccessible random credential and the existing inbox recovery flow.
    // Reserve the address against repeat public signup. No session, password
    // or reset link goes to the payer. Only the inbox can set a password.
    const {error}=await serviceClient().auth.admin.createUser({
      email:order.email,password:randomBytes(40).toString("base64url")+"aA7!",
      email_confirm:true,app_metadata:{vip_order:order.id},
      user_metadata:{full_name:order.name,skip_automatic_newsletter:true},
    });
    // A concurrent verified callback may already have created the account.
    // The locked RPC accepts only the server-owned marker for this exact order.
    account=await resolve("activate",evidence);
    if (error && !account.uid) throw Error("VIP provisioning pending");
  }
  if (!account.uid || account.created!==!order.vip_candidate ||
      (order.vip_candidate && account.uid!==order.vip_candidate) ||
      (order.uid && order.uid!==account.uid)) throw Error("VIP owner unresolved");
  const key={id:order.id,uid:account.uid,subscription:order.subscription,
    customer:order.customer,session:order.session,email:order.email};
  const saved=await rpc<Order>("vip_link",key);
  if (saved.uid!==account.uid || !saved.vip_activated_at || saved.state!=="paid") throw Error("VIP link pending");
  if (saved.vip_sent_at) return saved;
  // Use a stable message and provider key across event types, retries and
  // simultaneous callbacks. No credentials, session or reset token is returned.
  if (!process.env.RESEND_API_KEY || (!liveMode() && !order.email.endsWith("@example.test")))
    throw Error("VIP mail unavailable");
  const login=origin()+"/login";
  const {data,error}=await new Resend(process.env.RESEND_API_KEY).emails.send({
    from:"Elite Pocket PT <hello@elitepocketpt.com>",to:order.email,
    subject:"Your VIP Coaching access is active",
    text:[
      "Welcome to VIP Coaching. Your Stripe payment is verified and your VIP app membership is active.",
      account.created
        ? "We created your account using this email address. To set your password, go to "+login+
          ", enter this email address and select “Forgot password?”. Open the secure link in your inbox and choose a password."
        : "Your existing Elite Pocket PT account now has VIP access. Sign in with your usual password. If needed, use “Forgot password?” at "+login+".",
      "Open Elite Pocket PT and sign in with this email. Complete your profile if prompted. You do not need to buy another subscription.",
      "Coach Mike will personally send you a link to book your first one-to-one Zoom call within 24 hours of payment. You’ll discuss your goals, training history and daily routine before he prepares your personalised plan.",
      "Your subscription renews monthly at the amount shown by Stripe until cancelled. For help or cancellation contact mike@elitepocketpt.com.",
    ].join("\n\n"),
    replyTo:"mike@elitepocketpt.com",
  },{idempotencyKey:"vip-onboarding/"+order.id});
  if (error || !data?.id) throw Error("VIP onboarding pending");
  return rpc<Order>("vip_sent",key);
}
