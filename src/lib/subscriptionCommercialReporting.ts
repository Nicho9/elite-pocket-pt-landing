export type CommercialRow = {
  user_id: string;
  provider: "apple" | "google" | "stripe";
  kind: "introductory_trial" | "free_voucher" | "discounted" | "full_price" | "unknown";
  payment_status: "paid" | "free" | "unknown";
  environment: string;
  active_period: boolean;
  paying: boolean;
};
export type CommercialReport = {
  schema_version: 1;
  environment: "Production";
  as_of: string;
  scope: "apple_google_stripe";
  rows: CommercialRow[];
  counts: {
    paying_subscribers: number;
    apple_paying_subscribers: number;
    google_paying_subscribers: number;
    stripe_paying_subscribers: number;
    introductory_trials: number;
    free_vouchers: number;
    discounted_subscribers: number;
    full_price_subscribers: number;
    unclassified_active: number;
  };
};

export function commercialCounts(rows: CommercialRow[]): CommercialReport["counts"] {
  const count = (filter: string) => new Set(rows
    .filter((row) => matchesCommercialFilter([row], filter))
    .map((row) => row.user_id)).size;
  return {
    paying_subscribers: count("paid_active_users"),
    apple_paying_subscribers: count("apple_subscribers"),
    google_paying_subscribers: count("google_subscribers"),
    stripe_paying_subscribers: count("stripe_subscribers"),
    introductory_trials: count("active_trials"),
    free_vouchers: count("free_vouchers"),
    discounted_subscribers: count("discounted_subscribers"),
    full_price_subscribers: count("full_price_subscribers"),
    unclassified_active: count("unclassified_subscriptions"),
  };
}

// A missing/incompatible adapter response must never become an empty report.
export function readCommercialReport(value: unknown): CommercialReport | null {
  if (!value || typeof value !== "object") return null;
  const report = value as CommercialReport;
  if (report.schema_version !== 1 || report.environment !== "Production" ||
      report.scope !== "apple_google_stripe" || typeof report.as_of !== "string" ||
      !Number.isFinite(Date.parse(report.as_of)) || !Array.isArray(report.rows) ||
      !report.counts || typeof report.counts !== "object") return null;
  for (const row of report.rows) {
    if (!row || typeof row.user_id !== "string" || !row.user_id ||
        !["apple", "google", "stripe"].includes(row.provider) || row.environment !== "Production" ||
        !["introductory_trial", "free_voucher", "discounted", "full_price", "unknown"].includes(row.kind) ||
        !["paid", "free", "unknown"].includes(row.payment_status) ||
        typeof row.active_period !== "boolean" || typeof row.paying !== "boolean" ||
        (row.paying && (!row.active_period || row.payment_status !== "paid" ||
          !["discounted", "full_price"].includes(row.kind)))) return null;
  }
  const expected = commercialCounts(report.rows);
  for (const key of Object.keys(expected) as Array<keyof typeof expected>) {
    if (!Number.isSafeInteger(report.counts[key]) || report.counts[key] !== expected[key]) return null;
  }
  return report;
}

export function isCommercialFilter(filter: string): boolean {
  return Object.hasOwn(commercialKpis(null), filter);
}

export function formatCommercialCount(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString() : "Unavailable";
}

export function commercialKpis(report: CommercialReport | null) {
  const c = report?.counts;
  return {
    paid_active_users: c?.paying_subscribers ?? null,
    ios_production_subscribers: c?.apple_paying_subscribers ?? null,
    apple_subscribers: c?.apple_paying_subscribers ?? null,
    google_subscribers: c?.google_paying_subscribers ?? null,
    stripe_subscribers: c?.stripe_paying_subscribers ?? null,
    active_trials: c?.introductory_trials ?? null,
    free_vouchers: c?.free_vouchers ?? null,
    discounted_subscribers: c?.discounted_subscribers ?? null,
    full_price_subscribers: c?.full_price_subscribers ?? null,
    unclassified_subscriptions: c?.unclassified_active ?? null,
  };
}

export function matchesCommercialFilter(rows: CommercialRow[], filter: string): boolean {
  const production = rows.filter((r) => r.environment === "Production");
  switch (filter) {
    case "paid_active_users": return production.some((r) => r.paying);
    case "ios_production_subscribers":
    case "apple_subscribers": return production.some((r) => r.provider === "apple" && r.paying);
    case "google_subscribers": return production.some((r) => r.provider === "google" && r.paying);
    case "stripe_subscribers": return production.some((r) => r.provider === "stripe" && r.paying);
    case "active_trials": return production.some((r) => r.active_period && r.kind === "introductory_trial");
    case "free_vouchers": return production.some((r) => r.active_period && r.kind === "free_voucher");
    case "discounted_subscribers": return production.some((r) => r.paying && r.kind === "discounted");
    case "full_price_subscribers": return production.some((r) => r.paying && r.kind === "full_price");
    case "unclassified_subscriptions": return production.some((r) => r.active_period && r.kind === "unknown");
    default: return false;
  }
}

export function commercialLabel(rows: CommercialRow[]): string {
  const labels = {
    introductory_trial: "Introductory trial", free_voucher: "Free voucher",
    discounted: "Discounted", full_price: "Full price", unknown: "Unverified",
  };
  return [...new Set(rows.filter((r) => r.active_period && r.environment === "Production")
    .map((r) => labels[r.kind]))].join(", ") || "—";
}
