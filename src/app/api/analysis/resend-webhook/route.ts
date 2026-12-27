import { Resend } from "resend";
import { z } from "zod";
import { rpc } from "@/lib/analysis/server";

export async function POST(r: Request) {
  const secret = process.env.ANALYSIS48_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  let event;
  try {
    const reader = r.body!.getReader();
    let bytes = 0;
    const chunks = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 65536) {
        await reader.cancel();
        throw Error();
      }
      chunks.push(value);
    }
    event = new Resend("verification-only").webhooks.verify({
      payload: Buffer.concat(chunks).toString(),
      webhookSecret: secret,
      headers: {
        id: r.headers.get("svix-id") || "",
        timestamp: r.headers.get("svix-timestamp") || "",
        signature: r.headers.get("svix-signature") || "",
      },
    });
  } catch {
    return new Response(null, { status: 400 });
  }
  const data = z.object({
    email_id: z.string().min(1),
    to: z.array(z.string()).length(1),
    tags: z.object({ analysis48_id: z.uuid() }),
  }).safeParse(event.data);
  if (
    data.success &&
    ["email.sent", "email.delivered", "email.failed", "email.bounced", "email.suppressed", "email.complained"]
      .includes(event.type)
  ) {
    try {
      await rpc("event", {
        event: event.type,
        mail: data.data.tags.analysis48_id,
        provider: data.data.email_id,
        email: data.data.to[0],
      });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  return new Response(null, { status: 204 });
}
