"use client";

import { useEffect, useState } from "react";

type TrafficRow = {
  visitors: number;
  pageviews: number;
  timestamp?: string;
  referrerHostname?: string;
  requestPath?: string;
  utmSource?: string;
};

type Result<T> = {
  data: T;
  query: { since: string; until: string };
};

type TrafficReport = {
  totals: Result<TrafficRow> | null;
  daily: Result<TrafficRow[]> | null;
  referrals: Result<TrafficRow[]> | null;
  pages: Result<TrafficRow[]> | null;
  campaigns: Result<TrafficRow[]> | null;
  lifetime: Result<TrafficRow> | null;
  as_of: string;
  period_days: number;
  reporting_period?: { since: string; until: string; bucket_timezone: "UTC" };
  section_errors?: Record<string, "unavailable" | "plan_required" | "period_unavailable">;
};

const number = (value?: number) =>
  value == null ? "—" : value.toLocaleString("en-GB");

const dubaiTime = (value?: string) => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dubai", day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(new Date(value))
  : "Unavailable";

const reportingRange = (query?: { since: string; until: string }) => query
  ? `${dubaiTime(query.since)} – ${dubaiTime(query.until)} Dubai (UTC+4), end exclusive.`
  : "Reporting period unavailable.";

const sourceNames: Record<string, string> = {
  "": "Unidentified referrer",
  "l.instagram.com": "Instagram",
  "instagram.com": "Instagram",
  "facebook.com": "Facebook",
  "m.facebook.com": "Facebook",
  "l.facebook.com": "Facebook",
  "lm.facebook.com": "Facebook",
  "com.google.android.gm": "Gmail",
  "google.com": "Google Search",
  "search.yahoo.co.jp": "Yahoo Search",
  "linkedin.com": "LinkedIn",
  "tiktok.com": "TikTok",
  "youtube.com": "YouTube",
  "chatgpt.com": "ChatGPT",
};

const pageNames: Record<string, string> = {
  "/": "Homepage",
  "/6-week-transformation": "Six-Week Transformation",
  "/vip-coaching/apply": "VIP application",
  "/48-hour-analysis": "48-hour analysis",
  "/newsletter": "Newsletter",
  "/consultations": "Consultations",
  "/vip-webinars": "Webinar catalogue",
  "/vip-webinars/post-workout-nutrition": "Post-workout nutrition",
  "/vip-webinars/post-workout-nutrition/register": "Webinar registration",
  "/elite-band": "Elite Band",
  "/how-to": "App tutorials",
  "/elite-8-week-transformation": "8-week transformation",
};

export default function TrafficAnalytics({
  getToken,
}: {
  getToken: () => Promise<string>;
}) {
  const [period, setPeriod] = useState(30);
  const [report, setReport] = useState<TrafficReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [metric, setMetric] = useState<"visitors" | "pageviews">("visitors");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const token = await getToken();
        if (controller.signal.aborted) return;
        setLoading(true);
        setFailed(false);
        const response = await fetch(
          `/api/admin/marketing/traffic?period=${period}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (!response.ok) throw new Error();

        const data = await response.json();

        if (!controller.signal.aborted) setReport(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [period, revision, getToken]);

  const totals = report?.totals?.data;
  const daily = [...(report?.daily?.data ?? [])]
    .sort((a, b) => (a.timestamp ?? "").localeCompare(b.timestamp ?? ""));
  const referrals = report?.referrals?.data ?? [];
  const pages = report?.pages?.data ?? [];
  const utmSources = report?.campaigns?.data ?? [];
  // Keep provider referrer rows separate: summing their visitor counts could
  // count the same visitor more than once under a combined source label.
  const sources = [...referrals].sort((a, b) => b.pageviews - a.pageviews);
  const unavailable = (section: string, label: string) => {
    const reason = report?.section_errors?.[section];
    if (reason === "plan_required") return `${label} unavailable on the connected provider plan.`;
    if (reason === "period_unavailable") return `${label} unavailable for the exact selected period. The provider returned different coverage.`;
    return `${label} unavailable.`;
  };

  const chartMax = Math.max(
    1,
    ...daily.map(row => row[metric])
  );

  const chartPoints = daily.map((row, index) => ({
    x: 55 + index * 710 / Math.max(1, daily.length - 1),
    y: 190 - row[metric] / chartMax * 155,
    row,
  }));

  const path = chartPoints.map((point, index) =>
    `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`
  ).join(" ");

  return (
    <section className="mb-6 min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-blue-700">
            Website intelligence
          </p>
          <h2 className="mt-2 text-2xl font-semibold">Website traffic</h2>
          <p className="mt-2 text-sm text-slate-500">
            Selected public website pages · Vercel Analytics
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" aria-label="Website reporting period">
          {[7, 14, 30].map(days => (
            <button
              key={days}
              onClick={() => setPeriod(days)}
              aria-pressed={period === days}
              className={`rounded-lg px-3 py-2 text-sm ${
                period === days
                  ? "bg-blue-600 text-white"
                  : "border border-slate-200 text-slate-700"
              }`}
            >
              {days} days
            </button>
          ))}
          <button
            onClick={() => setRevision(v => v + 1)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            Refresh
          </button>
        </div>
      </div>

      {loading && (
        <p className="mt-3 text-sm text-slate-500" role="status">
          {report ? "Updating analytics…" : "Loading website analytics…"}
        </p>
      )}

      {failed && (
        <p className="mt-3 text-sm text-amber-700" role="status">
          {report
            ? "Update unavailable. Showing previous results."
            : "Website analytics currently unavailable."}
        </p>
      )}

      {report && (
        <>
          <div className="mt-5 text-sm text-slate-500">
            <p className="font-medium text-slate-700">Last {report.period_days} completed UTC days</p>
            <p className="mt-1">{reportingRange(report.reporting_period ?? report.totals?.query)}</p>
            <p className="mt-1 text-xs">UTC days run from 04:00 to 04:00 in Dubai. Today’s partial UTC day is excluded from this selected period.</p>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Visitors", number(totals?.visitors)],
              ["Page views", number(totals?.pageviews)],
              ["Views per visitor", totals && totals.visitors > 0
                ? (totals.pageviews / totals.visitors).toFixed(2)
                : "—"],
              ["Engagement duration", "Not measured"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-200 p-4">
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-3 break-words text-2xl font-semibold tabular-nums sm:text-3xl">{value}</p>
              </div>
            ))}
          </div>

          {!report.totals && <p className="mt-3 text-sm text-amber-700" role="status">{unavailable("totals", "Selected-period totals")}</p>}
          <p className="mt-3 text-xs text-slate-500">Visitors and page views are provider traffic measures, not marketing tracking sessions, app accounts or attributable customer journeys. Visitor counts across days, pages and sources may overlap; use the period total, not their sum. Engagement duration is not supplied by this provider response.</p>

          <div className="mt-8 rounded-xl border border-slate-200 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">Traffic trend</h3>
              <div className="flex gap-2">
                {(["visitors", "pageviews"] as const).map(value => (
                  <button
                    key={value}
                    onClick={() => setMetric(value)}
                    aria-pressed={metric === value}
                    className={`rounded-lg px-3 py-2 text-sm ${
                      metric === value
                        ? "bg-blue-600 text-white"
                        : "border border-slate-200"
                    }`}
                  >
                    {value === "visitors" ? "Visitors" : "Page views"}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Daily buckets and chart dates are UTC, not Dubai calendar days.</p>
            <p className="mt-1 text-xs text-slate-500 sm:hidden">Scroll the chart horizontally to read each date.</p>

            {report.daily && daily.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
              <svg viewBox="0 0 800 230" className="w-full min-w-[640px]" role="img"
                aria-label={`Daily ${metric} trend, UTC day buckets`}>
                {[0, 0.25, 0.5, 0.75, 1].map(fraction => (
                  <g key={fraction}>
                    <line x1="55" x2="765"
                      y1={190 - fraction * 155}
                      y2={190 - fraction * 155}
                      stroke="#e2e8f0" strokeDasharray="4 4" />
                    <text x="40" y={194 - fraction * 155}
                      textAnchor="end" fill="#64748b" fontSize="12">
                      {Math.round(chartMax * fraction)}
                    </text>
                  </g>
                ))}

                {chartPoints.length > 0 && (
                  <path
                    d={`${path} L ${chartPoints[chartPoints.length - 1].x} 190 L 55 190 Z`}
                    fill="#3b82f6" opacity="0.10"
                  />
                )}

                <path d={path} fill="none" stroke="#2563eb"
                  strokeWidth="2.5" strokeLinejoin="round" />

                {chartPoints.map((point, index) => (
                  <g key={index}>
                    <circle cx={point.x} cy={point.y} r="3" fill="#2563eb">
                      <title>{point.row.timestamp?.slice(0, 10)} UTC: {point.row[metric]}</title>
                    </circle>
                    {(index === 0 || index === daily.length - 1 ||
                      index % Math.ceil(daily.length / 6) === 0) && (
                      <text x={point.x} y="215" textAnchor="middle"
                        fontSize="11" fill="#64748b">
                        {point.row.timestamp?.slice(5, 10)}
                      </text>
                    )}
                  </g>
                ))}
              </svg>
              </div>
            ) : (
              <p className="mt-5 text-sm text-slate-500">
                {report.daily ? "No recorded activity." : unavailable("daily", "Trend data")}
              </p>
            )}
          </div>

          <div className="mt-8 grid gap-6 xl:grid-cols-2">
            <div className="min-w-0 overflow-x-auto rounded-xl border border-slate-200 p-4 sm:p-5">
              <h3 className="text-lg font-semibold">Referring websites</h3>
              <p className="mt-1 text-xs text-slate-500">
                Percentage share of recorded page views
              </p>
              <p className="mt-1 text-xs text-slate-500 sm:hidden">Scroll horizontally for all columns.</p>

              <table className="mt-5 w-full min-w-[300px] text-sm">
                <thead className="text-left text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="pb-3">Source</th>
                    <th className="pb-3 pl-3 text-right">Visitors*</th>
                    <th className="pb-3 pl-3 text-right">Views</th>
                    <th className="pb-3 pl-3 text-right">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.map(row => (
                    <tr key={row.referrerHostname ?? ""} className="border-b border-slate-100">
                      <td className="min-w-[110px] py-4 pr-3 font-medium break-words">
                        {sourceNames[row.referrerHostname ?? ""] ?? row.referrerHostname}
                        {row.referrerHostname && sourceNames[row.referrerHostname] && <span className="mt-1 block text-xs font-normal text-slate-500">{row.referrerHostname}</span>}
                      </td>
                      <td className="pl-3 text-right tabular-nums">{number(row.visitors)}</td>
                      <td className="pl-3 text-right tabular-nums">{number(row.pageviews)}</td>
                      <td className="pl-3 text-right tabular-nums">
                        {totals && totals.pageviews > 0
                          ? `${(100 * row.pageviews / totals.pageviews).toFixed(1)}%`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!sources.length && (
                <p className="mt-4 text-sm text-slate-500">
                  {report.referrals ? "No recorded sources." : unavailable("referrals", "Referrer data")}
                </p>
              )}
              <p className="mt-4 text-xs text-slate-500">
                *Visitor counts across referrers may overlap.
                Unidentified traffic is not necessarily direct traffic.
              </p>
            </div>

            <div className="min-w-0 overflow-x-auto rounded-xl border border-slate-200 p-4 sm:p-5">
              <h3 className="text-lg font-semibold">Most visited pages</h3>
              <p className="mt-1 text-xs text-slate-500 sm:hidden">Scroll horizontally for all columns.</p>

              <table className="mt-5 w-full min-w-[300px] text-sm">
                <thead className="text-left text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="pb-3">Page</th>
                    <th className="pb-3 pl-3 text-right">Visitors</th>
                    <th className="pb-3 pl-3 text-right">Views</th>
                    <th className="pb-3 pl-3 text-right">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {[...pages].sort((a, b) => b.pageviews - a.pageviews).map(row => (
                    <tr key={row.requestPath} className="border-b border-slate-100">
                      <td className="min-w-[110px] py-4 pr-3 font-medium break-words">
                        {pageNames[row.requestPath ?? ""] ?? row.requestPath}
                      </td>
                      <td className="pl-3 text-right tabular-nums">{number(row.visitors)}</td>
                      <td className="pl-3 text-right tabular-nums">{number(row.pageviews)}</td>
                      <td className="pl-3 text-right tabular-nums">
                        {totals && totals.pageviews > 0
                          ? `${(100 * row.pageviews / totals.pageviews).toFixed(1)}%`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!pages.length && (
                <p className="mt-4 text-sm text-slate-500">
                  {report.pages ? "No recorded page views." : unavailable("pages", "Page data")}
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 min-w-0 overflow-x-auto rounded-xl border border-slate-200 p-5">
            <h3 className="text-lg font-semibold">Tagged traffic by UTM source</h3>
            <p className="mt-2 text-xs text-slate-500">
              Provider traffic grouped by recorded UTM source, not individual campaign identities or attributable customer journeys. Untagged traffic is omitted from this breakdown.
            </p>

            {utmSources.filter(row => row.utmSource).length > 0 ? (
              <table className="mt-4 w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="pb-3">UTM source</th>
                    <th className="pb-3 pl-3 text-right">Visitors</th>
                    <th className="pb-3 pl-3 text-right">Views</th>
                  </tr>
                </thead>
                <tbody>
                  {utmSources.filter(row => row.utmSource).map(row => (
                    <tr key={row.utmSource} className="border-t border-slate-100">
                      <td className="py-3 break-all">{row.utmSource}</td>
                      <td className="pl-3 text-right">{number(row.visitors)}</td>
                      <td className="pl-3 text-right">{number(row.pageviews)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                {report.campaigns
                  ? "No tagged UTM-source traffic recorded for this period."
                  : unavailable("campaigns", "UTM-source data")}
              </p>
            )}
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 p-5">
            <h3 className="text-lg font-semibold">Available historical traffic totals</h3>
            {report.lifetime ? <>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><dt className="text-sm text-slate-500">Historical visitors</dt><dd className="mt-2 text-2xl font-semibold tabular-nums">{number(report.lifetime.data.visitors)}</dd></div>
                <div><dt className="text-sm text-slate-500">Historical page views</dt><dd className="mt-2 text-2xl font-semibold tabular-nums">{number(report.lifetime.data.pageviews)}</dd></div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">Provider-returned history range: {reportingRange(report.lifetime.query)}</p>
              <p className="mt-2 text-xs text-slate-500">This is the history currently returned by the provider, not a guaranteed first-visit date or complete lifetime archive. The latest day may be incomplete. It overlaps the selected period; do not add these totals together.</p>
            </> : <p className="mt-3 text-sm text-slate-500">{unavailable("lifetime", "Historical totals and coverage")}</p>}
          </div>

          <p className="mt-5 text-xs text-slate-500">
            Scope: the existing allowlist of public landing, newsletter, consultation,
            webinar, Elite Band, tutorial and transformation pages. Other pages and
            private routes are excluded. Internal visits to included public pages may
            still be counted. Referrer and UTM breakdowns return up to 100 rows.
            Data retrieved: {dubaiTime(report.as_of)} Dubai. Retrieval time is not a guarantee of provider ingestion freshness.
          </p>
        </>
      )}
    </section>
  );
}
