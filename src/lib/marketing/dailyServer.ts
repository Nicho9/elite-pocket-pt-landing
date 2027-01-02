import "server-only";
import type { NextRequest } from "next/server";
import { BEHAVIOUR_COOKIE, MARKETING_CONSENT_COOKIE, MARKETING_SESSION_COOKIE } from "./consent";
import type { Region } from "./dailyCounts";

// A positive eligibility decision is required independently on discovery and write.
// An existing choice, including a partial/legacy grant, never falls back to this mode.
export function dailyRegion(request: NextRequest): Region | null {
  if (process.env.WEBSITE_BEHAVIOUR_ENABLED !== "true" ||
      process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED !== "true" ||
      request.headers.get("sec-gpc") === "1" || request.headers.get("dnt") === "1" ||
      request.headers.has("authorization") ||
      [MARKETING_CONSENT_COOKIE, MARKETING_SESSION_COOKIE, BEHAVIOUR_COOKIE].some(k => request.cookies.has(k))) return null;
  if (process.env.NODE_ENV === "development" && !process.env.VERCEL &&
      ["localhost","127.0.0.1"].includes(request.nextUrl.hostname)) return "AE";
  if (process.env.VERCEL !== "1" || process.env.VERCEL_ENV !== "production") return null;
  const country = request.headers.get("x-vercel-ip-country");
  return country === "AE" || country === "GB" ? country : null;
}
