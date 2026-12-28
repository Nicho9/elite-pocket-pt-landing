"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Lead = {
  id: string; name: string; email: string; registered_at: string; eligible: boolean;
  started_at: string | null; completed_at: string | null; sections: number;
  consent_version: string; newsletter_state: string; attribution_state: string;
  mail_state: string; attempts: number; last_error: string | null;
};
type Report = {
  recorded_registrations: number; registered_participants: number; registered_completions: number;
  directory: { count: number; rows: Lead[] };
};
function date(value: string) {
  return new Date(value).toLocaleString("en-GB", { timeZone: "Asia/Dubai", dateStyle: "medium", timeStyle: "short" });
}

export default function BlueprintRegistrations({ client }: { client: SupabaseClient }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState({ search: "", offset: 0 });
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function load() {
      const { data } = await client.auth.getSession();
      if (!data.session) throw Error();
      const response = await fetch("/api/admin/webinars/registrations", {
        method: "POST", cache: "no-store", signal: controller.signal,
        headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify(query),
      });
      if (!response.ok) throw Error();
      const payload = await response.json();
      if (!controller.signal.aborted) setReport(payload);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [client, open, query]);
  function refresh(offset: number, search = query.search) {
    setFailed(false);
    setReport(null);
    setQuery({ offset, search });
  }
  const button = "rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40";
  return <details className="my-4 rounded-xl border border-slate-200 bg-white p-4 text-slate-900"
    onToggle={e => { setOpen(e.currentTarget.open); refresh(query.offset); }}>
    <summary className="cursor-pointer font-semibold text-blue-800">Post-Workout Nutrition Blueprint · Registrations and progress</summary>
    <form className="my-3 flex flex-wrap gap-2" onSubmit={e => {
      e.preventDefault();
      refresh(0, String(new FormData(e.currentTarget).get("search") || "").trim());
    }}>
      <input aria-label="Search registrations by name or email" type="search" name="search" maxLength={160}
        placeholder="Name or email" className="min-w-0 flex-1 rounded-lg border border-slate-300 p-2"/>
      <button className={button}>Search</button>
      <button type="button" className={button} onClick={() => refresh(query.offset)}>Refresh</button>
    </form>
    {failed ? <p role="alert">Registration reporting unavailable. Please refresh.</p>
      : !report ? <p role="status">Loading registrations…</p> : <>
      <p className="font-semibold">{report.recorded_registrations} eligible registrations · {report.registered_participants} started · {report.registered_completions} completed</p>
      <p className="my-2 text-sm">All matches including excluded records · {report.directory.count}. Times in Dubai. Accepted means the provider received the message.</p>
      {report.directory.rows.map(row => <article key={row.id} className="border-t border-slate-200 py-3 text-sm [overflow-wrap:anywhere]">
        <strong>{row.name} · {row.email}</strong> · {date(row.registered_at)} {!row.eligible && "· Excluded from totals"}
        <p>{row.completed_at ? "Completed " + date(row.completed_at) : row.started_at ? "Started " + date(row.started_at) : "Not started"} · {row.sections} sections complete</p>
        <p>Access email · {row.mail_state} · {row.attempts} attempts {row.last_error && "· " + row.last_error}</p>
        <p>Newsletter at signup · {row.newsletter_state} · {row.consent_version} · Marketing record · {row.attribution_state}</p>
      </article>)}
      <div className="flex gap-2">
        <button className={button} disabled={!query.offset} onClick={() => refresh(query.offset - 25)}>Previous</button>
        <button className={button} disabled={query.offset + 25 >= report.directory.count} onClick={() => refresh(query.offset + 25)}>Next</button>
      </div>
    </>}
  </details>;
}
