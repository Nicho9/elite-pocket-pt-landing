import { NextRequest, NextResponse } from "next/server";
import { createMarketingClient } from "../../../../lib/marketing/server";
import { allowMarketingRequest } from "../../../../lib/marketing/rateLimit";
import { getMarketingRequestIdentity } from "../../../../lib/marketing/requestIdentity";

import { isTrustedMarketingOrigin } from "../../../../lib/marketing/requestSecurity";
import {
  createMarketingSessionToken,
  verifyMarketingSessionToken,
} from "../../../../lib/marketing/session";
import {
  BEHAVIOUR_COOKIE,
  MARKETING_CONSENT_VERSION,
  parseMarketingConsent,
  MARKETING_CONSENT_COOKIE,
  MARKETING_SESSION_COOKIE,
  MARKETING_CONSENT_MAX_AGE,
  MARKETING_SESSION_MAX_AGE,
} from "../../../../lib/marketing/consent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isTrustedMarketingOrigin(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const requestedChoice = request.headers.get("x-marketing-consent");
  const renewal = requestedChoice === "renew";
  if (requestedChoice === "automatic") {
    return NextResponse.json({ error: "Consent required" }, { status: 403 });
  }

  if (
    renewal &&
    parseMarketingConsent(
      request.cookies.get(MARKETING_CONSENT_COOKIE)?.value
    ) !== "accepted"
  ) {
    return NextResponse.json(
      { error: "Consent required" },
      { status: 403 }
    );
  }

  const choice = renewal ? "accepted" : requestedChoice;

  if (choice !== "accepted" && choice !== "declined") {
    return NextResponse.json(
      { error: "Invalid consent choice" },
      { status: 400 }
    );
  }

  if (
    choice === "accepted" &&
    process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED !== "true"
  ) {
    return NextResponse.json(
      { error: "Marketing collection is disabled" },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };

  const response = NextResponse.json(
    { consent: choice },
    { headers: { "Cache-Control": "no-store" } }
  );

  try {
    let previous = verifyMarketingSessionToken(
      request.cookies.get(MARKETING_SESSION_COOKIE)?.value
    );

    const client = createMarketingClient();

    // A fresh choice invalidates every grant for the previous session.
    if (previous && choice === "accepted" && !renewal) {
      const { error } = await client.rpc(
        "marketing_revoke_session_v1",
        { p_session_id: previous }
      );

      if (error) throw error;

      previous = null;
    }

    if (previous && choice === "accepted") {
      const { data, error } = await client.rpc(
        "marketing_session_valid_v1",
        {
          p_session_id: previous,
          p_consent_version: MARKETING_CONSENT_VERSION,
        }
      );

      if (error) throw error;

      if (data !== true) {
        previous = null;
      }
    }

    if (previous && choice === "declined") {
      const { error } = await client.rpc(
        "marketing_revoke_session_v1",
        { p_session_id: previous }
      );

      if (error) throw error;
    }

    if (choice === "accepted" && !previous) {
      const identity = getMarketingRequestIdentity(request);

      if (!identity) {
        return NextResponse.json(
          { error: "Request identification unavailable" },
          { status: 503 }
        );
      }

      if (!(await allowMarketingRequest("session_creation", identity))) {
        return NextResponse.json(
          { error: "Too many requests" },
          {
            status: 429,
            headers: { "Retry-After": "60" }
          }
        );
      }

      const { data, error } = await client.rpc(
        "marketing_create_session_v1",
        { p_consent_version: MARKETING_CONSENT_VERSION }
      );

      if (error || typeof data !== "string") {
        throw new Error("Session creation failed");
      }

      if (!renewal && request.headers.get("x-meta-measurement") === "meta-ads-v1") {
        const { grantMeasurement } = await import("@/lib/marketing/metaConversions");
        await grantMeasurement(request, data);
      }

      response.cookies.set(
        MARKETING_SESSION_COOKIE,
        createMarketingSessionToken(data),
        { ...options, maxAge: MARKETING_SESSION_MAX_AGE }
      );
    }

    if (choice === "declined") {
      response.cookies.set(
        MARKETING_SESSION_COOKIE,
        "",
        { ...options, maxAge: 0 }
      );
    }

    if (!renewal) {
      const scope = request.headers.get("x-website-behaviour");
      const website = process.env.WEBSITE_BEHAVIOUR_ENABLED === "true";
      const allow = choice === "accepted" && request.headers.get("sec-gpc") !== "1"
        && ((scope === "v1" && website) || (scope === "webinar-v1"
          && (website || process.env.WEBINAR_ACTIVITY_ENABLED === "true")));
      response.cookies.set(BEHAVIOUR_COOKIE, allow ? scope : "", {
        ...options, maxAge: allow ? MARKETING_SESSION_MAX_AGE : 0,
      });
      response.cookies.set(
        MARKETING_CONSENT_COOKIE,
        `${MARKETING_CONSENT_VERSION}:${choice}`,
        { ...options, maxAge: MARKETING_CONSENT_MAX_AGE }
      );
    }

    return response;
  } catch {
    if (choice === "declined") {
      const pending = NextResponse.json(
        {
          consent: "declined",
          withdrawalPending: true
        },
        {
          status: 202,
          headers: { "Cache-Control": "no-store" }
        }
      );

      pending.cookies.set(BEHAVIOUR_COOKIE, "", { ...options, maxAge: 0 });
      pending.cookies.set(
        MARKETING_CONSENT_COOKIE,
        `${MARKETING_CONSENT_VERSION}:declined`,
        { ...options, maxAge: MARKETING_CONSENT_MAX_AGE }
      );

      console.warn("Marketing consent withdrawal pending");

      return pending;
    }

    return NextResponse.json(
      { error: "Consent service temporarily unavailable" },
      { status: 503 }
    );
  }
}
