import { NextRequest, NextResponse } from "next/server";
import {
  MARKETING_CONSENT_COOKIE,
  MARKETING_SESSION_COOKIE,
  parseMarketingConsent,
} from "../../../../lib/marketing/consent";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const consent = parseMarketingConsent(
    request.cookies.get(MARKETING_CONSENT_COOKIE)?.value
  );

  return NextResponse.json(
    {
      consent,
      withdrawalPending:
        consent === "declined" &&
        Boolean(request.cookies.get(MARKETING_SESSION_COOKIE)?.value)
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Vary": "Cookie",
      },
    }
  );
}
