import "server-only";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { serviceClient } from "@/lib/newsletterDelivery/service";
import { rpc, sign } from "@/lib/vipCoaching/intakeServer";
import { HttpError } from "@/lib/vipCoaching/server";
import { liveMode, type Order } from "./stripe";
import { verifyLoginPayment } from "./reconcile";

export const deadline = (paid: string) => Date.parse(paid) + 168 * 3600000;
const mode = () => liveMode() ? "live" : "test";
const signature = (order: string) => sign(["t6-setup-v2",mode(),order].join("/"));
export const setupToken = (order: string) => order + "." + signature(order);
const checkKey = (o: Order) => sign(["t6-payment-v2",mode(),o.id,o.payment,o.email,o.paid_at].join("/"));
const matches = (s: string, expected: string) =>
  s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected));
const denied = () => new HttpError(409,"We couldn’t confirm this purchase. Please contact Coach Mike.");
const expired = () => new HttpError(410,"Your 7-day sign-in window has ended. Please email mike@elitepocketpt.com for help.");

type State = { state: "used" | "existing" | "new" | "linked" | "review"; uid?: string };
async function account(op: "inspect" | "link", p: Record<string,unknown>) {
  const {data,error} = await serviceClient().rpc("six_week_setup",{op,p});
  if (error || !data || data.state==="review") throw denied();
  return data as State;
}

// The order and email always come from the commercial ledger. A GET or mail
// scanner cannot use the link. Only the explicit password submission can link.
export async function setup(token: string, password?: string) {
  const [id, proof] = token.split(".");
  if (!matches(proof,signature(id))) throw denied();
  const o = await rpc<Order>("challenge_setup",{id,...(password ? {bucket:sign("t6-attempt/"+id)} : {})});
  if (o.id!==id || !o.activate_on_login || o.state!=="paid" || !o.paid_at || !o.payment) throw denied();
  const until = deadline(o.paid_at);
  if (!(Date.now()<until)) throw expired();
  const p={id,email:o.email};
  const status=await account("inspect",p);
  if (status.state==="used") return {state:"used"};
  if (!password) return {state:status.state,email:o.email,until};

  await verifyLoginPayment(o);
  if (Date.now()>=until) throw expired();
  let uid: string;
  if (status.state==="new") {
    if (password.length<10 || !password.trim()) throw new HttpError(400,"Use at least 10 characters for your new password.");
    // Only the holder of the signed, emailed link can choose this password.
    // Never change credentials if an account already exists or wins a race.
    const created=await serviceClient().auth.admin.createUser({
      email:o.email,password,email_confirm:true,
      user_metadata:{full_name:o.name,skip_automatic_newsletter:true},
    });
    if (created.error || !created.data.user || created.data.user.email!==o.email)
      throw new HttpError(409,"Account setup needs another check. Reopen the email link and try again.");
    uid=created.data.user.id;
  } else {
    const auth=createClient((process.env.SB_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!,
      (process.env.SB_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
      {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const {data,error}=await auth.auth.signInWithPassword({email:o.email,password});
    if (error || !data.user) throw new HttpError(403,"Check your existing app password and try again.");
    try {
      if (data.user.email!==o.email || data.user.id!==status.uid || data.user.new_email ||
          !data.user.email_confirmed_at || data.user.factors?.some(f=>f.status==="verified")) throw denied();
      uid=data.user.id;
    } finally {
      await auth.auth.signOut({scope:"local"});
    }
  }
  const result=await account("link",{...p,uid,payment:o.payment,paid_at:o.paid_at,key:checkKey(o)});
  return {state:result.state};
}

// A separate, server-only per-order credential is discarded at activation.
// The email token cannot be substituted here. No customer data is returned.
export async function checkAtSignIn(id: string,key: string) {
  const o=await rpc<Order>("challenge_setup",{id});
  if (o.id!==id || !matches(key,checkKey(o))) throw denied();
  await verifyLoginPayment(o);
  return {verified:id};
}
