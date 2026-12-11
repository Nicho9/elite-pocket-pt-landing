export type NewsletterAnalytics = {
  sent: number; accepted?: number; delivered?: number | null; failed?: number;
  opened: number; clicked: number; openEvents?: number; clickEvents?: number;
  appStoreClicks?: number; googlePlayClicks?: number; appleFounder20Clicks?: number;
};
export type NewsletterCampaign = {
  id: string; subject: string; sent_date: string | null; legacy: boolean; analytics: NewsletterAnalytics;
};
export type NewsletterDestination = {
  id: string; destination: string; category: string; events: number; unique_clickers: number;
};

export function dubaiDay(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"].map(key => parts.find(p => p.type === key)?.value).join("-");
}

export function selectCampaigns(campaigns: NewsletterCampaign[], campaign: string, from: string, to: string, dates: string) {
  if (from && to && from > to) return [];
  return campaigns.filter(c => {
    if (campaign && c.id !== campaign) return false;
    const day = c.sent_date ? dubaiDay(c.sent_date) : null;
    if (!day) return dates !== "dated";
    return dates !== "undated" && (!from || day >= from) && (!to || day <= to);
  });
}

// The public detail helper is unchanged. Its recipient page never leaves this
// server-side projection. Destination queries/fragments can contain identifiers.
export function newsletterDestinationReport(report: Record<string, unknown>) {
  const destinations = Array.isArray(report.destinations) ? report.destinations.map((row: Record<string, unknown>) => {
    let destination = "Private or unavailable destination";
    try {
      const url = new URL(String(row.destination));
      if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password &&
          !/unsubscribe|token|account|admin|reset|confirm|receipt/i.test(url.pathname)) {
        // Show only the host: paths, queries and fragments can embed recipient IDs.
        destination = url.hostname;
      }
    } catch { /* Preserve the engagement count without exposing an unsafe URL. */ }
    return { id: row.id, destination, category: row.category, events: row.events, unique_clickers: row.unique_clickers };
  }) : null;
  return { legacy: report.legacy, destinations };
}
