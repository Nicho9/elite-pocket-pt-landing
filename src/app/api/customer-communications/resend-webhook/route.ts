import { Resend } from "resend";
import { serviceClient } from "@/lib/newsletterDelivery/service";

export const runtime = "nodejs";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export async function POST(request: Request) {
  const reply = (status: number) =>
    new Response(null, {
      status,
      headers: { "Cache-Control": "no-store" },
    });

  const secret = process.env.CUSTOMER_COMMUNICATIONS_WEBHOOK_SECRET;

  if (!secret) return reply(503);

  const eventId = request.headers.get("svix-id") || "";

  if (!eventId || eventId.length > 100) return reply(400);

  let event;

  try {
    const reader = request.body?.getReader();
    if (!reader) return reply(400);

    let raw = "";
    let size = 0;
    const decoder = new TextDecoder();

    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;

        size += chunk.value.length;

        if (size > 65536) {
          await reader.cancel();
          return reply(413);
        }

        raw += decoder.decode(chunk.value, { stream: true });
      }

      raw += decoder.decode();
    } finally {
      reader.releaseLock();
    }

    event = new Resend("verification-only").webhooks.verify({
      payload: raw,
      webhookSecret: secret,
      headers: {
        id: eventId,
        timestamp: request.headers.get("svix-timestamp") || "",
        signature: request.headers.get("svix-signature") || "",
      },
    });
  } catch {
    return reply(400);
  }

  if (
    !event ||
    typeof event.type !== "string" ||
    !event.data ||
    typeof event.data !== "object"
  ) {
    return reply(400);
  }

  if (!event.type.startsWith("email.") ||
      !("email_id" in event.data)) {
    return reply(204);
  }

  const data = event.data;
  const tags = "tags" in data ? data.tags : undefined;

  if (!tags?.customer_communication_id) {
    return reply(204);
  }

  if (
    !uuid.test(tags.customer_communication_id) ||
    !["production", "test"].includes(
      tags.customer_communication_environment || ""
    ) ||
    !Array.isArray(data.to) ||
    data.to.length !== 1
  ) {
    return reply(400);
  }

  try {
    const { error } = await serviceClient().rpc(
      "customer_communications_provider_event_v1",
      {
        p: {
          event_id: `resend:${eventId}`,
          delivery_id: tags.customer_communication_id,
          environment: tags.customer_communication_environment,
          provider_id: data.email_id,
          recipient: data.to[0],
          occurred_at: event.created_at,
          kind: event.type.slice(6),
        },
      }
    );

    if (error) throw new Error("provider_event_failed");

    return reply(204);
  } catch {
    console.error("customer_communications_webhook_failed");
    return reply(503);
  }
}
