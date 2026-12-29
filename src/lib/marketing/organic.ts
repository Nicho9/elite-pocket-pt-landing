/** Presentation semantics shared by the dashboard and focused tests. No provider calls. */
export type Measurement = {
  name: string; value: number | null; payload?: unknown;
  availability: "available" | "unavailable" | "unsupported" | "restricted";
  basis: string; unit: string | null; observed_at: string; source_as_of: string | null;
  last_attempt_at?: string; retained?: boolean; period_from: string | null; period_to: string | null;
  reporting_date?: string; provenance?: { stale?: boolean; staleSince?: string; cached?: boolean;
    providerReportingDate?: string; attribution?: string; granularity?: string; dataDelay?: string; unavailableReason?: string; axis?: string; provisionalSince?: string; syncPending?: boolean };
};
export type SocialAccount = { id: string; name: string; platform: string; native_id: string;
  active?: boolean; enabled: boolean; status: string; last_success_at: string | null; next_sync_at?: string | null;
  last_run?: { status: string; started_at: string | null; completed_at: string | null; error_code: string | null } | null };
export type Publication = { id: string; native_id: string; platform: string; format: string | null;
  caption: string | null; thumbnail_url?: string | null; thumbnail_alternate?: string | null; preview_url?: string | null; permalink?: string | null; published_at: string | null; duration_seconds: number | null; metrics: Measurement[] };
export type DateRange = { from: string; to: string } | null;
export type Period = "7" | "30" | "90" | "month" | "previous" | "all" | "custom";
export function dubaiDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}
export function reportingRange(period: Period, now = new Date()): DateRange {
  if (period === "all" || period === "custom") return null;
  const today = dubaiDate(now), end = new Date(today + "T00:00:00Z"), start = new Date(end);
  if (period === "month") start.setUTCDate(1);
  else if (period === "previous") { end.setUTCDate(0); start.setUTCMonth(start.getUTCMonth() - 1, 1); }
  else start.setUTCDate(start.getUTCDate() - (Number(period) - 1));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}
export function accountMeasurements(metrics: Measurement[], range: DateRange) {
  const eligible = metrics.filter(m => m.basis === "snapshot" ||
    (m.basis === "period" && (!range || (m.period_from === range.from && m.period_to === range.to))));
  // Available history shows the latest retained window for each metric, never a total of overlapping windows.
  return [...eligible].sort((a, b) => (b.period_to ?? "").localeCompare(a.period_to ?? "") ||
    (b.source_as_of ?? b.observed_at).localeCompare(a.source_as_of ?? a.observed_at))
    .filter((m, i, all) => all.findIndex(x => x.name === m.name && x.basis === m.basis && x.unit === m.unit) === i);
}
export function metricValue(m?: Measurement): string {
  if (!m) return "Unavailable";
  if (m.availability === "unavailable" && m.provenance?.unavailableReason === "insufficient_viewers") return "Too few viewers";
  if (m.availability === "unavailable" && m.provenance?.unavailableReason === "sync_pending") return "Awaiting provider";
  if (m.availability !== "available") return m.availability === "restricted" ? "Provider restricted" : m.availability === "unsupported" ? "Not supported" : "Unavailable";
  if (m.value === null) return m.payload != null ? "Curve available" : "Unavailable";
  const value = m.value.toLocaleString("en-GB", { maximumFractionDigits: 6 });
  const units: Record<string, string> = { milliseconds: " ms", minutes: " min", seconds: " s", count: "", percent: "%", provider_ratio: " (raw ratio)", provider_raw: " (raw)" };
  return value + (m.unit ? units[m.unit] ?? ` ${m.unit}` : " (raw)");
}
const labels: Record<string, string> = {
  followers: "Followers",
  followersGrowth: "Follower growth",
  followersGrowthPercent: "Follower growth (%)",
  postCount: "Published content",
  mediaCount: "Total media",
  channelViews: "Channel views",
  page_media_view: "Page views", page_post_engagements: "Post engagements", page_follows: "Followers",
  follower_count: "Followers", subscriber_count: "Subscribers", subscribers: "Subscribers",
  accounts_engaged: "Accounts engaged", total_interactions: "Interactions", followers_gained: "Followers gained",
  followers_lost: "Followers lost", estimatedMinutesWatched: "Estimated watch time", subscribersGained: "Subscribers gained",
  subscribersLost: "Subscribers lost", averageWatchTime: "Average watch time", totalWatchTime: "Total watch time",
  engagementRate: "Engagement rate", video_count: "Videos", likes_count: "Lifetime likes", retentionCurve: "Audience retention",
};
export function metricLabel(name: string, platform?: string) {
  if (platform === "youtube" && name === "accounts.views") return "Public post views";
  if (platform === "youtube" && name === "posts.views") return "Public views (lifetime)";
  if (platform === "youtube" && name === "insights.views") return "Engaged views (Analytics)";
  const key = name.split(".").pop() ?? name;
  return labels[key] ?? key.replace(/([A-Z])/g, " $1").replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
}
export function lifetimeMetric(p: Publication, name: string) {
  return newest(p.metrics.filter(m => m.name === name && m.basis === "cumulative" && m.period_from === null && m.period_to === null));
}
export function filterPublications(rows: Publication[], search: string, range: DateRange, includeUndated: boolean, sort: string) {
  const needle = search.trim().toLowerCase();
  const filtered = rows.filter(p => (!needle || [p.native_id, p.caption, p.format].some(v => v?.toLowerCase().includes(needle))) &&
    (!range || (p.published_at ? dubaiDate(p.published_at) >= range.from && dubaiDate(p.published_at) <= range.to : includeUndated)));
  return filtered.sort((a, b) => {
    if (sort === "newest" || sort === "oldest") {
      if (!a.published_at || !b.published_at) return a.published_at ? -1 : b.published_at ? 1 : a.id.localeCompare(b.id);
      return (sort === "oldest" ? 1 : -1) * a.published_at.localeCompare(b.published_at) || a.id.localeCompare(b.id);
    }
    const av = lifetimeMetric(a, sort)?.value, bv = lifetimeMetric(b, sort)?.value;
    return av == null ? (bv == null ? a.id.localeCompare(b.id) : 1) : bv == null ? -1 : bv - av || a.id.localeCompare(b.id);
  });
}
export function comparisonGroup(p: Publication, metric: string): string | null {
  const m = lifetimeMetric(p, metric);
  if (!m || m.availability !== "available" || m.value === null || !p.published_at || !m.source_as_of || !p.format || !m.unit) return null;
  const days = Math.floor((Date.parse(m.source_as_of) - Date.parse(p.published_at)) / 86400000);
  if (days < 0) return null;
  const band = days < 7 ? "0–6 days" : days < 30 ? "7–29 days" : `${Math.floor(days / 30) * 30}–${Math.floor(days / 30) * 30 + 29} days`;
  return `${p.platform} · ${p.format} · ${band} at measurement · ${m.unit}`;
}
export type CurvePoint = { x: number; y: number; label: string };
export function retentionSeries(payload: unknown): { name: string; points: CurvePoint[] }[] {
  if (!payload || typeof payload !== "object") return [];
  if (!Array.isArray(payload)) {
    const points = Object.entries(payload).filter(([x, y]) => x.trim() !== "" && Number.isFinite(Number(x)) && typeof y === "number" && Number.isFinite(y))
      .map(([x, y]) => ({ x: Number(x), y: y as number, label: x })).sort((a, b) => a.x - b.x);
    return points.length ? [{ name: "Provider retention ratio", points }] : [];
  }
  const series = new Map<string, CurvePoint[]>();
  for (const row of payload) {
    if (!row || typeof row !== "object" || !row.metrics || row.position == null || !Number.isFinite(Number(row.position))) continue;
    for (const [key, value] of Object.entries(row.metrics)) {
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      const points = series.get(key) ?? [];
      points.push({ x: Number(row.position), y: value, label: String(row.position) }); series.set(key, points);
    }
  }
  return [...series].map(([name, points]) => ({ name, points: points.sort((a, b) => a.x - b.x) }));
}


export function latestFollowers(metrics: Measurement[]) {
  const valid = metrics.filter(m =>
    m.basis === "snapshot" &&
    m.availability === "available" &&
    m.value !== null
  );

  const latest = (rows: Measurement[]) => [...rows].sort((a, b) =>
    (b.provenance?.providerReportingDate ?? b.reporting_date ?? "").localeCompare(
      a.provenance?.providerReportingDate ?? a.reporting_date ?? ""
    ) || b.observed_at.localeCompare(a.observed_at)
  )[0];

  return latest(valid.filter(m => m.name === "accounts.followers")) ??
    latest(valid.filter(m =>
      /follower_count|page_follows|subscriber_count|\.subscribers$/.test(m.name)
    ));
}

export type Comparison = { percent: number | null; reason: string; previous?: number; current?: number; previousRange?: Exclude<DateRange, null> };
export function previousWindow(range: DateRange): DateRange {
  if (!range) return null;
  const days = Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86400000) + 1;
  if (![7, 30, 90].includes(days)) return null;
  const end = Date.parse(range.from) - 86400000;
  return { from: new Date(end - (days - 1) * 86400000).toISOString().slice(0, 10), to: new Date(end).toISOString().slice(0, 10) };
}
export function percentageComparison(current: number | null | undefined, previous: number | null | undefined): Comparison {
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous)) return { percent: null, reason: "Comparison unavailable" };
  if (previous === 0) return { percent: null, current, previous, reason: "Previous period is zero; percentage unavailable" };
  if (previous < 0) return { percent: null, current, previous, reason: "Negative baseline; percentage unavailable" };
  return { percent: (current - previous) / previous * 100, current, previous, reason: "" };
}
const available = (m?: Measurement) => m?.availability === "available" && m.value != null && Number.isFinite(m.value);
const newest = (rows: Measurement[]) => [...rows].sort((a, b) => Number(available(b)) - Number(available(a)) ||
  (b.source_as_of ?? b.observed_at).localeCompare(a.source_as_of ?? a.observed_at) || b.observed_at.localeCompare(a.observed_at))[0];
export function periodComparison(metrics: Measurement[], name: string, range: DateRange, snapshot = false): Comparison {
  const prior = previousWindow(range);
  if (!range || !prior) return { percent: null, reason: "Comparison requires a 7, 30 or 90 day window" };
  const select = (r: Exclude<DateRange, null>) => newest(metrics.filter(m => m.name === name &&
    (snapshot ? m.basis === "snapshot" && (m.period_to ?? m.reporting_date) === r.to :
      m.basis === "period" && m.period_from === r.from && m.period_to === r.to)));
  const current = select(range), previous = select(prior);
  if (!available(current) || !available(previous)) return { percent: null, reason: "Matching previous measurement unavailable", previousRange: prior };
  // The deployed account importer explicitly validates attribution=publish;
  // earlier reporting SQL omits that provenance field from its projection.
  const attribution = (m:Measurement) => m.provenance?.attribution ?? (m.name.startsWith("accounts.") ? "publish" : undefined);
  if (!current.unit || current.unit !== previous.unit || attribution(current) !== attribution(previous))
    return { percent: null, reason: "Metric definitions do not match", previousRange: prior };
  // Retained/stale observations remain visible, but are not described as a current change.
  if ([current, previous].some(m => m.retained || m.provenance?.stale || m.provenance?.syncPending))
    return { percent: null, reason: "Comparison unavailable while a measurement is stale", previousRange: prior };
  return { ...percentageComparison(current.value, previous.value), previousRange: prior };
}
export function datedMeasurements(metrics: Measurement[], name: string, basis: string, range: DateRange): CurvePoint[] {
  const dates = new Map<string, Measurement[]>();
  for (const m of metrics) {
    if (m.name !== name || m.basis !== basis || m.value == null || !Number.isFinite(m.value) || (m.availability != null && m.availability !== "available")) continue;
    const date = m.provenance?.providerReportingDate ?? m.period_to ?? m.reporting_date;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (range && (date < range.from || date > range.to))) continue;
    dates.set(date, [...(dates.get(date) ?? []), { ...m, availability: "available" }]);
  }
  return [...dates].sort(([a], [b]) => a.localeCompare(b)).map(([date, rows]) => {
    const row = newest(rows);
    return { x: Date.parse(date), y: row.value!, label: date };
  });
}
export function publicationComparison(rows: Publication[], range: DateRange, format?: string): Comparison {
  const prior = previousWindow(range);
  if (!range || !prior) return { percent: null, reason: "Comparison requires a 7, 30 or 90 day window" };
  const matching = rows.filter(p => !format || p.format === format || (format === "video" && p.format === "reel"));
  return { ...percentageComparison(filterPublications(matching, "", range, false, "newest").length,
    filterPublications(matching, "", prior, false, "newest").length), previousRange: prior };
}
export function safePublicationUrl(value?: string | null) {
  if (!value) return null;
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password ? value : null; } catch { return null; }
}

export function syncLabel(account: SocialAccount, now: number) {
  if (!account.enabled || account.active === false) return "Inactive";
  if (account.status === "expired") return "Authorisation expired";
  if (account.status === "restricted") return "Provider access restricted";
  if (account.status === "disconnected") return "Disconnected";
  if (account.last_run?.status === "running") return "Syncing";
  if (account.last_run?.error_code === "incomplete_coverage") return "Incomplete measurements";
  if (account.last_run?.error_code === "provider_stale") return "Provider data stale";
  if (account.status !== "connected" || ["failed", "partial"].includes(account.last_run?.status ?? "")) return "Sync issue";
  if (!account.last_success_at || !(now - Date.parse(account.last_success_at) <= 2 * 3600000)) return "Awaiting sync";
  return "Synced";
}
export function refreshMessage(result: { state: string; completed?: number; requested?: number }) {
  switch (result.state) {
    case "completed": return `Zernio import completed for ${result.completed} of ${result.requested} requested accounts.`;
    case "partial": return `Partial import. ${result.completed} of ${result.requested} requested accounts completed. Check account status below.`;
    case "stored": return "Showing the latest stored reports. No new import was due.";
    case "backoff": return "Zernio requested a delay. Showing the last stored reports.";
    default: return "Could not confirm a new import. Check the last successful sync times.";
  }
}
