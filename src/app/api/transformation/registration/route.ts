import { z } from "zod";
import { body, contact, handle, reply, rpc } from "@/lib/vipCoaching/intakeServer";
import { HttpError } from "@/lib/vipCoaching/server";
import { guestCheckout, guestHash } from "@/lib/commercial/checkout";
import { challengeOrigin, checked, configured, enabled, provider, type Order } from "@/lib/commercial/stripe";
import { reconcile, verifySession } from "@/lib/commercial/reconcile";
import { offers } from "@/lib/commercialOffers";
import { transformationDates, transformationWindow } from "@/lib/transformationDates";

export const dynamic = "force-dynamic";
const attempt = z.string().regex(/^[a-f0-9]{64}$/);
const registration = contact.extend({
  name: contact.shape.name.refine(name => !/\p{Cc}/u.test(name)),
  code: z.literal(offers.challenge.code),
  startOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  attempt,
});
const returning = z.object({action:z.enum(["status","cancel"]),id:z.string().uuid(),attempt}).strict();
const closed = () => reply({registration:false,checkout:false},410);

export async function GET() {
  if (!enabled("challenge")) return closed();
  try {
    const result = await rpc<{min:string;max:string;code:string}>("challenge_ready");
    const {min,max} = transformationWindow();
    if (min>max || result.min!==min || result.max!==max || result.code!==offers.challenge.code) return closed();
    return reply({ registration:true, checkout:true, code:result.code, min, max });
  } catch {
    return reply({ registration:false, checkout:false },503);
  }
}

export async function POST(request: Request) {
  return handle(async () => {
    const data = z.union([registration,returning]).parse(await body(request,challengeOrigin()));
    if ("action" in data) {
      if (!configured("challenge")) throw new HttpError(503,"Payment status is unavailable.");
      let order=await rpc<Order>("challenge_status",{id:data.id,guest:guestHash(data.attempt)});
      if (order.offer!=="challenge" || order.uid!==null || order.id!==data.id) throw Error();
      if (data.action==="cancel" && order.state==="open" && order.session) {
        const stripe=provider("challenge",true);
        const session=await checked(stripe,()=>stripe.checkout.sessions.retrieve(order.session!,{expand:["line_items"]}));
        verifySession(order,session);
        if (session.status==="open" && session.payment_status==="unpaid") {
          await checked(stripe,()=>stripe.checkout.sessions.expire(session.id));
        }
        order=await reconcile(order);
      }
      // Only signed events or reconciliation against Stripe can establish payment.
      return {state:order.state,...(order.state==="paid" ? {start:order.start_at,end:order.end_at} : {})};
    }
    try { transformationDates(data.startOn); }
    catch { throw new HttpError(400,"Choose a valid start date within the booking window."); }
    return guestCheckout(request,data);
  }, "We couldn’t verify this checkout. Please try again or contact Coach Mike.");
}
