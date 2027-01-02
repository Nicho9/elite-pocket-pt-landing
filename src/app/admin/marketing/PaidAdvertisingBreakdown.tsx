import { useState } from "react";
import {
  type Group,
  human,
  money,
  number,
  type Platform,
  platforms,
  type Selection,
  shortDate,
  type Totals,
} from "../../../lib/marketing/paidAdvertising";

type Props = { group: Group; selection: Selection; change: (patch: Partial<Selection>) => void };
const labels = { campaign: "Campaigns", adset: "Ad sets", ad: "Advertisements" };
const surface = "min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs";
const grid =
  "grid grid-cols-2 gap-x-3 gap-y-3 text-sm tabular-nums sm:grid-cols-4 lg:grid-cols-[minmax(0,2fr)_.9fr_1fr_.9fr_.7fr_1fr_1.45fr_1.12fr_1fr] lg:items-center lg:text-right lg:text-[13px]";
function fields(currency: string) {
  return ["Spend (" + currency + ")", "Impressions", "Net post likes", "Link clicks", "Cost per link click",
    "Campaign goal", "Meta-reported results", "Cost per result"];
}
function headings(title: string, currency: string) {
  return (
    <div className={grid +
      " hidden border-y border-slate-200 bg-slate-50 px-5 py-2.5 font-semibold text-slate-600 lg:grid lg:text-xs"}>
      <span className="text-left">{title}</span>
      {fields(currency).map((k, i) => (
        <span key={k} className={"text-balance " + (i === 5 ? "text-left" : "")}>{k}</span>
      ))}
    </div>
  );
}
function values(t: Totals, currency: string, platform = false) {
  const labels = fields(currency);
  const amount = money(t.spend, currency).replace(currency + " ", "");
  const result = t.result;
  const separate = t.goal && !result && Object.keys(t.outcomes).length > 0;
  const values = [
    amount, number(t.impressions), t.likes == null ? "Not reported" : number(t.likes),
    number(t.links), money(t.costPerLink, currency),
    t.goal ?? (platform ? "By campaign" : "Unmapped"),
    result ? number(result.value) : separate ? "Separate windows" : !t.goal ? "—" : "Not reported",
    money(result?.cost ?? null, currency),
  ];
  return values.map((v, i) => {
    const samples = i === 2 ? t.likeSamples : i === 6 ? result?.observations : null;
    return (
      <span key={labels[i]} className={"min-w-0 wrap-anywhere " + (i === 5 ? "text-left " : "") +
        (v === "Not reported" || v === "—" ? "text-slate-500" : i === 5 ? "text-slate-700" : "font-semibold")}>
        <span className="block text-xs font-normal text-slate-500 lg:sr-only">{labels[i]}</span>
        {v}
        {!!samples && samples < t.samples && (
          <small className="block font-normal text-amber-800">{samples} of {t.samples} days</small>
        )}
      </span>
    );
  });
}
export function displayName(name: string) {
  return name.replace(/^EPPT\s*\|\s*(?:\d{6}\s*\|\s*)?/i, "").replaceAll(" | ", " · ");
}
const title = "text-base font-semibold tracking-tight";
export const connectionLabels = {
  connected: "Connected",
  pending: "Awaiting sync",
  attention: "Access issue",
  delayed: "Sync delayed",
  paused: "Paused",
};
export function PlatformComparison(
  { group: g, available }: { group: Group; available: Platform[] },
) {
  return (
    <section className={surface}>
      <h3 className={title + " p-4 sm:px-5"}>Platform comparison</h3>
      {headings("Platform", g.currency)}
      {(Object.keys(platforms) as Platform[]).map((p) => {
        const source = g.sources.find((s) => s.platform === p);
        return (
          <div key={p} className={grid + " border-b border-slate-100 px-4 py-3 last:border-0 sm:px-5"}>
            <span className="col-span-full flex flex-wrap items-center gap-2 text-left font-semibold lg:col-span-1">
              {platforms[p]}
              {source && (
                <span
                  className={"rounded-full px-2 py-0.5 text-xs font-medium " +
                    (source.connection === "connected"
                      ? "bg-emerald-50 text-emerald-800"
                      : "bg-amber-50 text-amber-800")}
                >
                  {connectionLabels[source.connection]}
                </span>
              )}
            </span>
            {source
              ? values(source.values, g.currency, true)
              : (
                <span className="col-span-full text-left text-xs text-slate-500 lg:col-span-8">
                  {available.includes(p)
                    ? "Reported in a separate currency or timezone"
                    : "Not connected to advertising reports"}
                </span>
              )}
          </div>
        );
      })}
    </section>
  );
}
export default function PaidAdvertisingBreakdown({ group: g, selection: s, change }: Props) {
  const [page, setPage] = useState(0), [filter, setFilter] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const matching = g.entities.filter((e) => filter === "all" || filter === e.platform);
  const measured = matching.filter((e) => e.values.samples);
  const rows = showAll || !measured.length ? matching : measured;
  const pageSize = 8;
  return (
    <section className={surface} id="paid-breakdown">
      <header className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <h3 className={title}>
          {s.ad ? "Ad performance" : labels[g.grain]}{" "}
          {!s.ad && <span className="ml-1 text-sm font-normal text-slate-500">{rows.length}</span>}
        </h3>
        {!!measured.length && measured.length < matching.length && (
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={showAll} onChange={(e) => { setShowAll(e.target.checked); setPage(0); }} />
            Include {matching.length - measured.length} without delivery reports
          </label>
        )}
        {s.platform === "all" && (
          <select
            aria-label="Filter campaigns by platform"
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="all">All platforms</option>
            {Object.entries(platforms).map(([p, name]) => <option key={p} value={p}>{name}</option>)}
          </select>
        )}
      </header>
      {headings(g.grain === "campaign" ? "Campaign" : g.grain === "adset" ? "Ad set" : "Advertisement", g.currency)}
      {!rows.length && (
        <p className="p-5 text-sm text-slate-600">
          {filter !== "all" && !g.sources.some((x) => x.platform === filter)
            ? "This platform is not connected to advertising reports."
            : "No matching records for this period."}
        </p>
      )}
      {rows.slice(page * pageSize, (page + 1) * pageSize).map((e) => {
        const drill = () => change({ platform: e.platform, [g.grain]: e.id });
        return (
          <article key={e.platform + e.id} className="border-b border-slate-200 px-4 py-4 last:border-0 hover:bg-slate-50/70 sm:px-5 lg:py-3">
            <div className={grid}>
              <div className="col-span-full min-w-0 text-left lg:col-span-1">
                {s.ad ? <strong className="wrap-anywhere">{displayName(e.name)}</strong> : (
                  <button
                    type="button"
                    onClick={drill}
                    className="cursor-pointer text-left font-semibold wrap-anywhere text-blue-700 hover:underline"
                    aria-label={"Open " + e.name}
                  >
                    {displayName(e.name)} <span aria-hidden>›</span>
                  </button>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  {platforms[e.platform]}
                  {g.grain === "campaign" && (
                    <span
                      className={"rounded-md px-1.5 py-0.5 font-medium " +
                        (e.status === "ACTIVE" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600")}
                    >
                      {e.status ? human(e.status.toLowerCase()) : "Status unknown"}
                    </span>
                  )}
                </div>
              </div>
              {values(e.values, g.currency)}
            </div>
            <details className="mt-3 text-xs text-slate-600 lg:mt-1">
              <summary className="w-fit cursor-pointer font-medium text-blue-700 hover:underline">Details</summary>
              <div className="mt-2 rounded-lg bg-slate-50 p-3">
                <p className="mb-2 font-semibold wrap-anywhere">{e.name}</p>
                {e.values.result && <p className="mb-2">{e.values.result.basis}</p>}
                {!e.values.result && Object.entries(e.values.outcomes).map(([key, r]) => (
                  <p key={key} className="mb-2">
                    {e.values.goal ?? r.name} · {number(r.value)} · {r.basis} · {r.observations} of {e.values.samples} days
                  </p>
                ))}
                {e.objective && (
                  <p className="mb-2">
                    Meta objective · {human(e.objective.toLowerCase().replace(/^outcome_/, ""))}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  <span>
                    All clicks <b>{number(e.values.clicks)}</b>
                  </span>
                  <span>
                    Landing page views <b>{number(e.values.visits)}</b>
                  </span>
                  <span>
                    CPM <b>{money(e.values.cpm, g.currency)}</b>
                  </span>
                  <span>
                    CPC (all clicks) <b>{money(e.values.cpc, g.currency)}</b>
                  </span>
                  <span>
                    CTR (all clicks) <b>{number(e.values.ctr)}{e.values.ctr != null ? "%" : ""}</b>
                  </span>
                  {e.engagement.map((a) => (
                    <span key={a.name}>
                      {a.name} <b>{number(a.value)}</b>
                      {a.observations < e.values.samples && " · " + a.observations + " of " + e.values.samples + " days"}
                    </span>
                  ))}
                </div>
                {e.audience.length
                  ? (
                    <div className="mt-3 max-h-52 overflow-y-auto">
                      <table className="w-full text-right tabular-nums">
                        <thead className="sticky top-0 bg-slate-100">
                          <tr>
                            <th className="p-2 text-left">Date</th>
                            <th>Reach</th>
                            <th>Frequency</th>
                          </tr>
                        </thead>
                        <tbody>
                          {e.audience.map((a) => (
                            <tr key={a.day} className="border-t border-slate-200">
                              <td className="p-2 text-left">{shortDate(a.day, true)}</td>
                              <td>{number(a.reach)}</td>
                              <td>{number(a.frequency)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                  : <p>No delivery measurements reported for this period.</p>}
              </div>
            </details>
          </article>
        );
      })}
      {rows.length > pageSize && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
          <button
            disabled={!page}
            className="cursor-pointer text-blue-700 disabled:text-slate-400"
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          {page + 1} / {Math.ceil(rows.length / pageSize)}
          <button
            disabled={(page + 1) * pageSize >= rows.length}
            className="cursor-pointer text-blue-700 disabled:text-slate-400"
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
