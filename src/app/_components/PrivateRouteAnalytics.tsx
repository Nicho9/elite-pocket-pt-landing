"use client";

import { Analytics } from "@vercel/analytics/react";

const PUBLIC_ANALYTICS_PATHS = new Set([
  "/",
  "/consultations",
  "/elite-8-week-transformation",
  "/elite-band",
  "/how-to",
  "/newsletter",
  "/48-hour-analysis",
  "/privacy",
  "/support",
  "/terms",
  "/vip-webinars",
]);

export default function PrivateRouteAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        if (event.type !== "pageview") return null;

        try {
          const url = new URL(event.url);
          const path = url.pathname.replace(/\/+$/, "") || "/";

          if (!PUBLIC_ANALYTICS_PATHS.has(path)) return null;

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
