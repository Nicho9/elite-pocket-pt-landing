import { z } from "zod";
import { body,handle } from "@/lib/vipCoaching/intakeServer";
import { setup } from "@/lib/commercial/challengeSetup";
import { challengeOrigin } from "@/lib/commercial/stripe";

const input=z.strictObject({
  token:z.string().regex(/^[0-9a-f-]{36}\.[\w-]{43}$/),
  password:z.string().min(1).max(256).optional(),
});
export function POST(request:Request) {
  return handle(async()=>{
    const {token,password}=input.parse(await body(request,challengeOrigin()));
    return setup(token,password);
  },"Setup is unavailable. Please reopen your email or contact Coach Mike.");
}
