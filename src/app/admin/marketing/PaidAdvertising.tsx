"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  type Group,
  money,
  noDrill,
  number,
  periods,
  platforms,
  queryFor,
  type Report,
  type Selection,
  selection,
  shortDate,
  validDates,
} from "../../../lib/marketing/paidAdvertising";
import PaidAdvertisingTrends from "./PaidAdvertisingTrends";
import PaidAdvertisingBreakdown, { connectionLabels, PlatformComparison } from "./PaidAdvertisingBreakdown";

const button =
  "min-h-10 cursor-pointer rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 shadow-xs hover:border-blue-400 focus-visible:outline-blue-600";
const icons = {
  refresh: "M20 11a8 8 0 1 0-2 6 M20 4v7h-7",
  all: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  meta: "M12 11C9 6 8 5 6 5C2 5 0 18 4 18C9 18 13 5 17 5C22 5 24 18 20 18C17 18 15 16 12 11",
  apple: "M19 8c-4-3-5-1-7-1S8 5 5 8c-4 5 2 14 4 13q3-1 6 0 3 1 5-5Q14 12 19 8ZM12 5q0-3 4-4Q16 4 12 5",
  google: "M8 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M3 16l7-12a3 3 0 0 1 5 0l7 12a3 3 0 0 1-5 3L10 6 M8 18l4-7",
  spend: "M20 8H5a2 2 0 0 1 0-4h12v4M3 6v12a2 2 0 0 0 2 2h15V8M20 12h-6v4h6",
  active: "M3 11l14-6v13L3 13z M6 15l2 6h3l-2-6 M21 10v4",
  views: "M2 12Q12-4 22 12Q12 28 2 12 M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
  result: "M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12l9-9m-5 1v4h4",
};
function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-[18px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}
type Change = (patch: Partial<Selection>) => void;
function Dates({ s, change }: { s: Selection; change: Change }) {
  const [custom, setCustom] = useState(s.period === "custom");
  const [from, setFrom] = useState(s.from), [to, setTo] = useState(s.to);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <select
        className={button}
        aria-label="Reporting period"
        value={custom ? "custom" : s.period}
        onChange={(e) => {
          const period = e.target.value as Selection["period"];
          setCustom(period === "custom");
          if (period !== "custom") change({ period, from: "", to: "" });
        }}
      >
        {(["today", "yesterday", "7", "30", "month", "previous", "custom"] as const).map((k) => (
          <option key={k} value={k}>{periods[k]}</option>
        ))}
      </select>
      {custom && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (validDates(from, to)) change({ period: "custom", from, to });
          }}
          className="flex flex-wrap items-end gap-2 text-xs"
        >
          <label>
            From<input
              className={button + " block max-w-40 px-1"}
              type="date"
              required
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            To<input
              className={button + " block max-w-40 px-1"}
              type="date"
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <button disabled={!validDates(from, to)} className={button + " disabled:opacity-50"}>Apply</button>
          {from && to && !validDates(from, to) && <span role="alert">Choose up to 366 days in date order.</span>}
        </form>
      )}
    </div>
  );
}
function Controls({ s, change, refresh }: { s: Selection; change: Change; refresh: () => void }) {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-[.16em] text-blue-700 uppercase">Marketing</p>
          <h2 id="paid-title" className="mt-0.5 text-2xl font-semibold tracking-tight sm:text-3xl">Paid advertising</h2>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Dates key={s.period + s.from + s.to} s={s} change={change} />
          <button className={button + " inline-flex items-center gap-2"} onClick={refresh}>
            <Icon name="refresh" />Refresh
          </button>
        </div>
      </header>
      <div
        role="group"
        aria-label="Advertising platforms"
        className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs sm:flex"
      >
        {(["all", "meta", "apple", "google"] as const).map((p) => (
          <button
            key={p}
            aria-pressed={p === s.platform}
            onClick={() => change({ platform: p, ...noDrill })}
            className={"flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-1 text-sm font-semibold " +
              (p === s.platform ? "bg-blue-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50")}
          >
            <Icon name={p} />
            {p === "all" ? "All Platforms" : platforms[p]}
          </button>
        ))}
      </div>
    </>
  );
}
function Summary(
  { group: g, s, change, available }: {
    group: Group;
    available: Report["connectedSources"];
    s: Selection;
    change: Change;
  },
) {
  const [key, setKey] = useState("");
  const t = g.values;
  const options = Object.entries(t.outcomes).sort(([, a], [, b]) =>
    Number(b.basis.startsWith("Reported")) - Number(a.basis.startsWith("Reported")) ||
    b.observations - a.observations || a.name.localeCompare(b.name)
  );
  const resultKey = Object.hasOwn(t.outcomes, key) ? key : options[0]?.[0] ?? "";
  const result = t.outcomes[resultKey];
  const duplicateNames = new Set<string>(), names = new Set<string>();
  for (const [, r] of options) {
    if (names.has(r.name)) duplicateNames.add(r.name);
    names.add(r.name);
  }
  const stats = [
    ["spend", "Total spend", money(t.spend, g.currency)],
    ["active", s.campaign ? "Active across account" : "Active campaigns", number(g.active)],
    ["views", "Impressions", number(t.impressions)],
    ["result", result?.name ?? "Reported results", number(result?.value)],
  ] as const;
  const other = [
    ["All clicks", number(t.clicks)],
    ["Link clicks", number(t.links)],
    ["Landing page views", number(t.visits)],
    ["Cost per result", money(result?.cost, g.currency)],
  ];
  const path = g.sources[0].path;
  const updating = g.sources.some((p) => p.partial);
  return (
    <>
      {s.campaign && (
        <nav
          aria-label="Advertising drill-down"
          className="flex flex-wrap items-center gap-2 rounded-xl bg-blue-50 px-3 py-2 text-sm font-medium text-blue-800"
        >
          <button className="cursor-pointer underline" onClick={() => change(noDrill)}>Campaigns</button>
          <span>›</span>
          <button className="cursor-pointer wrap-anywhere underline" onClick={() => change({ adset: "", ad: "" })}>
            {path[0] || "Selected campaign"}
          </button>
          {s.adset && (
            <>
              <span>›</span>
              <button className="cursor-pointer wrap-anywhere underline" onClick={() => change({ ad: "" })}>
                {path[1] || "Selected ad set"}
              </button>
            </>
          )}
          <span>›</span>
          <span className="wrap-anywhere">
            {s.ad ? (path[2] || "Selected advertisement") : s.adset ? "Advertisements" : "Ad sets"}
          </span>
        </nav>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5 text-xs text-slate-600">
          {g.sources.map((p) => (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1" key={p.platform}>
              <span
                className={"inline-flex items-center gap-1.5 font-semibold " +
                  (p.connection === "connected" ? "text-emerald-700" : "text-amber-800")}
              >
                <i className="size-2 rounded-full bg-current" />
                {platforms[p.platform]} · {connectionLabels[p.connection]}
              </span>
              <span className={p.freshness === "stale" ? "font-semibold text-amber-800" : ""}>
                {p.freshness === "stale" ? "Stale · " : p.freshness === "fresh" ? "Up to date · " : ""}
                {p.completed && p.timezone
                  ? "Last sync " +
                    new Date(p.completed).toLocaleString("en-GB", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: p.timezone,
                    })
                  : "No completed sync"}
              </span>
            </div>
          ))}
          <p>
            {g.from && g.to
              ? shortDate(g.from, true) + (g.from === g.to ? "" : " – " + shortDate(g.to, true))
              : "Reporting dates unavailable"} · {g.timezone || "Timezone unavailable"}
            {g.to && g.to === g.today ? " · Today is provisional" : ""}
          </p>
        </div>
        {options.length > 0 && (
          <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
            Result category<select
              aria-label="Result category"
              className={button + " min-w-36 max-w-full sm:max-w-80"}
              value={resultKey}
              onChange={(e) => setKey(e.target.value)}
            >
              {options.map(([k, r]) => (
                <option key={k} value={k}>{r.name}{duplicateNames.has(r.name) ? " · " + r.basis : ""}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {updating && (
        <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Partial coverage. Figures reflect available observations while reporting catches up.
        </p>
      )}
      {!t.samples && (
        <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
          No delivery measurements reported for the selected period.{g.active !== null &&
            " Active campaigns now · " + number(g.active)}
        </p>
      )}
      {t.samples > 0 && (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
            {stats.map(([icon, label, value], i) => (
              <div
                key={icon}
                className={"min-w-0 rounded-2xl border p-3 shadow-xs sm:p-4 " + (i
                  ? "border-slate-200 bg-white"
                  : "border-blue-800 bg-gradient-to-br from-blue-700 to-blue-900 text-white")}
              >
                <div
                  className={"flex items-center justify-between gap-1 text-xs font-medium sm:text-sm " +
                    (i ? "text-slate-600" : "text-blue-100")}
                >
                  <span className="wrap-anywhere">{label}</span>
                  <span
                    className={"hidden rounded-lg p-1.5 sm:inline-block " +
                      (i ? "bg-blue-50 text-blue-700" : "bg-white/15")}
                  >
                    <Icon name={icon} />
                  </span>
                </div>
                <div className="mt-1 text-[clamp(1.05rem,4.3vw,1.65rem)] font-semibold tracking-tight wrap-anywhere tabular-nums">
                  {value}
                </div>
                <div className={"mt-2.5 border-t pt-2.5 " + (i ? "border-slate-100" : "border-white/20")}>
                  <div className={"text-xs " + (i ? "text-slate-500" : "text-blue-100")}>{other[i][0]}</div>
                  <div className="mt-1 text-base font-semibold wrap-anywhere tabular-nums">{other[i][1]}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="grid items-stretch gap-3 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
            <PaidAdvertisingTrends group={g} resultKey={resultKey} />
            <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
              <h3 className="font-semibold tracking-tight">Delivery &amp; cost</h3>
              <dl className="mt-2 flex-1 divide-y divide-slate-100 text-sm">
                {[
                  ["CPM", money(t.cpm, g.currency)],
                  ["CPC", money(t.cpc, g.currency)],
                  ["CTR", number(t.ctr) + (t.ctr === null ? "" : "%")],
                  ["Reach", t.samples > 1 ? "By day" : number(t.reach)],
                  ["Frequency", t.samples > 1 ? "By day" : number(t.frequency)],
                ].map(([name, value]) => (
                  <div key={name} className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-slate-600">{name}</dt>
                    <dd className="font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                See daily reach and frequency in{" "}
                <a href="#paid-breakdown" className="text-blue-700 underline">row details</a>. Audiences can overlap.
              </p>
            </section>
          </div>
        </>
      )}
      {s.platform === "all" && <PlatformComparison group={g} available={available} resultKey={resultKey} />}
      <PaidAdvertisingBreakdown group={g} resultKey={resultKey} selection={s} change={change} />
      <footer className="space-y-1 text-xs leading-relaxed text-slate-600">
        {result && (
          <p>
            <b>{result.name}</b> · {result.basis} · Reported in {result.observations} of {t.samples}{" "}
            daily records. Costs are weighted by matching results.
          </p>
        )}
        <p>
          Results are platform-reported events. They do not confirm a paying customer. Active campaigns reflect the
          latest account inventory.
        </p>
        <p>
          CPM uses 1,000 impressions. CPC and CTR use all clicks. A dash means unavailable. Missing days are gaps in the
          chart.
        </p>
        {t.unsupported.length > 0 && (
          <p>Unsupported by the provider · {t.unsupported.map((k) => k.replaceAll("_", " ")).join(", ")}</p>
        )}
      </footer>
    </>
  );
}

const defaults: Selection = { platform: "all", period: "30", from: "", to: "", ...noDrill };
export default function PaidAdvertising({ getToken }: { getToken: () => Promise<string> }) {
  const url = useSearchParams();
  const params = new URLSearchParams();
  for (const key of Object.keys(defaults)) {
    const value = url.get("paid_" + key);
    if (value) params.set(key, value);
  }
  const s = selection(params) ?? defaults;
  const query = queryFor(s);
  const [revision, refresh] = useState(0);
  const [groupIndex, choose] = useState(0);
  const [response, setResponse] = useState<{ query: string; revision: number; data?: Report; error?: string }>();
  function change(patch: Partial<Selection>) {
    const next = new URL(window.location.href);
    for (const [k, v] of Object.entries({ ...s, ...patch })) {
      if (v === defaults[k as keyof Selection]) next.searchParams.delete("paid_" + k);
      else next.searchParams.set("paid_" + k, v);
    }
    window.history.pushState(null, "", next);
    if ("campaign" in patch || "adset" in patch || "ad" in patch) {
      document.getElementById("paid-title")?.scrollIntoView({ block: "nearest" });
    }
    choose(0);
  }
  useEffect(() => {
    const ctrl = new AbortController();
    async function load() {
      try {
        const token = await getToken();
        const r = await fetch("/api/admin/marketing/advertising?" + query, {
          headers: { Authorization: "Bearer " + token },
          signal: ctrl.signal,
          cache: "no-store",
        });
        if (!r.ok) {
          const error = r.status === 413
            ? "Too many records. Select a shorter period."
            : r.status === 400
            ? "Check the reporting dates. Future dates are unavailable."
            : [401, 403].includes(r.status)
            ? "An administrator session is required."
            : "Advertising data is temporarily unavailable.";
          if (!ctrl.signal.aborted) setResponse({ query, revision, error });
          return;
        }
        const data = await r.json();
        if (data.version !== 1 || !Array.isArray(data.groups)) throw Error();
        if (!ctrl.signal.aborted) setResponse({ query, revision, data });
      } catch {
        if (!ctrl.signal.aborted) setResponse({ query, revision, error: "Unable to load advertising data." });
      }
    }
    void load();
    return () => ctrl.abort();
  }, [query, getToken, revision]);
  const current = response?.query === query && response.revision === revision ? response : null;
  const groups = current?.data?.groups ?? [], g = groups[groupIndex] ?? groups[0];
  return (
    <section aria-labelledby="paid-title" className="space-y-4 pb-8 font-sans text-slate-900 [color-scheme:light]">
      <Controls s={s} change={change} refresh={() => refresh((n) => n + 1)} />
      {!current
        ? (
          <div role="status" className="rounded-xl bg-white p-6 text-sm text-slate-600">
            Loading advertising report…
          </div>
        )
        : current.error
        ? (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            {current.error}{" "}
            <button className="ml-1 cursor-pointer font-semibold underline" onClick={() => refresh((n) => n + 1)}>
              Try again
            </button>
          </div>
        )
        : !g
        ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h3 className="font-semibold">
              {s.platform === "all" ? "Advertising" : platforms[s.platform]} · Not connected
            </h3>
            <p className="mt-2 text-sm text-slate-500">No reporting connection is configured for this platform.</p>
          </div>
        )
        : (
          <>
            {groups.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {groups.map((item, i) => (
                  <button
                    key={i}
                    aria-pressed={g === item}
                    className={button + " aria-pressed:border-blue-500 aria-pressed:text-blue-700"}
                    onClick={() => choose(i)}
                  >
                    {money(item.values.spend, item.currency)} · {item.timezone}
                  </button>
                ))}
              </div>
            )}
            <Summary
              key={query + groupIndex}
              group={g}
              s={s}
              available={current.data!.connectedSources}
              change={change}
            />
          </>
        )}
    </section>
  );
}
