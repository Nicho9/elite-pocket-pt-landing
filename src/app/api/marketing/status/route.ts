import { NextRequest, NextResponse } from "next/server";
import {
  BEHAVIOUR_COOKIE,
  MARKETING_CONSENT_COOKIE,
  MARKETING_SESSION_COOKIE,
  parseMarketingConsent,
} from "../../../../lib/marketing/consent";

import { dailyRegion } from "@/lib/marketing/dailyServer";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const consent = parseMarketingConsent(
    request.cookies.get(MARKETING_CONSENT_COOKIE)?.value
  );

  let sharing = false;
  if (consent === "accepted" && request.nextUrl.searchParams.get("preferences") === "1") {
    try {
      const { delivery, measurementEnabled } = await import("@/lib/marketing/metaConversions");
      const { verifyMarketingSessionToken } = await import("@/lib/marketing/session");
      const session = verifyMarketingSessionToken(request.cookies.get(MARKETING_SESSION_COOKIE)?.value);
      if (session && measurementEnabled()) sharing = await delivery<boolean>("status", { session });
    } catch { /* The preferences and withdrawal controls must remain usable. */ }
  }

  const grant = request.cookies.get(BEHAVIOUR_COOKIE)?.value;
  const website = process.env.WEBSITE_BEHAVIOUR_ENABLED === "true";
  const behaviourEnabled = (website || process.env.WEBINAR_ACTIVITY_ENABLED === "true")
    && request.headers.get("sec-gpc") !== "1";
  return NextResponse.json(
    {
      consent,
      sharing,
      dailyRegion: dailyRegion(request),
      publicPageviews: consent !== "declined" && request.headers.get("sec-gpc") !== "1" && request.headers.get("dnt") !== "1",
      behaviourEnabled,
      webinarOnly: !website || grant === "webinar-v1",
      behaviour: behaviourEnabled && consent === "accepted" && (grant === "v1" || grant === "webinar-v1"),
      enabled: process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED === "true",
      withdrawalPending:
        consent === "declined" &&
        Boolean(request.cookies.get(MARKETING_SESSION_COOKIE)?.value)
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Vary": "Cookie, Sec-GPC, DNT, X-Vercel-IP-Country",
      },
    }
  );
}
