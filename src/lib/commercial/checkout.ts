import "server-only";
import type Stripe from "stripe";
import { serviceClient } from "@/lib/newsletterDelivery/service";
import { HttpError } from "@/lib/vipCoaching/server";
import { origin, rpc } from "@/lib/vipCoaching/intakeServer";
import { liveMode, checked, checkoutParams, conflict, cutoff, provider, validateCatalog, verifyInvitation,
  type Offer, type Order } from "./stripe";
import { verifySession, reconcile } from "./reconcile";

export async function identity(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new HttpError(401,"Sign in to the verified account used for your application or registration.");
  const db = serviceClient();
  const result = await db.auth.getUser(token);
  const user = result.data.user;
  if (result.error || !user?.email_confirmed_at || !user.email || user.is_anonymous || user.new_email)
    throw new HttpError(403,"A verified matching email address is required.");
  return {db,uid:user.id,email:user.email.trim().toLowerCase()};
}

type Buyer = Awaited<ReturnType<typeof identity>>;
async function billingAccount({db,email,uid}:Buyer,offer:Offer) {
  const {data:u,error} = await db.from("User").select(
    "id,email,role,stripe_customer_id,subscription_status,subscription_tier,membership_tag,partnership_program,is_lifting_zone_member"
  ).eq("id",uid).single();
  if (error || !u || u.email?.trim().toLowerCase()!==email || u.role==="admin") conflict();
  if (offer==="vip") {
    const rows=await db.from("Subscription").select("status").eq("user_id",uid)
      .in("status",["active","trialing","past_due","unpaid","incomplete","paused"]).limit(1);
    if (rows.error || !rows.data || rows.data.length || u.subscription_tier==="vip" || u.membership_tag ||
      u.is_lifting_zone_member || (u.partnership_program && u.partnership_program!=="none") ||
      ["active","trialing","past_due","complimentary","swp","vip","testing"].includes(String(u.subscription_status).toLowerCase()))
      conflict();
  }
  return u.stripe_customer_id as string | null;
}
async function customer(s:Stripe,b:Buyer,offer:Offer,linked:string|null,source:string) {
  const {uid,email}=b;
  const matches=await checked(s,()=>s.customers.list({email,limit:10}));
  if (matches.has_more || matches.data.length>1) conflict();
  const existing=matches.data[0];
  if (existing && (linked ? existing.id!==linked : existing.metadata.user_id!==uid)) conflict();
  const c=linked? await checked(s,()=>s.customers.retrieve(linked)) : existing ||
    await checked(s,()=>s.customers.create({email,metadata:{user_id:uid}},{idempotencyKey:"commercial-customer-"+uid}));
  if (c.deleted || c.livemode !== liveMode() || c.email?.trim().toLowerCase()!==email || c.balance!==0 ||
    (c.metadata.user_id && c.metadata.user_id!==uid)) conflict();
  if (offer==="vip") {
    const subs=await checked(s,()=>s.subscriptions.list({customer:c.id,status:"all",limit:100}));
    if (subs.has_more || subs.data.some(x=>!["canceled","incomplete_expired"].includes(x.status))) conflict();
  }
  const open=await checked(s,()=>s.checkout.sessions.list({customer:c.id,status:"open",limit:100}));
  if (open.has_more || open.data.some(x=>x.mode===(offer==="vip"?"subscription":"payment") &&
    (x.metadata?.source!==source || x.metadata.user_id!==uid))) conflict();
  return c.id;
}
export async function checkout(request:Request,offer:Offer,proofValue:string) {
  const stripe=provider(offer);
  const proof=offer==="vip"?verifyInvitation(proofValue):{};
  if (offer==="challenge" && Date.now()>=cutoff*1000) throw new HttpError(410,"Enrolment is closed.");
  const buyer=await identity(request);
  if (offer==="challenge" && buyer.email!==proofValue)
    throw new HttpError(403,"Sign in with the same email used for registration.");
  const payload={offer,...proof,uid:buyer.uid,email:buyer.email};
  const eligible=await rpc<{source:string}>("eligible",payload);
  if (!eligible.source) conflict();
  const linked=await billingAccount(buyer,offer);
  await validateCatalog(stripe,offer);
  const id=await customer(stripe,buyer,offer,linked,eligible.source);
  let o=await rpc<Order>("prepare",{...payload,customer:id});
  if (!o.session) {
    if (Date.parse(o.expires_at)-Date.now()<1801000) conflict();
    const params=checkoutParams(o,origin());
    const session=await checked(stripe,()=>stripe.checkout.sessions.create(params,{idempotencyKey:"commercial-session-"+o.id}));
    o=await rpc<Order>("bind",{id:o.id,customer:id,session:session.id});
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
