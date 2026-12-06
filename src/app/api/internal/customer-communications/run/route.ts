import { Resend } from "resend";
import {
  serviceClient,
  workerAuthorized,
  json,
} from "@/lib/newsletterDelivery/service";
import { classifyProvider } from "@/lib/newsletterDelivery/worker";

export const runtime = "nodejs";
export const maxDuration = 60;

type Communication = {
  id: string;
  recipient_email: string;
  provider_payload: {
    from: string;
    to: string;
    subject: string;
    html: string;
  };
  attempts: number;
  lease_token: string;
  is_test: boolean;
  idempotency_key: string;
};

export async function POST(request: Request) {
  const secret = process.env.CUSTOMER_COMMUNICATIONS_WORKER_SECRET;

  if (!secret || !workerAuthorized(request, secret)) {
    return json({ error: "unauthorized" }, 401);
  }

  if (process.env.CUSTOMER_COMMUNICATIONS_ENABLED !== "true") {
    return json({ disabled: true });
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    return json({ error: "provider_unconfigured" }, 503);
  }

  try {
    const client = serviceClient();
    const resend = new Resend(apiKey);

    const { error: collectionError } = await client.rpc(
      "customer_communications_collect_v1"
    );

    if (collectionError) {
      throw new Error("collection_failed");
    }

    const { error: trackingError } = await client.rpc(
      "customer_communications_prepare_tracking_v1"
    );

    if (trackingError) {
      throw new Error("tracking_preparation_failed");
    }

    const { error: renderError } = await client.rpc(
      "customer_communications_render_v1"
    );

    if (renderError) {
      throw new Error("render_failed");
    }

    const { data, error } = await client.rpc(
      "customer_communications_process_v1",
      { p_action: "claim", p: {} }
    );

    if (error) {
      throw new Error("claim_failed");
    }

    if (!data?.communication) {
      return json({ processed: 0 });
    }

    const item = data.communication as Communication;
    const payload = item.provider_payload;

    if (
      !payload ||
      payload.to !== item.recipient_email ||
      payload.from !== "Elite Pocket PT <hello@elitepocketpt.com>" ||
      typeof payload.subject !== "string" ||
      typeof payload.html !== "string" ||
      payload.html.includes("{{") ||
      (item.is_test &&
        item.recipient_email !== "mike@elitepocketpt.com") ||
      (!item.is_test &&
        process.env.CUSTOMER_LIVE_DELIVERY_ENABLED !== "true")
    ) {
      await client.rpc(
        "customer_communications_process_v1",
        {
          p_action: "settle",
          p: {
            id: item.id,
            lease_token: item.lease_token,
            outcome: "hold",
            error_code: "delivery_safety_gate",
          },
        }
      );

      return json({ error: "delivery_safety_gate" }, 409);
    }

    let outcome;

    try {
      const options = {
        idempotencyKey: item.idempotency_key,
        signal: AbortSignal.timeout(10000),
      };

      outcome = classifyProvider(
        await resend.emails.send(payload, options),
        item.attempts
      );
    } catch {
      outcome = {
        outcome: "retry",
        error_code: "uncertain_transport",
        retry_seconds: 60,
      };
    }

    const { error: settlementError } = await client.rpc(
      "customer_communications_process_v1",
      {
        p_action: "settle",
        p: {
          id: item.id,
          lease_token: item.lease_token,
          ...outcome,
        },
      }
    );

    if (settlementError) {
      throw new Error("settlement_failed");
    }

    return json({
      processed: 1,
      outcome: outcome.outcome,
    });

  } catch {
    console.error("customer_communications_worker_failed");

    return json(
      { error: "communications_service_unavailable" },
      503
    );
  }
}
