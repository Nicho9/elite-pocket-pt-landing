"use client";

import { Analytics } from "@vercel/analytics/react";

const PUBLIC_ANALYTICS_PATHS = new Set([
  "/",
  "/consultations",
  "/elite-8-week-transformation",
  "/6-week-transformation",
  "/vip-coaching/apply",
  "/vip-webinars/post-workout-nutrition/register",
  "/elite-band",
  "/how-to",
  "/newsletter",
  "/48-hour-analysis",
  "/privacy",
  "/support",
  "/terms",
  "/vip-webinars",
]);

export default function PrivateRouteAnalytics({ path }: { path: string }) {
  // Supplying route disables automatic history tracking. Only emit after checking
  // the current browser preference, including on client-side navigation.
  if (!PUBLIC_ANALYTICS_PATHS.has(path)) return null;
  return (
    <Analytics
      route={path}
      path={path}
      beforeSend={(event) => {
        if (event.type !== "pageview") return null;

        try {
          const url = new URL(event.url);
          if (url.origin !== location.origin || url.pathname !== path) return null;
          // The analytics script attaches external referrers separately from the URL.
          if (document.referrer) {
            const from = new URL(document.referrer);
            if (from.origin !== location.origin && (from.search || from.hash || from.pathname !== "/")) return null;
          }

          url.pathname = path;
          url.search = "";
          url.hash = "";

          return { ...event, url: url.toString() };
        } catch {
          return null;
        }
      }}
    />
  );
}
