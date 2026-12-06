import { Resend } from "resend";
import {
  serviceClient,
  workerAuthorized,
  json,
} from "@/lib/newsletterDelivery/service";
import {
  classifyProvider,
} from "@/lib/newsletterDelivery/worker";

export const runtime = "nodejs";
export const maxDuration = 60;

type Notification = {
  id: string;
  recipient_email: string;
  subject: string;
  payload: Record<string, unknown>;
  provider_payload: {
    from: string;
    to: string;
    subject: string;
    text: string;
  };
  attempts: number;
  lease_token: string;
  idempotency_key: string;
};

export async function POST(request: Request) {
  if (!workerAuthorized(
    request,
    process.env.OWNER_NOTIFICATION_WORKER_SECRET
  )) {
    return json({ error: "unauthorized" }, 401);
  }

  if (process.env.OWNER_NOTIFICATIONS_ENABLED !== "true") {
    return json({ disabled: true });
  }

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    return json({ error: "provider_unconfigured" }, 503);
  }

  try {
    const client = serviceClient();
    const resend = new Resend(apiKey);

    const { error: monitoringError } = await client.rpc(
      "owner_notifications_monitor_v1"
    );

    if (monitoringError) {
      console.error("owner_notification_monitoring_failed");
    }

    const { error: collectionError } = await client.rpc(
      "owner_notifications_collect_v1"
    );

    if (collectionError) {
      throw new Error("notification_collection_failed");
    }

    const { data, error } = await client.rpc(
      "owner_notifications_process_v1",
      { p_action: "claim", p: {} }
    );

    if (error) {
      throw new Error("notification_claim_failed");
    }

    if (data?.disabled || !data?.notification) {
      return json({ processed: 0 });
    }

    const item = data.notification as Notification;

    const payload = item.provider_payload;

    if (!payload || payload.to !== item.recipient_email ||
        payload.subject !== item.subject ||
        payload.from !== "Elite Pocket PT <hello@elitepocketpt.com>") {
      throw new Error("notification_payload_invalid");
    }

    const options = {
      idempotencyKey: item.idempotency_key,
      signal: AbortSignal.timeout(10000),
    };

    let outcome;

    try {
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

    const { error: settleError } = await client.rpc(
      "owner_notifications_process_v1",
      {
        p_action: "settle",
        p: {
          id: item.id,
          lease_token: item.lease_token,
          ...outcome,
        },
      }
    );

    if (settleError) {
      throw new Error("notification_settlement_failed");
    }

    return json({ processed: 1, outcome: outcome.outcome });
  } catch {
    console.error("owner_notification_worker_failed");

    return json(
      { error: "notification_service_unavailable" },
      503
    );
  }
}
