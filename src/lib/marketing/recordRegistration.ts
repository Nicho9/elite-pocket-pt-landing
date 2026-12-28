import "server-only";
import { NextRequest } from "next/server";
import { createMarketingClient } from "./server";
import { verifyMarketingSessionToken } from "./session";
import {
  MARKETING_CONSENT_COOKIE,
  MARKETING_SESSION_COOKIE,
  parseMarketingConsent,
} from "./consent";

export async function recordMarketingRegistration(
  request: Request,
  registrationId: string,
  resourceType: "newsletter" | "webinar",
  resourceKey: string
): Promise<void> {
  if (process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED !== "true") {
    return;
  }

  try {
    const sessionId = registrationMarketingSession(request);
    const client = createMarketingClient();

    const { error } = await client.rpc(
      "marketing_record_registration_v1",
      {
        p_registration_id: registrationId,
        p_resource_type: resourceType,
        p_resource_key: resourceKey,
        p_session_id: sessionId,
      }
    ).abortSignal(AbortSignal.timeout(2000));

    if (error) throw error;
  } catch {
    console.warn("Marketing registration recording failed");
  }
}

export function registrationMarketingSession(request: Request) {
  const incoming = new NextRequest(request.url, {
    headers: request.headers,
  });

  const consent = parseMarketingConsent(
    incoming.cookies.get(MARKETING_CONSENT_COOKIE)?.value
  );

  return consent !== "declined"
    ? verifyMarketingSessionToken(
        incoming.cookies.get(MARKETING_SESSION_COOKIE)?.value
      )
    : null;
}
