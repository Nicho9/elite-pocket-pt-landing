import { NextRequest, NextResponse } from "next/server";
import { createMarketingClient } from "../../../../lib/marketing/server";
import { allowMarketingRequest } from "../../../../lib/marketing/rateLimit";

import { isTrustedMarketingOrigin } from "../../../../lib/marketing/requestSecurity";
import { verifyMarketingSessionToken } from "../../../../lib/marketing/session";
import { classifyReferrer } from "../../../../lib/marketing/sourceClassification";
import {
  MARKETING_CONSENT_COOKIE,
  MARKETING_SESSION_COOKIE,
  parseMarketingConsent,
} from "../../../../lib/marketing/consent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function result(status: number, recorded = false) {
  return NextResponse.json(
    { recorded },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export async function POST(request: NextRequest) {
  if (!isTrustedMarketingOrigin(request)) {
    return result(403);
  }

  const consent = parseMarketingConsent(
    request.cookies.get(MARKETING_CONSENT_COOKIE)?.value
  );

  if (consent !== "accepted" || process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED !== "true") {
    return result(403);
  }

  try {
    const sessionId = verifyMarketingSessionToken(
      request.cookies.get(MARKETING_SESSION_COOKIE)?.value
    );

    if (!sessionId) return result(403);

    if (!(await allowMarketingRequest("touchpoint", sessionId))) {
      return result(429);
    }


    const reader = request.body?.getReader();
    if (!reader) return result(400);

    const chunks: Uint8Array[] = [];
    let length = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      length += value.byteLength;

      if (length > 4096) {
        await reader.cancel();
        return result(413);
      }

      chunks.push(value);
    }

    let body;

    try {
      body = JSON.parse(
        Buffer.concat(chunks).toString("utf8")
      );
    } catch {
      return result(400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return result(400);
    }

    if (
      typeof body.eventKey !== "string" ||
      !UUID.test(body.eventKey)
    ) {
      return result(400);
    }

    const advertising: Record<string, string> = {};

    if (body.advertising !== undefined) {
      if (
        !body.advertising ||
        typeof body.advertising !== "object" ||
        Array.isArray(body.advertising)
      ) {
        return result(400);
      }

      for (const key of [
        "campaignId", "adsetId", "adId",
        "fbclid", "gclid", "msclkid", "ttclid"
      ]) {
        const value = body.advertising[key];

        if (value !== undefined) {
          if (
            typeof value !== "string" ||
            !/^[a-zA-Z0-9_-]{1,200}$/.test(value)
          ) {
            return result(400);
          }

          advertising[key] = value;
        }
      }
    }

    const client = createMarketingClient();

    if (body.store !== undefined) {
      if (body.store !== "apple" && body.store !== "google") {
        return result(400);
      }

      const { data, error } = await client.rpc(
        "marketing_record_store_click_v1",
        {
          p_session_id: sessionId,
          p_event_key: body.eventKey,
          p_store: body.store
        }
      );

      if (error) throw error;

      return result(200, data === true);
    }

    if (body.linkCode !== undefined) {
      if (
        typeof body.linkCode !== "string" ||
        !UUID.test(body.linkCode)
      ) {
        return result(400);
      }

      const { data, error } = await client.rpc(
        "marketing_record_touch_v2",
        {
          p_session_id: sessionId,
          p_event_key: body.eventKey,
          p_advertising: advertising,
          p_link_code: body.linkCode,
        }
      );

      if (error) throw error;

      return result(200, data === true);
    }

    if (body.utm !== undefined) {
      const utm = body.utm;

      if (
        !utm ||
        typeof utm !== "object" ||
        Array.isArray(utm) ||
        typeof body.landingPath !== "string" ||
        body.landingPath.length > 500
      ) {
        return result(400);
      }

      const validValue = (value: unknown) =>
        typeof value === "string" &&
        /^[a-zA-Z0-9_-]{1,100}$/.test(value);

      if (!validValue(utm.source) || !validValue(utm.medium)) {
        return result(400);
      }

      for (const value of [
        utm.campaign, utm.content, utm.term
      ]) {
        if (value != null && !validValue(value)) {
          return result(400);
        }
      }

      const { data, error } = await client.rpc(
        "marketing_record_utm_v2",
        {
          p_session_id: sessionId,
          p_event_key: body.eventKey,
          p_advertising: advertising,
          p_source: utm.source,
          p_medium: utm.medium,
          p_campaign: utm.campaign ?? null,
          p_content: utm.content ?? null,
          p_term: utm.term ?? null,
          p_landing_path: body.landingPath,
        }
      );

      if (error) throw error;

      return result(200, data === true);
    }

    if (
      typeof body.referrer !== "string" ||
      body.referrer.length > 2048 ||
      typeof body.landingPath !== "string" ||
      body.landingPath.length > 500
    ) {
      return result(400);
    }

    const source = body.referrer === "direct"
      ? { channel: "direct", source: "direct" }
      : classifyReferrer(body.referrer);

    const { data, error } = await client.rpc(
      "marketing_record_referral_v2",
      {
        p_session_id: sessionId,
        p_event_key: body.eventKey,
          p_advertising: advertising,
        p_channel: source.channel,
        p_source: source.source,
        p_landing_path: body.landingPath,
      }
    );

    if (error) throw error;

    return result(200, data === true);
  } catch {
    return result(503);
  }
}
