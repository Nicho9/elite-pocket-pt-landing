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
  const automatic = requestedChoice === "automatic";
  const existingPreference = parseMarketingConsent(
    request.cookies.get(MARKETING_CONSENT_COOKIE)?.value
  );

  if (automatic && existingPreference === "declined") {
    return NextResponse.json(
      { consent: "declined" },
      { status: 403 }
    );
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

  const choice = renewal || automatic ? "accepted" : requestedChoice;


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
    { consent: automatic ? existingPreference : choice },
    { headers: { "Cache-Control": "no-store" } }
  );

  try {
    let previous = verifyMarketingSessionToken(
      request.cookies.get(MARKETING_SESSION_COOKIE)?.value
    );

    const client = createMarketingClient();

    if (
      previous &&
      choice === "accepted" &&
      parseMarketingConsent(
        request.cookies.get(MARKETING_CONSENT_COOKIE)?.value
      ) === "declined"
    ) {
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
        automatic && existingPreference !== "accepted"
          ? "marketing_create_default_session_v1"
          : "marketing_create_session_v1",
        automatic && existingPreference !== "accepted"
          ? {}
          : { p_consent_version: MARKETING_CONSENT_VERSION }
      );

      if (error || typeof data !== "string") {
        throw new Error("Session creation failed");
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

    if (!renewal && !automatic) {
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
