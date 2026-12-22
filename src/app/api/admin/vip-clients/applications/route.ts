import { authorize } from "@/lib/vipCoaching/server";
import { body, handle, rpc } from "@/lib/vipCoaching/intakeServer";
import { z } from "zod";

export const dynamic = "force-dynamic";
const id = z.string().uuid();
const operation = z.union([
  z.object({ action: z.enum(["review", "decline", "revoke"]), id }).strict(),
  z.object({ action: z.literal("approve"), id, reviewed: z.literal(true) }).strict(),
  z.object({ action: z.enum(["pause", "open"]) }).strict(),
  z.object({
    action: z.literal("roster"), occupied: z.number().int().min(0).max(10),
    verified: z.literal(true), revision: z.number().int().nonnegative(),
  }).strict(),
]);

export const GET = (r: Request) => handle(async () => rpc("list", { actor: (await authorize(r)).actorId }));
export const POST = (r: Request) =>
  handle(async () => {
    const { actorId } = await authorize(r);
    const { action, ...params } = operation.parse(await body(r));
    return rpc(action, { ...params, actor: actorId });
  });
