import { z } from "zod";
import { checkAtSignIn } from "@/lib/commercial/challengeSetup";
import { readObject } from "@/lib/newsletterDelivery/service";
import { reply } from "@/lib/vipCoaching/intakeServer";

export async function POST(request:Request) {
  try {
    const {order,key}=z.strictObject({order:z.uuid(),key:z.string().regex(/^[\w-]{43}$/)})
      .parse(await readObject(request,256));
    return reply(await checkAtSignIn(order,key));
  } catch {
    return reply({verified:false},403);
  }
}
