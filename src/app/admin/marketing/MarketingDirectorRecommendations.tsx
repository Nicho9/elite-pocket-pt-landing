"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const statuses = ["New", "Reviewed", "Accepted", "Dismissed"] as const;
type Status = typeof statuses[number];
type Evidence = { report_id: string; section: string; metric_path: string; value: string | number | boolean;
  report_generated_at: string; environment: string; definition: string; source: unknown };
type Recommendation = { id: string; created_at: string; review_status: Status; review_version: number;
  payload: { title: string; recommendation: string; commercial_rationale: string; proposed_action: string;
    priority: "Low" | "Medium" | "High"; success_measurement: string };
  evidence_snapshot: Evidence[] };
type Cursor = { before: string; before_id: string } | null;
const date = (value: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" }).format(new Date(value));
const button = "rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40";

function Review({ item, getToken, onSaved }: { item: Recommendation; getToken: () => Promise<string>; onSaved: () => void }) {
  const [status, setStatus] = useState<Status>(item.review_status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<{ status: Status; version: number; requestId: string } | null>(null);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  async function save(decision: Status = status) {
    const status = decision;
    if (busy || status === item.review_status) return;
    setBusy(true); setError("");
    // A network retry keeps its request ID; a new decision gets a new ID.
    if (pending.current?.status !== status || pending.current.version !== item.review_version)
      pending.current = { status, version: item.review_version, requestId: crypto.randomUUID() };
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/marketing/recommendations", { method: "PATCH", cache: "no-store",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status, expected_version: item.review_version, request_id: pending.current.requestId }),
        signal: AbortSignal.timeout(15000) });
      if (response.status === 409) throw new Error("Another review changed this recommendation. Refresh the list before saving.");
      if (!response.ok) throw new Error("Review was not confirmed. Retry to check or save the same decision.");
      const result = await response.json();
      if (result.id !== item.id || result.review_status !== status || result.executes_actions !== false) throw new Error("Review was not confirmed. Please refresh.");
      if (active.current) { pending.current = null; onSaved(); }
    } catch (e) { if (active.current) setError(e instanceof Error && e.message.startsWith("Another review") ? e.message : "Review was not confirmed. Retry to check or save the same decision."); }
    finally { if (active.current) setBusy(false); }
  }
  return <div className="mt-5 border-t border-slate-200 pt-4">
    <div className="flex flex-wrap items-center gap-3">
      <label className="text-sm">Review status <select aria-label={`Review status for ${item.payload.title}`} className="ml-2 rounded-lg border border-slate-300 bg-white text-slate-900 p-2" value={status} disabled={busy}
        onChange={e => setStatus(e.target.value as Status)}>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
      <button className={button} disabled={busy || status === item.review_status} onClick={() => void save()}>{busy ? "Saving…" : "Save review"}</button>
      <button
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          disabled={busy || item.review_status === "Accepted"}
          onClick={() => { setStatus("Accepted"); void save("Accepted"); }}>
          Accept
        </button>
        <button
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          disabled={busy || item.review_status === "Dismissed"}
          onClick={() => { setStatus("Dismissed"); void save("Dismissed"); }}>
          Dismiss
        </button>
        <span className="text-xs text-slate-600">Saved status: {item.review_status}</span>
    </div>
    {error && <p role="alert" className="mt-2 text-sm text-amber-800">{error}</p>}
  </div>;
}

export default function MarketingDirectorRecommendations({ getToken }: { getToken: () => Promise<string> }) {
  const [filter, setFilter] = useState<Status | "">("");
  const [priority, setPriority] = useState("");
  const [totals, setTotals] = useState<Record<string, number | string | null> | null>(null);
  const [items, setItems] = useState<Recommendation[]>([]);
  const [next, setNext] = useState<Cursor>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const load = useCallback((cursor: Cursor = null) => {
    controller.current?.abort();
    const current = new AbortController(); controller.current = current;
    return getToken().then(async token => {
      if (current.signal.aborted) return;
      setBusy(true); setError("");
      if (!cursor) { setItems([]); setNext(null); }
      const params = new URLSearchParams({ ...(filter ? { status: filter } : {}), ...(priority ? { priority } : {}), ...(cursor ?? {}) });
      const response = await fetch(`/api/admin/marketing/recommendations?${params}`, { headers: { Authorization: `Bearer ${token}` },
        cache: "no-store", signal: AbortSignal.any([current.signal, AbortSignal.timeout(15000)]) });
      if (response.status === 401 || response.status === 403) { if (!current.signal.aborted) setItems([]); throw new Error("Administrator access is required."); }
      if (!response.ok) throw new Error("Recommendations could not be loaded. Please retry.");
      const body = await response.json();
      if (body.schema_version !== 2 || !Array.isArray(body.items)) throw new Error("Recommendations could not be loaded. Please retry.");
      if (!current.signal.aborted) {
        setItems(previous => cursor ? [...previous, ...body.items.filter((i: Recommendation) => !previous.some(p => p.id === i.id))] : body.items);
        setNext(body.next);
        setTotals(body.totals ?? null);
      }
    }).catch(e => { if (!current.signal.aborted) setError(e instanceof Error ? e.message : "Recommendations unavailable."); })
      .finally(() => { if (!current.signal.aborted) setBusy(false); });
  }, [filter, priority, getToken]);
  useEffect(() => { void load(); return () => controller.current?.abort(); }, [load]);
  return <section aria-labelledby="director-heading" className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50 text-slate-900 p-5 md:p-7">
    <div><h2 id="director-heading" className="text-xl font-semibold">Marketing Director Recommendations</h2>
      <p className="mt-2 text-sm text-slate-600">Review proposed actions and their supporting reports. Accepting a recommendation records your decision only; it never sends, publishes, schedules or changes spend.</p></div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {[
        ["Total recommendations", "total", "text-slate-900", ""],
        ["New", "new", "text-blue-700", "New"],
        ["Reviewed", "reviewed", "text-slate-700", "Reviewed"],
        ["Accepted", "accepted", "text-emerald-700", "Accepted"],
        ["Dismissed", "dismissed", "text-slate-500", "Dismissed"]
      ].map(([label, key, colour, selected]) => (
        <button key={key}
          onClick={() => setFilter(selected as Status | "")}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition hover:border-blue-400 ${filter === selected ? "border-blue-500" : "border-slate-200"}`}>
          <div className="text-xs font-medium text-slate-500">{label}</div>
          <div className={`mt-2 text-3xl font-bold ${colour}`}>
            {totals?.[key] ?? "—"}
          </div>
        </button>
      ))}
    </div>
    <div className="flex flex-wrap items-center gap-3"><label className="text-sm">Show <select className="ml-2 rounded-lg border border-slate-300 bg-white text-slate-900 p-2" value={filter} onChange={e => { setItems([]); setNext(null); setError(""); setBusy(true); setFilter(e.target.value as Status | ""); }}>
      <option value="">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="text-sm">Priority
      <select className="ml-2 rounded-lg border border-slate-300 bg-white p-2 text-slate-900"
        value={priority} onChange={e => setPriority(e.target.value)}>
        <option value="">All priorities</option>
        <option value="High">High</option>
        <option value="Medium">Medium</option>
        <option value="Low">Low</option>
      </select>
    </label>
    <button className={button} disabled={busy} onClick={() => void load()}>Refresh</button>
      <span className="text-xs text-slate-500">Dates shown in Dubai time</span></div>
    {error && <div role="alert" className="rounded-lg border border-amber-300 p-3 text-sm text-amber-800">{error} <button className={button} onClick={() => void load(items.length ? next : null)}>Retry</button></div>}
    {busy && <p role="status" className="text-sm text-slate-600">Loading recommendations…</p>}
    {!busy && !error && !items.length && <p className="text-sm text-slate-600">No recommendations with this status.</p>}
    {items.map(item => <article key={item.id} className="rounded-xl border border-slate-200 bg-white shadow-sm p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><h3 className="text-lg font-semibold">{item.payload.title}</h3><span className="rounded-full bg-slate-100 text-slate-700 px-3 py-1 text-xs">{item.payload.priority} priority · {item.review_status}</span></div>
      <p className="mt-1 text-xs text-slate-500">Created {date(item.created_at)} · Reference {item.id}</p>
      <dl className="mt-4 space-y-4">
        {[["Recommendation", item.payload.recommendation], ["Commercial rationale", item.payload.commercial_rationale], ["Proposed action", item.payload.proposed_action], ["Success measurement", item.payload.success_measurement]].map(([label, value]) => <div key={label}><dt className="text-sm font-semibold">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{value}</dd></div>)}
        <div><dt className="text-sm font-semibold">Supporting evidence</dt><dd className="mt-2 space-y-2">{item.evidence_snapshot.map((e, index) => <details key={index} className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer break-words text-sm">{e.section.replaceAll("_", " ")} · {e.metric_path.split("/").at(-1)?.replaceAll("_", " ")}: {String(e.value)} <span className="text-slate-500">({e.environment})</span></summary>
          <p className="mt-2 text-xs text-slate-600">{e.definition}</p><p className="mt-2 break-all text-xs text-slate-500">Report {e.report_id} · Retrieved {date(e.report_generated_at)} · {e.metric_path}</p>
          <p className="mt-2 text-xs text-slate-600">Saved source values, periods, currencies and freshness:</p><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all text-xs text-slate-600">{JSON.stringify(e.source, null, 2)}</pre>
        </details>)}</dd></div>
      </dl><Review key={item.review_version} item={item} getToken={getToken} onSaved={() => void load()} />
    </article>)}
    {next && <button className={button} disabled={busy} onClick={() => void load(next)}>Load more</button>}
  </section>;
}
