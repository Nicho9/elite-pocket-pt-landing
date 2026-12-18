"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { count, presentEvidence, prose, submitted } from "../../../lib/marketing/recommendationPresentation";

const statuses = ["New", "Reviewed", "Accepted", "Dismissed"] as const;
const priorities = ["High", "Medium", "Low"] as const;
type Status = typeof statuses[number];
type Priority = typeof priorities[number];
type Cursor = { before: string; before_id: string } | null;
type Totals = Record<string, unknown>;
type Recommendation = {
  id: string; created_at: string; review_status: Status; review_version: number;
  payload: { title: string; recommendation: string; commercial_rationale: string; proposed_action: string;
    priority: Priority; success_measurement: string };
  evidence_snapshot: unknown[];
};
type Token = () => Promise<string>;

const endpoint = "/api/admin/marketing/recommendations";
const accessError = "Administrator access is required. Sign in again to review recommendations.";
const button = "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold transition disabled:cursor-default disabled:opacity-50";
const secondary = button + " border-slate-300 bg-white text-slate-700 shadow-xs hover:bg-slate-50";
const field = "min-h-10 min-w-0 w-full cursor-pointer rounded-lg border bg-white px-2 text-sm font-medium sm:w-auto";
const activeField = " border-blue-500 text-blue-800 ring-1 ring-blue-100";
const priorityColours = {
  High: "bg-rose-50 text-rose-800", Medium: "bg-amber-50 text-amber-900", Low: "bg-sky-50 text-sky-800",
};
const statusColours = {
  New: "bg-blue-50 text-blue-700", Reviewed: "bg-violet-50 text-violet-700",
  Accepted: "bg-emerald-50 text-emerald-800", Dismissed: "bg-slate-100 text-slate-600",
};
const icons = {
  Total: "M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1",
  New: "M3 13l3-9h12l3 9v7H3z M3 13h5l2 3h4l2-3h5",
  Reviewed: "M2 12 Q12 -3 22 12 Q12 27 2 12Z M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
  Accepted: "M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0 M7.5 12l3 3 6-6",
  Dismissed: "M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0 M8 12h8",
  check: "M4 12l5 5L20 6", close: "M6 6l12 12M18 6L6 18",
  refresh: "M3 11a9 9 0 0 1 15-5l2 2m0-5v5h-5 M21 13a9 9 0 0 1-15 5l-2-2m0 5v-5h5",
  evidence: "M3 3v18h18 M8 16v-4m5 4V6m5 10V9", down: "M6 9l6 6 6-6",
  reason: "M3 17l6-6 4 4 8-9m-6 0h6v6", action: "M4 12h16m-7-7 7 7-7 7",
  goal: "M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0 M17 12a5 5 0 1 1-10 0a5 5 0 1 1 10 0 M12 12h.01",
};
function Icon({ name, className = "size-4" }: { name: keyof typeof icons; className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={className}
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}

function prepare(item: Recommendation) {
  const payload = item.payload;
  if (!statuses.includes(item.review_status) || !priorities.includes(payload.priority) || !item.id ||
      !Number.isSafeInteger(item.review_version) || item.review_version < 1) throw new Error();
  return {
    id: item.id, version: item.review_version, status: item.review_status, priority: payload.priority,
    date: submitted(item.created_at), title: prose(payload.title, "Marketing recommendation"),
    summary: prose(payload.recommendation, "Summary unavailable."),
    rationale: prose(payload.commercial_rationale, "Rationale unavailable."),
    action: prose(payload.proposed_action, "Proposed action unavailable."),
    measurement: prose(payload.success_measurement, "Success measure unavailable."),
    metrics: Array.isArray(item.evidence_snapshot) ? item.evidence_snapshot.map(presentEvidence) : [],
  };
}
type Card = ReturnType<typeof prepare>;
const decisions = { Accepted: "Accept", Dismissed: "Dismiss", Reviewed: "Mark reviewed", New: "Mark as new" };

function concise(value: string, limit: number) {
  if (value.length <= limit) return value;
  const cut = value.lastIndexOf(" ", limit);
  const end = cut > limit / 2 ? cut : limit;
  return <details className="group">
    <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
      <span className="group-open:hidden">{value.slice(0, end)}… <span className="font-medium text-blue-700">Read more</span></span>
      <span className="hidden group-open:inline">{value} <span className="font-medium text-blue-700">Show less</span></span>
    </summary>
  </details>;
}

export default function MarketingDirectorRecommendations({ getToken }: { getToken: Token }) {
  const [filter, setFilter] = useState<Status | "">("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [totals, setTotals] = useState<Totals | null>(null);
  const [items, setItems] = useState<Card[]>([]);
  const [next, setNext] = useState<Cursor>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState("");
  const [failed, setFailed] = useState<{ id: string; conflict: boolean } | null>(null);
  const pending = useRef(new Map<string, { status: Status; version: number; requestId: string }>());
  const controller = useRef<AbortController | null>(null);

  const clearList = useCallback(() => {
    setItems([]); setNext(null); setFailed(null);
  }, []);
  function changeFilters(status: Status | "", level: Priority | "") {
    if (status === filter && level === priority) return;
    controller.current?.abort();
    clearList(); setError(""); setNotice(""); setBusy(true);
    setFilter(status); setPriority(level);
  }
  const denyAccess = useCallback(() => {
    clearList(); setTotals(null); setNotice(""); setError(accessError);
    pending.current.clear();
  }, [clearList]);

  const load = useCallback((cursor: Cursor = null) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    return getToken().then(async token => {
      if (current.signal.aborted) return;
      const params = new URLSearchParams({ ...(filter && { status: filter }), ...(priority && { priority }), ...cursor });
      const response = await fetch(`${endpoint}?${params}`, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
        signal: AbortSignal.any([current.signal, AbortSignal.timeout(15000)]),
      });
      if (current.signal.aborted) return;
      if (response.status === 401 || response.status === 403) return denyAccess();
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (current.signal.aborted) return;
      if (body.schema_version !== 2 || !Array.isArray(body.items)) throw new Error();
      const page: Card[] = body.items.map(prepare);
      setItems(previous => cursor ? [...previous, ...page.filter(i => !previous.some(p => p.id === i.id))] : page);
      setNext(body.next ?? null);
      setTotals(body.totals ?? null);
      if (!cursor) setFailed(null);
    }).catch(() => {
      if (!current.signal.aborted) {
        if (!cursor) { clearList(); setTotals(null); }
        setError(cursor ? "More recommendations could not be loaded." : "Recommendations could not be loaded.");
      }
    }).finally(() => {
      if (!current.signal.aborted) setBusy(false);
    });
  }, [filter, priority, getToken, clearList, denyAccess]);

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);

  function requestPage(cursor: Cursor = null) {
    setBusy(true); setError(""); setNotice("");
    void load(cursor);
  }

  async function save(item: Card, status: Status) {
    if (busy || saving || item.status === status) return;
    const signal = controller.current?.signal;
    setSaving(item.id); setFailed(null); setNotice("");
    try {
      // Reuse the key only for a retry of the same decision against the same version.
      const previous = pending.current.get(item.id);
      const requestId = previous?.status === status && previous.version === item.version ? previous.requestId : crypto.randomUUID();
      pending.current.set(item.id, { status, version: item.version, requestId });
      const token = await getToken();
      if (signal?.aborted) return;
      const response = await fetch(endpoint, {
        method: "PATCH", cache: "no-store", signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status, expected_version: item.version, request_id: requestId }),
      });
      if (signal?.aborted) return;
      if (response.status === 401 || response.status === 403) return denyAccess();
      if (response.status === 409) return setFailed({ id: item.id, conflict: true });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (signal?.aborted) return;
      if (result.id !== item.id || result.review_status !== status || result.review_version !== item.version + 1 ||
          result.executes_actions !== false) throw new Error();
      pending.current.delete(item.id);
      setNotice(`Review saved as ${status}. No marketing action was taken.`);
      clearList(); setTotals(null); setBusy(true); setError("");
      void load();
    } catch {
      if (!signal?.aborted) setFailed({ id: item.id, conflict: false });
    } finally {
      setSaving("");
    }
  }

  const latest = submitted(totals?.latest_recommendation_at);
  const filtered = filter || priority;
  const matching = filter && priority ? "—" : count(totals?.[filtered.toLowerCase() || "total"]);
  const refresh = () => requestPage();
  return <section aria-labelledby="director-heading" className="space-y-4 font-sans text-slate-950 [overflow-wrap:anywhere]">
    <header className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
      <div>
        <p className="text-xs font-bold tracking-[.14em] text-blue-700 uppercase">Marketing Director</p>
        <h2 id="director-heading" className="mt-1 text-[clamp(1.15rem,5vw,1.875rem)] leading-tight font-semibold tracking-tight">Recommendations</h2>
      </div>
      <button type="button" className={secondary + " justify-self-end"} disabled={busy || !!saving} onClick={refresh}>
        <Icon name="refresh" />Refresh
      </button>
      <p className="col-span-full text-sm text-slate-600 lg:col-span-1">Review each proposal. Accepting only records your decision. Nothing runs automatically.</p>
      {latest && <p className="col-span-full text-xs font-medium text-slate-600 lg:col-span-1 lg:text-right">Latest submission · {latest} Dubai time</p>}
    </header>

    <div role="group" aria-label="Filter by review status" className="grid grid-cols-2 gap-2 min-[365px]:grid-cols-4 sm:grid-cols-5 lg:gap-3">
      {(["Total", ...statuses] as const).map(name => {
        const total = name === "Total";
        const selected = total ? "" : name;
        const active = filter === selected;
        return <button type="button" key={name} disabled={!!saving} aria-pressed={active}
          onClick={() => changeFilters(selected, priority)}
          className={`grid min-w-0 cursor-pointer items-center rounded-xl border px-1 py-2 shadow-xs transition hover:border-blue-400 sm:p-3 sm:text-left lg:px-4
            ${total ? "col-span-full grid-cols-[1fr_auto] px-3 text-left sm:col-span-1 sm:grid-cols-1" : ""}
            ${active ? "border-blue-600 bg-blue-50 ring-1 ring-blue-600" : "border-slate-200 bg-white"}`}>
          <span className={`text-xs font-medium lg:text-sm ${active ? "text-blue-800" : "text-slate-600"}`}>
            {total ? <>Total<span className="sm:hidden xl:inline"> recommendations</span></> : name}
          </span>
          <span className="flex items-center justify-center gap-1 sm:mt-1 sm:justify-between">
            <span className={`text-xl font-semibold tracking-tight tabular-nums sm:text-3xl ${active ? "text-blue-700" : ""}`}>{count(totals?.[name.toLowerCase()])}</span>
            <span className={`hidden rounded-lg p-1.5 md:block ${total ? "bg-blue-100 text-blue-700" : statusColours[name]}`}><Icon name={name} className="size-[18px]" /></span>
          </span>
        </button>;
      })}
    </div>

    <div className="grid grid-cols-2 items-center gap-x-3 gap-y-2 sm:flex sm:flex-wrap">
      <label className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-600">
        <span className="sr-only md:not-sr-only">Review status</span>
        <select disabled={!!saving} className={field + (filter ? activeField : " border-slate-300 text-slate-800")}
          value={filter} onChange={e => changeFilters(e.target.value as Status | "", priority)}>
          <option value="">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}
        </select>
      </label>
      <label className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-600">
        <span className="sr-only md:not-sr-only">Priority</span>
        <select disabled={!!saving} className={field + (priority ? activeField : " border-slate-300 text-slate-800")}
          value={priority} onChange={e => changeFilters(filter, e.target.value as Priority | "")}>
          <option value="">All priorities</option>{priorities.map(p => <option key={p} value={p}>{p} priority</option>)}
        </select>
      </label>
      {filtered && <button className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-blue-700 hover:underline"
        disabled={!!saving} onClick={() => changeFilters("", "")}><Icon name="close" />Clear filters</button>}
      {!busy && !error && items.length > 0 && <span className={`text-xs text-slate-600 sm:ml-auto ${!filtered ? "col-span-full max-sm:hidden" : "text-right"}`}>
        Showing {count(items.length)}{matching !== "—" && ` of ${matching}`} · Newest first
      </span>}
    </div>

    {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      {error}<button className={secondary} onClick={() => requestPage(items.length ? next : null)}>Retry</button>
    </div>}
    {busy && <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
      {items.length ? "Updating recommendations…" : "Loading recommendations…"}
    </p>}
    {!busy && !error && !items.length && <div role="status" className="rounded-xl border border-slate-200 bg-white p-8 text-center">
      <p className="font-semibold">{filtered ? "No recommendations match these filters." : "No recommendations yet."}</p>
      <p className="mt-1 text-sm text-slate-600">{filtered ? "Try another priority or clear the filters." : "New submissions from the Marketing Director will appear here."}</p>
    </div>}

    {items.map(item => {
      const { metrics } = item;
      const highlights = metrics.filter(m => m.value !== "Unavailable").slice(0, 3);
      const metricGrid = highlights.length === 3 ? "sm:grid-cols-3" : highlights.length === 2 ? "sm:grid-cols-2" : "";
      const smallGrid = highlights.some(m => m.value.length > 12) ? "" :
        highlights.length === 3 && highlights.every(m => m.value.length < 8 && m.label.length <= 22)
          ? "grid-cols-2 min-[375px]:grid-cols-3 max-[374px]:[&>div:last-child]:col-span-full"
          : highlights.length > 1 ? "grid-cols-2 max-sm:[&>div:last-child:nth-child(3)]:col-span-full" : "";
      const commonPeriod = highlights.length > 1 && highlights.every(m => m.period === highlights[0].period) ? highlights[0].period : "";
      const issue = failed?.id === item.id ? failed : null;
      const decision = (status: Status, style: string, icon?: keyof typeof icons) => (
        <button type="button" className={style} disabled={busy || !!saving || issue?.conflict || status === item.status}
          onClick={() => void save(item, status)}>
          {icon && <Icon name={icon} />}{decisions[status]}
        </button>
      );
      const link = "min-h-10 cursor-pointer text-xs font-semibold text-slate-600 hover:text-blue-700 hover:underline";
      return <article key={item.id} aria-label={item.title} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="space-y-4 p-4 sm:p-5">
          <div className="grid items-center gap-3 md:grid-cols-[1fr_auto] md:gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${priorityColours[item.priority]}`}>
                  <span className="size-1.5 rounded-full bg-current" />{item.priority} priority
                </span>
                <span className={`rounded-full px-2.5 py-1 ${statusColours[item.status]}`}>{item.status}</span>
                <span className="font-normal text-slate-500">{item.date ? <>Submitted {item.date} Dubai time</> : "Submission date unavailable"}</span>
              </div>
              <h3 className="mt-2 text-lg leading-snug font-semibold tracking-tight sm:text-xl">{item.title}</h3>
              <div className="mt-1 text-sm leading-relaxed text-slate-600">{concise(item.summary, 220)}</div>
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex">
              {decision("Accepted", button + " border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800", "check")}
              {decision("Dismissed", secondary, "close")}
            </div>
          </div>
          {saving === item.id && <p role="status" className="text-sm text-blue-800">Saving review…</p>}
          {issue && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            {issue.conflict ? "Another review changed this recommendation. Refresh before saving." : "Review was not confirmed. Retry the same decision."}
            <button className={secondary} disabled={busy || !!saving} onClick={issue.conflict ? refresh : () => {
              const retry = pending.current.get(item.id);
              if (retry) void save(item, retry.status);
            }}>{issue.conflict ? "Refresh list" : "Retry review"}</button>
          </div>}

          {highlights.length > 0 && <div>
            <dl aria-label="Key measures"
              className={`grid gap-px overflow-hidden rounded-xl border border-blue-100 bg-blue-100 ${metricGrid} ${smallGrid}`}>
              {highlights.map((metric, i) => <div key={i} className="flex flex-col justify-between bg-[#f4f8ff] px-2.5 py-2.5 sm:px-4">
                <dt className="text-xs font-medium text-slate-600 sm:text-[13px]">{metric.label}</dt>
                <dd className="mt-0.5 text-xl font-semibold tracking-tight text-blue-950 tabular-nums sm:text-2xl">{metric.value}</dd>
                {metric.period && !commonPeriod && <dd className="mt-0.5 text-xs text-slate-600">{metric.period}</dd>}
              </div>)}
            </dl>
            {commonPeriod && <p className="mt-1.5 text-xs text-slate-500">{commonPeriod}</p>}
          </div>}
          <dl className="grid gap-3 md:grid-cols-3 md:gap-6">
            {([
              ["reason", "Why it matters", item.rationale],
              ["action", "Proposed action", item.action],
              ["goal", "How to measure success", item.measurement],
            ] as const).map(([icon, label, detail]) => <div key={label}>
              <dt className="flex items-center gap-2 text-sm font-semibold"><Icon name={icon} className="size-4 shrink-0 text-blue-600" />{label}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-slate-600">{concise(detail, 310)}</dd>
            </div>)}
          </dl>
        </div>
        <div className="relative border-t border-slate-100 px-4 sm:px-5">
          <div className={`flex items-center gap-4 sm:absolute sm:top-1.5 sm:right-5 ${item.status === "New" || item.status === "Reviewed" ? "min-[390px]:absolute min-[390px]:top-1.5 min-[390px]:right-4" : ""}`}>
            {item.status !== "Reviewed" && decision("Reviewed", link)}
            {item.status !== "New" && decision("New", link)}
          </div>
          {metrics.length ? <details className="group">
            <summary className="flex min-h-13 w-fit cursor-pointer list-none items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-900 [&::-webkit-details-marker]:hidden">
              <Icon name="evidence" className="hidden size-4 sm:block" />Supporting evidence ({metrics.length})<Icon name="down" className="size-4 group-open:rotate-180" />
            </summary>
            <dl className="divide-y divide-slate-200 border-t border-slate-200 pb-2">
              {metrics.map((metric, i) => <div key={i} className="grid items-start gap-2 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-6">
                <dt className="font-medium text-slate-700">{metric.label}
                  <span className="mt-0.5 block text-lg font-semibold text-blue-950 tabular-nums">{metric.value}</span>
                  {metric.period && <span className="block text-xs text-slate-600">{metric.period}</span>}
                </dt>
                <dd className="text-slate-700">{metric.definition}
                  {metric.context && <span className="mt-1 block text-xs leading-relaxed text-slate-500">{metric.context}</span>}
                </dd>
                </div>)}
            </dl>
          </details> : <p className="py-4 text-sm text-slate-600">Supporting evidence unavailable.</p>}
        </div>
      </article>;
    })}
    {next && !error && <div className="flex justify-center">
      <button className={secondary} disabled={busy || !!saving} onClick={() => requestPage(next)}>Load more<Icon name="down" /></button>
    </div>}
  </section>;
}
