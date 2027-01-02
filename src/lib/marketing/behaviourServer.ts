import "server-only";
import { after, NextRequest } from "next/server";
import { BEHAVIOUR_COOKIE } from "./consent";
import { registrationMarketingSession } from "./recordRegistration";
import { isTrustedMarketingOrigin } from "./requestSecurity";
import { createMarketingClient } from "./server";
import type { Batch } from "./behaviour";

export function behaviourEnabled(forWebinar = false) {
  return process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED === "true"
    && (process.env.WEBSITE_BEHAVIOUR_ENABLED === "true"
      || (forWebinar && process.env.WEBINAR_ACTIVITY_ENABLED === "true"))
    && (process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "development");
}

export function behaviourSession(req: NextRequest, forWebinar = false) {
  const grant = req.cookies.get(BEHAVIOUR_COOKIE)?.value;
  if (!behaviourEnabled(forWebinar) || !isTrustedMarketingOrigin(req) || req.headers.get("sec-gpc") === "1"
      || (grant !== "v1" && !(forWebinar && grant === "webinar-v1"))) return null;
  return registrationMarketingSession(req);
}

type Evidence = { kind: "vip" | "membership" | "challenge" | "invitation"; ref: string };
export async function appendWebsite(session: string, payload: Evidence | Batch, actor: string | null, country = "ZZ") {
  const { error, data } = await createMarketingClient().rpc("marketing_website_append_v1", {
    sid: session, payload, actor, country,
  }).abortSignal(AbortSignal.timeout(3000));
  if (error) throw Error("Website measurement unavailable");
  return data === true;
}

// Invoked only after the source system confirms creation. No change to payment,
// registration, messaging, checkout responses or the separate Meta outbox.
export function observeReceipt(request: Request, kind: Evidence["kind"], ref: string, actor: string | null = null) {
  try {
    if (process.env.VERCEL_ENV !== "production") return;
    const session = behaviourSession(new NextRequest(request.url, { headers: request.headers }));
    if (!session) return;
    after(async () => {
      try { await appendWebsite(session, { kind, ref }, actor); }
      catch { console.warn("website_receipt_unavailable"); }
    });
  } catch { /* Never interfere with the business transaction. */ }
}
