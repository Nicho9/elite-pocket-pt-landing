import { authorize } from "@/lib/vipCoaching/server";
import { body, handle, rpc } from "@/lib/vipCoaching/intakeServer";
import { applicationQueue, approveAndInvite, sendInvitation, checkInvitation } from "@/lib/vipCoaching/approvalMail";
import { z } from "zod";

export const dynamic = "force-dynamic";
const id = z.string().uuid();
const operation = z.union([
  z.object({action:z.enum(["retryInvitation","checkInvitation"]),id,
    deadline:z.string().datetime({offset:true}),revision:z.number().int().nonnegative()}).strict(),
  z.object({ action: z.enum(["review", "decline", "revoke"]), id }).strict(),
  z.object({ action: z.literal("approve"), id, reviewed: z.literal(true) }).strict(),
  z.object({ action: z.enum(["pause", "open"]) }).strict(),
  z.object({
    action: z.literal("roster"), occupied: z.number().int().min(0).max(10),
    verified: z.literal(true), revision: z.number().int().nonnegative(),
  }).strict(),
]);

export const GET = (r: Request) => handle(async () => applicationQueue((await authorize(r)).actorId));
export const POST = (r: Request) =>
  handle(async () => {
    const { actorId } = await authorize(r);
    const op = operation.parse(await body(r));
    if (op.action==="approve") return approveAndInvite(actorId,op.id);
    if (op.action==="retryInvitation" || op.action==="checkInvitation") {
      const request={actor:actorId,id:op.id,deadline:op.deadline,revision:op.revision};
      return {invitation:await (op.action==="retryInvitation" ? sendInvitation(request) : checkInvitation(request))};
    }
    const {action,...params}=op;
    return rpc(action, { ...params, actor: actorId });
  });
