import "server-only";
import { Resend } from "resend";
import { rpc } from "@/lib/vipCoaching/intakeServer";
import { challengeEmail } from "./challengeEmail";
import { deadline, setupToken } from "./challengeSetup";
import { liveMode, challengeOrigin, type Order } from "./stripe";

const date = (value:string) => new Date(value).toLocaleDateString("en-GB", {
  timeZone:"Asia/Dubai", dateStyle:"long",
});

export async function notifyGuestPurchase(o:Order) {
  if (!liveMode() || o.offer!=="challenge" || o.uid!==null || o.state!=="paid" ||
      !o.payment || !o.paid_at || (!o.activate_on_login && (!o.start_at || !o.end_at)) || o.cents!==9950 ||
      !process.env.RESEND_API_KEY) throw Error("Purchase notification unavailable");

  const resend=new Resend(process.env.RESEND_API_KEY);
  const personal=o.activate_on_login ? challengeEmail(o.id,
    challengeOrigin()+"/6-week-transformation/setup#"+setupToken(o.id),deadline(o.paid_at)) : null;
  const details=personal ? [
    "Six-Week Transformation Challenge",
    "USD 99.50 paid once with INTENT50. No automatic renewal.",
    "Order "+o.id,
    "The buyer sets up their account by email and activates access by signing in to the app.",
  ] : [
    "Six-Week Transformation Challenge",
    "USD 99.50 paid once with INTENT50. No automatic renewal.",
    "Start date is "+date(o.start_at!)+".",
    "42 days of access through "+date(new Date(Date.parse(o.end_at!)-1).toISOString())+" inclusive.",
    "Access expires at midnight on "+date(o.end_at!)+" (Dubai time).",
    "Order "+o.id,
  ];
  async function deliver(recipient:"owner"|"buyer") {
    const key={id:o.id,payment:o.payment,recipient};
    const lease=await rpc<{sent?:boolean;claim?:string}>("challenge_claim",key);
    if (lease.sent) return;
    if (!lease.claim) throw Error("Notification claim unavailable");
    const owner=recipient==="owner";
    const {data,error}=await resend.emails.send({
      from:"Elite Pocket PT <hello@elitepocketpt.com>",
      to:owner?"mike@elitepocketpt.com":o.email,
      ...(!owner && personal ? personal : {
      subject:owner?"Verified Six-Week Transformation purchase":"Your Six-Week Transformation payment is confirmed",
      text:(owner ? [
        "Stripe payment verified for "+o.name+" ("+o.email+").", ...details,
        ...(personal?[]:["Please arrange the customer’s app access manually."]),
        "https://www.elitepocketpt.com/admin/transformations",
      ] : [
        "Thank you. We’ve confirmed your payment.", ...details,
        "Coach Mike will contact you to arrange your app access.",
        "For help, email mike@elitepocketpt.com.",
      ]).join("\n"),
      }),
    },{idempotencyKey:"transformation-purchase/"+o.id+"/"+recipient});
    if (error || !data?.id) throw Error("Purchase notification failed");
    const saved=await rpc<{recorded:boolean}>("challenge_sent",{...key,claim:lease.claim,provider:data.id});
    if (!saved.recorded) throw Error("Delivery acknowledgement failed");
  }
  // Let both independent sends finish before returning a retryable webhook response.
  const results=await Promise.allSettled([deliver("owner"),deliver("buyer")]);
  if (results.some(r=>r.status==="rejected")) throw Error("Purchase notification pending");
}
