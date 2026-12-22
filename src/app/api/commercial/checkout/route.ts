import { z } from "zod";
import { body, handle, rpc } from "@/lib/vipCoaching/intakeServer";
import { HttpError } from "@/lib/vipCoaching/server";
import { checkout, identity } from "@/lib/commercial/checkout";
import { enabled, type Order } from "@/lib/commercial/stripe";
import { reconcile } from "@/lib/commercial/reconcile";

const operation=z.union([
  z.object({action:z.literal("checkout"),offer:z.literal("vip"),token:z.string().max(199),accepted:z.literal(true)}).strict(),
  z.object({action:z.literal("checkout"),offer:z.literal("challenge"),email:z.string().trim().email().max(254).toLowerCase(),accepted:z.literal(true)}).strict(),
  z.object({action:z.literal("status"),id:z.string().uuid()}).strict(),
]);
export const GET=()=>Response.json({vip:enabled("vip"),challenge:enabled("challenge")},{headers:{"Cache-Control":"no-store"}});
export const POST=(r:Request)=>handle(async()=>{
  const op=operation.parse(await body(r));
  if (op.action==="checkout") return checkout(r,op.offer,op.offer==="vip"?op.token:op.email);
  if (!enabled("vip") && !enabled("challenge")) throw new HttpError(503,"Payments are closed.");
  const user=await identity(r);
  const order=await rpc<Order>("order",{id:op.id});
  if (order.uid!==user.uid || order.email!==user.email) throw new HttpError(403,"Check your signed-in account.");
  const o=await reconcile(order);
  return {asOf:Date.now(),offer:o.offer,state:o.state,cents:o.cents,start:o.start_at,end:o.end_at,
    fulfilled:o.fulfilled_at,removed:o.removed_at,cancelAtEnd:o.cancel_at_end};
});
