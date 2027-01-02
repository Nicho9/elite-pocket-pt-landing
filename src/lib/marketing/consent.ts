export const BEHAVIOUR_COOKIE = "eppt_website_behaviour";
export const MARKETING_CONSENT_VERSION = "v1";

export const MARKETING_CONSENT_COOKIE =
  "eppt_marketing_consent";

export const MARKETING_SESSION_COOKIE =
  "eppt_marketing_session";

export const MARKETING_CONSENT_MAX_AGE =
  180 * 24 * 60 * 60;

export const MARKETING_SESSION_MAX_AGE =
  30 * 24 * 60 * 60;

export type MarketingConsent =
  | "accepted"
  | "declined"
  | "undecided";

export function parseMarketingConsent(
  value: string | null | undefined
): MarketingConsent {
  if (value === `${MARKETING_CONSENT_VERSION}:accepted`) {
    return "accepted";
  }

  if (value === `${MARKETING_CONSENT_VERSION}:declined`) {
    return "declined";
  }

  return "undecided";
}

export const PUBLIC_PATHS = new Set([
  "/",
  "/vip-coaching/apply",
  "/6-week-transformation",
  "/newsletter",
  "/48-hour-analysis",
  "/consultations",
  "/vip-webinars",
  "/vip-webinars/post-workout-nutrition",
  "/vip-webinars/post-workout-nutrition/register",
  "/elite-band",
  "/how-to",
]);
