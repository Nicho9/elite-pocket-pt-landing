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

type Props = { group: Group; resultKey: string; selection: Selection; change: (patch: Partial<Selection>) => void };
const labels = { campaign: "Campaigns", adset: "Ad sets", ad: "Advertisements" };
const surface = "min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs";
const grid =
  "grid grid-cols-2 gap-x-3 gap-y-2 text-sm tabular-nums sm:grid-cols-4 lg:grid-cols-[minmax(0,2fr)_1.12fr_1fr_.75fr_.75fr_1.1fr] lg:items-center lg:text-right";
const fields = ["Spend", "Impressions", "Clicks", "Results", "Cost / result"];
function headings(title: string) {
  return (
    <div
      className={grid +
        " hidden border-y border-slate-100 bg-slate-50 px-5 py-2.5 text-xs font-medium text-slate-600 lg:grid"}
    >
      <span className="text-left">{title}</span>
      {fields.map((k) => <span key={k}>{k}</span>)}
    </div>
  );
}
function values(t: Totals, currency: string, key: string) {
  const r = t.outcomes[key];
  return [money(t.spend, currency), number(t.impressions), number(t.clicks), number(r?.value), money(r?.cost, currency)]
    .map((v, i) => (
      <span key={i} className={"min-w-0 wrap-anywhere " + (i === 0 ? "font-semibold" : "")}>
        <span className="block text-xs font-normal text-slate-500 lg:hidden">{fields[i]}</span>
        {v}
      </span>
    ));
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
  { group: g, resultKey, available }: { group: Group; resultKey: string; available: Platform[] },
) {
  return (
    <section className={surface}>
      <h3 className={title + " p-4 sm:px-5"}>Platform comparison</h3>
      {headings("Platform")}
      {(Object.keys(platforms) as Platform[]).map((p) => {
        const source = g.sources.find((s) => s.platform === p);
        return (
          <div key={p} className={grid + " border-b border-slate-100 px-4 py-3 last:border-0 sm:px-5"}>
            <span className="col-span-full flex items-center gap-2 text-left font-semibold lg:col-span-1">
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
              ? values(source.values, g.currency, resultKey)
              : (
                <span className="col-span-full text-left text-xs text-slate-500 lg:col-span-5">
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
export default function PaidAdvertisingBreakdown({ group: g, resultKey, selection: s, change }: Props) {
  const [page, setPage] = useState(0), [filter, setFilter] = useState("all");
  const rows = g.entities.filter((e) => filter === "all" || filter === e.platform);
  const pageSize = 8;
  return (
    <section className={surface} id="paid-breakdown">
      <header className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <h3 className={title}>
          {s.ad ? "Ad performance" : labels[g.grain]}{" "}
          <span className="ml-1 text-sm font-normal text-slate-500">{rows.length}</span>
        </h3>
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
      {headings(g.grain === "campaign" ? "Campaign" : g.grain === "adset" ? "Ad set" : "Advertisement")}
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
          <article key={e.platform + e.id} className="border-b border-slate-100 px-4 py-4 last:border-0 sm:px-5">
            <div className={grid}>
              <div className="col-span-full min-w-0 text-left lg:col-span-1">
                {s.ad ? <strong className="wrap-anywhere">{e.name}</strong> : (
                  <button
                    type="button"
                    onClick={drill}
                    className="cursor-pointer text-left font-semibold wrap-anywhere text-blue-700 hover:underline"
                    aria-label={"Open " + e.name}
                  >
                    {e.name} <span aria-hidden>›</span>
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
              {values(e.values, g.currency, resultKey)}
            </div>
            <details className="mt-2 text-xs text-slate-600">
              <summary className="w-fit cursor-pointer font-medium hover:text-blue-700">
                Details and daily reach
              </summary>
              <div className="mt-2 rounded-lg bg-slate-50 p-3">
                {e.objective && (
                  <p className="mb-2">
                    Campaign objective · {human(e.objective.toLowerCase().replace(/^outcome_/, ""))}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  <span>
                    Link clicks <b>{number(e.values.links)}</b>
                  </span>
                  <span>
                    Landing page views <b>{number(e.values.visits)}</b>
                  </span>
                  <span>
                    CPM <b>{money(e.values.cpm, g.currency)}</b>
                  </span>
                  <span>
                    CPC <b>{money(e.values.cpc, g.currency)}</b>
                  </span>
                  <span>
                    CTR <b>{number(e.values.ctr)}{e.values.ctr != null ? "%" : ""}</b>
                  </span>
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
