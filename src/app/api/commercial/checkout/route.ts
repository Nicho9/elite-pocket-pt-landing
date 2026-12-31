import { z } from "zod";
import { body, handle, rpc } from "@/lib/vipCoaching/intakeServer";
import { HttpError } from "@/lib/vipCoaching/server";
import { checkout, identity } from "@/lib/commercial/checkout";
import { enabled, liveMode, vipReturn, type Order } from "@/lib/commercial/stripe";
import { reconcile } from "@/lib/commercial/reconcile";

const operation=z.union([
  z.object({action:z.literal("checkout"),offer:z.literal("vip"),token:z.string().max(199),accepted:z.literal(true)}).strict(),
  z.object({action:z.literal("vip_status"),key:z.string().regex(/^[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/)}).strict(),
  z.object({action:z.literal("status"),id:z.string().uuid()}).strict(),
]);
export const GET=()=>Response.json({vip:enabled("vip"),vipMode:enabled("vip")?(liveMode()?"live":"sandbox"):null,challenge:enabled("challenge")},{headers:{"Cache-Control":"no-store"}});
export const POST=(r:Request)=>handle(async()=>{
  const op=operation.parse(await body(r));
  if (op.action==="checkout") return checkout(r,op.offer,op.token);
  if (!enabled("vip") && !enabled("challenge")) throw new HttpError(503,"Payments are closed.");
  if (op.action==="vip_status") {
    // A separate signed return reference permits a read-only, minimal receipt.
    const id=op.key.split(".")[0];
    if (vipReturn(id)!==op.key) throw new HttpError(403,"Reopen your original Stripe return page.");
    const o=await rpc<Order>("order",{id});
    if (o.offer!=="vip" || o.id!==id || o.vip_live!==liveMode()) throw new HttpError(403,"Payment status unavailable.");
    return {state:o.state,active:!!o.vip_activated_at && o.state==="paid" && Date.parse(o.end_at!)>Date.now(),
      sent:!!o.vip_sent_at};
  }
  const user=await identity(r);
  const order=await rpc<Order>("order",{id:op.id});
  if (order.vip_live!=null || order.uid!==user.uid || order.email!==user.email) throw new HttpError(403,"Check your signed-in account.");
  const o=await reconcile(order);
  return {asOf:Date.now(),offer:o.offer,state:o.state,cents:o.cents,start:o.start_at,end:o.end_at,
    fulfilled:o.fulfilled_at,removed:o.removed_at,cancelAtEnd:o.cancel_at_end};
});
