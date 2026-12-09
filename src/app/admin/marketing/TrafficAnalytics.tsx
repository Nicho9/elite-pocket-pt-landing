"use client";

import { useEffect, useState } from "react";
import styles from "../_components/Management.module.css";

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
};

const number = (value?: number) =>
  value == null ? "—" : value.toLocaleString("en-GB");

const sourceNames: Record<string, string> = {
  "": "Direct / unidentified",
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
    setLoading(true);
    setFailed(false);

    async function load() {
      try {
        const token = await getToken();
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
  const daily = report?.daily?.data ?? [];
  const referrals = report?.referrals?.data ?? [];
  const pages = report?.pages?.data ?? [];
  const campaigns = report?.campaigns?.data ?? [];

  const grouped = new Map<string, TrafficRow>();

  for (const row of referrals) {
    const host = row.referrerHostname ?? "";
    const label = sourceNames[host] ?? host;
    const previous = grouped.get(label);

    grouped.set(label, {
      visitors: (previous?.visitors ?? 0) + row.visitors,
      pageviews: (previous?.pageviews ?? 0) + row.pageviews,
    });
  }

  const sources = Array.from(grouped.entries())
    .sort((a, b) => b[1].pageviews - a[1].pageviews);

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
    <section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-blue-700">
            Website intelligence
          </p>
          <h2 className="mt-2 text-2xl font-semibold">Traffic & acquisition</h2>
          <p className="mt-2 text-sm text-slate-500">
            Public website activity from Vercel Analytics
          </p>
        </div>

        <div className="flex items-center gap-2">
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
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Visitors", number(totals?.visitors)],
              ["Page views", number(totals?.pageviews)],
              ["Views per visitor", totals && totals.visitors > 0
                ? (totals.pageviews / totals.visitors).toFixed(2)
                : "—"],
              ["Average engagement time", "Not measured"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-200 p-4">
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-3 text-3xl font-semibold tabular-nums">{value}</p>
              </div>
            ))}
          </div>

          <p className="mt-3 text-xs text-slate-500">
            {report.totals?.query.since.slice(0, 10)} to {report.totals?.query.until.slice(0, 10)} UTC.
            Current day may be incomplete.
          </p>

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

            {report.daily && daily.length > 0 ? (
              <svg viewBox="0 0 800 230" className="mt-4 w-full" role="img"
                aria-label={`Daily ${metric} trend`}>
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
                      <title>{point.row.timestamp?.slice(0, 10)}: {point.row[metric]}</title>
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
            ) : (
              <p className="mt-5 text-sm text-slate-500">
                {report.daily ? "No recorded activity." : "Trend data unavailable."}
              </p>
            )}
          </div>

          <div className="mt-8 grid gap-6 xl:grid-cols-2">
            <div className="overflow-x-auto rounded-xl border border-slate-200 p-5">
              <h3 className="text-lg font-semibold">Traffic sources</h3>
              <p className="mt-1 text-xs text-slate-500">
                Percentage share of recorded page views
              </p>

              <table className="mt-5 w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="pb-3">Source</th>
                    <th className="pb-3 text-right">Visitors*</th>
                    <th className="pb-3 text-right">Views</th>
                    <th className="pb-3 text-right">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.map(([name, row]) => (
                    <tr key={name} className="border-b border-slate-100">
                      <td className="py-4 pr-3 font-medium">{name}</td>
                      <td className="text-right tabular-nums">{number(row.visitors)}</td>
                      <td className="text-right tabular-nums">{number(row.pageviews)}</td>
                      <td className="text-right tabular-nums">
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
                  {report.referrals ? "No recorded sources." : "Source data unavailable."}
                </p>
              )}
              <p className="mt-4 text-xs text-slate-500">
                *Visitor counts across referrers may overlap.
                Unidentified traffic is not necessarily direct traffic.
              </p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 p-5">
              <h3 className="text-lg font-semibold">Most visited pages</h3>

              <table className="mt-5 w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="pb-3">Page</th>
                    <th className="pb-3 text-right">Visitors</th>
                    <th className="pb-3 text-right">Views</th>
                    <th className="pb-3 text-right">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {[...pages].sort((a, b) => b.pageviews - a.pageviews).map(row => (
                    <tr key={row.requestPath} className="border-b border-slate-100">
                      <td className="py-4 pr-3 font-medium">
                        {pageNames[row.requestPath ?? ""] ?? row.requestPath}
                      </td>
                      <td className="text-right tabular-nums">{number(row.visitors)}</td>
                      <td className="text-right tabular-nums">{number(row.pageviews)}</td>
                      <td className="text-right tabular-nums">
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
                  {report.pages ? "No recorded page views." : "Page data unavailable."}
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 p-5">
            <h3 className="text-lg font-semibold">Campaign traffic</h3>
            <p className="mt-2 text-xs text-slate-500">
              Website visits grouped by recorded UTM source.
            </p>

            {campaigns.filter(row => row.utmSource).length > 0 ? (
              <table className="mt-4 w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="pb-3">Campaign source</th>
                    <th className="pb-3 text-right">Visitors</th>
                    <th className="pb-3 text-right">Views</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.filter(row => row.utmSource).map(row => (
                    <tr key={row.utmSource} className="border-t border-slate-100">
                      <td className="py-3">{row.utmSource}</td>
                      <td className="text-right">{number(row.visitors)}</td>
                      <td className="text-right">{number(row.pageviews)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                {report.campaigns
                  ? "No tagged campaign traffic recorded for this period."
                  : "Campaign traffic data unavailable."}
              </p>
            )}
          </div>

          <p className="mt-5 text-xs text-slate-500">
            Private routes are excluded. Internal visits to public pages may
            still be included. Detailed analytics are limited to the latest
            31 days by the current Vercel plan.
          </p>
        </>
      )}
    </section>
  );
}
