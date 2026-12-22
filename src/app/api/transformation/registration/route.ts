import { z } from "zod";
import { body, contact, handle, reply, rpc, sign } from "@/lib/vipCoaching/intakeServer";
import { offers } from "@/lib/commercialOffers";

export const dynamic = "force-dynamic";
const deadline = offers.challenge.closesAt;
const registration = contact.extend({ code: z.literal(offers.challenge.code) });
const closed = () => reply({ registration: false, checkout: false }, 410);

export async function GET() {
  if (Date.now() >= deadline) return closed();
  try {
    const result = await rpc<{ registration: boolean; checkout: boolean; code: string }>("registration_status");
    if (result.registration !== true || result.checkout !== false || result.code !== offers.challenge.code) return closed();
    return reply({ registration: true, checkout: false, deadline, code: offers.challenge.code });
  } catch {
    return reply({ registration: false, checkout: false }, 503);
  }
}

export async function POST(request: Request) {
  if (Date.now() >= deadline) return closed();
  return handle(async () => {
    const data = registration.parse(await body(request));
    const bucket = sign("registration:" + (request.headers.get("x-vercel-forwarded-for") ||
      request.headers.get("x-real-ip") || "local"));
    const result = await rpc<{ received: boolean; checkout: boolean }>("register", {
      ...data, bucket, version: "jan27-interest-v1",
    });
    if (result.received !== true || result.checkout !== false) throw Error("Registration unavailable");
    return {
      received: true, checkout: false, currency: "USD", code: data.code,
      standardCents: offers.challenge.standardCents, promotionalCents: offers.challenge.promotionCents,
    };
  });
}
