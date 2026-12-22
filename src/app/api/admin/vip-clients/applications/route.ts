import { authorize } from "@/lib/vipCoaching/server";
import { body, handle, rpc } from "@/lib/vipCoaching/intakeServer";
import { z } from "zod";
export const dynamic = "force-dynamic";
export const GET = (r: Request) => handle(async () => rpc("list", { actor: (await authorize(r)).actorId }));
export const POST = (r: Request) =>
  handle(async () => {
    const { actorId } = await authorize(r);
    const { action, id } = z.object({
      action: z.enum(["review", "decline", "pause", "open"]),
      id: z.string().uuid().optional(),
    }).strict().parse(await body(r));
    return rpc(action, { id, actor: actorId });
  });
