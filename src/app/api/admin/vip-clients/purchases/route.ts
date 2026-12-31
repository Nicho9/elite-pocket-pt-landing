import { z } from "zod";
import { authorize, HttpError } from "@/lib/vipCoaching/server";
import { body, handle, rpc } from "@/lib/vipCoaching/intakeServer";
import { enabled, inviteUrl, type Order } from "@/lib/commercial/stripe";
import { reconcile } from "@/lib/commercial/reconcile";

const id=z.string().uuid();
const operation=z.union([
  z.object({action:z.literal("invite"),id}).strict(),
  z.object({action:z.literal("refresh"),id}).strict(),
  z.object({action:z.enum(["fulfil","remove"]),confirmed:z.literal(true),revision:z.number().int().nonnegative(),id}).strict(),
]);
export const POST=(r:Request)=>handle(async()=>{
  const {actorId}=await authorize(r);
  const op=operation.parse(await body(r));
  if (op.action==="invite") {
    if (!enabled("vip")) throw new HttpError(409,"VIP payments are closed.");
    const queue=await rpc<{items:{id:string;state:string;deadline:string}[];counts:{enabled:boolean}}>("list",{actor:actorId});
    const item=queue.items.find(x=>x.id===op.id);
    if (!queue.counts.enabled || item?.state!=="approved" || !(Date.parse(item.deadline)>Date.now()))
      throw new HttpError(409,"An active approved reservation is required.");
    return {url:inviteUrl(item.id,item.deadline)};
  }
  const before=await rpc<Order>("order",{id:op.id});
  const current=await reconcile(before);
  if (op.action==="refresh") return {state:current.state};
  if (current.vip_live!=null) throw new HttpError(409,"Guest VIP access is managed automatically after verified payment.");
  if (current.revision!==op.revision) throw new HttpError(409,"The order changed. Check the latest status first.");
  const recorded=await rpc<Order>(op.action,{id:op.id,actor:actorId,confirmed:true,revision:op.revision});
  return {state:recorded.state};
});
