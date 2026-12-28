"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Webinar = {
  id: string; slug: string; title: string; access_tier: string; is_published: boolean;
  recorded_registrations?: number | null; identifiable_registrants?: number | null;
  server_participants?: number; server_completions?: number; progress_records?: number;
  registered_participants?: number; registered_completions?: number;
  first_registration_at?: string | null; last_registration_at?: string | null;
  first_progress_at?: string | null; last_progress_at?: string | null;
};
type Consultation = {
  clients?: number; appointments?: number; assessments?: number;
  reports_approved?: number; reports_released?: number; reports_delivered?: number;
  subsequent_app_registrations?: number; subsequent_registrations_currently_paying?: number;
};
type Activity = Consultation & {
  available: boolean; as_of: string | null; webinars?: Webinar[];
  appointment_statuses?: Record<string, number>;
  first_client_registered_at?: string | null; last_client_registered_at?: string | null;
  first_appointment_at?: string | null; last_appointment_at?: string | null;
  first_assessment_on?: string | null; last_assessment_on?: string | null;
  currencies?: { currency: string; transactions: number; verified_transaction_value: string; transactions_marked_refunded: number; first_verified_at: string; last_verified_at: string }[];
  verified_payment_transactions?: number; unavailable_value_transactions?: number; zero_value_transactions?: number; non_payment_transactions?: number;
  first_ledger_verification_at?: string | null; last_ledger_verification_at?: string | null;
};
const number = (value: number | null | undefined) => value == null ? "Unavailable" : value.toLocaleString("en-GB");
const date = (value: string | null | undefined) => value ? new Date(value).toLocaleDateString("en-GB", { timeZone: "Asia/Dubai" }) : "Not recorded";
// Keep the ledger's decimal precision; never convert money to a JS float.
const amount = (value: string) => {
  if (!/^\d+(\.\d+)?$/.test(value)) return "Unavailable";
  const [whole, fraction = ""] = value.split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction.replace(/0+$/, "").padEnd(2, "0")}`;
};
function Metrics({ items }: { items: [string, number | null | undefined][] }) {
  return <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 p-4">
    <p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-2xl font-semibold">{number(value)}</p>
  </div>)}</div>;
}

export default function ActivityReport({ getToken, section, consultation, consultationState, revision = 0 }: {
  getToken: () => Promise<string>; section: "webinars" | "consultations" | "payments"; consultation?: Consultation; revision?: number;
  consultationState?: { asOf?: string; loading: boolean; failed: boolean; refresh: () => void };
}) {
  const [result, setResult] = useState<{ section: string; data: Activity } | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setFailed(false);
      try {
        const response = await fetch(`/api/admin/marketing/business?section=${section}`, {
          headers: { Authorization: `Bearer ${await getToken()}` }, cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data.schema_version !== 1 || typeof data.available !== "boolean") throw new Error();
        if (!controller.signal.aborted) {
          if (data.available) setResult({ section, data });
          else {
            // A catalogue-only fallback must not erase a previously successful
            // activity snapshot or give its metrics a new freshness timestamp.
            setResult(previous => previous?.section === section && previous.data.available ? previous : { section, data });
            setFailed(true);
          }
        }
      } catch { if (!controller.signal.aborted) setFailed(true); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); return () => controller.abort();
  }, [getToken, section, revision, retry]);
  const data = result?.section === section ? result.data : null;
  const available = data?.available === true;
  const clients = available ? data : consultation;
  const title = { webinars: "Webinar activity", consultations: "Consultation activity", payments: "Verified historical payments" }[section];
  return <section className="mb-6 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="text-2xl font-semibold">{title}</h2>
      <button onClick={() => setRetry(v => v + 1)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">Refresh {section === "payments" ? "payments" : "activity"}</button>
    </div>
    <p className="mt-3 text-xs text-slate-500">Historical activity covers all retained eligible records. Campaign and date filters do not apply to this report. Dates are displayed in Dubai time.</p>
    {loading && <p className="mt-4" role="status">{data ? "Updating activity…" : "Loading activity reporting…"}</p>}
    {(failed || data?.available === false) && <p className="mt-4 text-sm text-slate-500" role="alert">{failed && available ? "Refresh unavailable. Showing previous results." : "Activity metrics unavailable. Existing source summaries remain visible where available."}</p>}
    {section === "webinars" && <>
      <p className="mt-3 text-sm text-slate-500">Registrations, accounts with server-recorded progress and completion flags are separate measures. They are not a sequential conversion funnel.</p>
      {(data?.webinars ?? []).map(w => <article key={w.id} className="mt-6 rounded-xl border border-slate-200 p-4 sm:p-5">
        <h3 className="text-lg font-semibold">{w.title}</h3><p className="mt-1 text-xs text-slate-500">{w.access_tier} · {w.is_published ? "Published" : "Not published"}</p>
        <Metrics items={[
          ["Recorded registrations", available ? w.recorded_registrations : null],
          ["Identifiable registrants", available ? w.identifiable_registrants : null],
          ["Accounts with server-recorded participation", available ? w.server_participants : null],
          ["Server-recorded completions", available ? w.server_completions : null],
        ]} />
        {available && w.registered_participants != null && <>
          <Metrics items={[["Registered learners started", w.registered_participants], ["Registered learners completed", w.registered_completions]]} />
          <Link href="/admin/webinars" prefetch={false} className="font-semibold text-blue-700 underline">View Blueprint registrations and email status</Link>
        </>}
        <p className="mt-4 text-sm text-slate-500">{w.slug === "an-introduction-to-performance-nutrition"
          ? "Registrations use the dedicated introductory webinar email source. Identifiable registrants are distinct normalised email addresses; registration does not establish participation."
          : w.slug === "post-workout-nutrition"
            ? w.registered_participants != null
              ? "Dedicated registrations since tracking began. Registered learners and signed-in account activity can overlap. Do not add the groups."
              : "Registration totals are unavailable. Waitlist entries are not confirmed webinar registrations."
            : "A dedicated registration total is unavailable. Access eligibility and server progress are not registration records."}</p>
        {available && <p className="mt-3 text-xs text-slate-500">Recorded registration dates: {date(w.first_registration_at)} — {date(w.last_registration_at)}. Server progress dates: {date(w.first_progress_at)} — {date(w.last_progress_at)}.</p>}
      </article>)}
      {data?.webinars?.length === 0 && <p className="mt-4">No webinars recorded in the catalogue.</p>}
      <p className="mt-5 text-xs text-slate-500">Server participation counts distinct eligible accounts with a saved progress row; completions require the stored completed flag. Guest progress kept only in browser storage and unsaved historical activity are unavailable. Zero server records does not mean nobody participated. No historical progress is reconstructed.</p>
    </>}
    {section === "consultations" && <>
      {!available && consultationState && <div className="mt-4 text-sm text-slate-500">
        <p>Client and app figures below come from the separate business snapshot; activity metrics remain unavailable.</p>
        {consultationState.loading && <p role="status">Refreshing consultation client summary…</p>}
        {consultationState.failed && <p role="alert">Client summary refresh unavailable. Any retained figures are from the previous business snapshot.</p>}
        {consultationState.asOf && <p className="text-xs">Client summary as of {new Date(consultationState.asOf).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time.</p>}
        <button type="button" onClick={consultationState.refresh} className="mt-2 rounded-lg border border-slate-200 px-4 py-2">Refresh client summary</button>
      </div>}
      <Metrics items={[
        ["Consultation clients", clients?.clients], ["Recorded appointments", available ? data.appointments : null],
        ["Recorded assessments", available ? data.assessments : null], ["Reports delivered", available ? data.reports_delivered : null],
        ["Subsequent app registrations", clients?.subsequent_app_registrations],
        ["Subsequent registrants currently paying", clients?.subsequent_registrations_currently_paying],
      ]} />
      <p className="mt-4 text-sm text-slate-500">Clients use the existing registered consultation cohort. App figures match eligible accounts by email and registration order. Current paying status is a snapshot; neither overlap nor timing establishes causal marketing conversion.</p>
      {available && <>
        <h3 className="mt-6 font-semibold">Recorded activity</h3>
        <Metrics items={[["Approved reports", data.reports_approved], ["Released reports", data.reports_released]]} />
        <div className="mt-4 flex flex-wrap gap-3">{Object.entries(data.appointment_statuses ?? {}).map(([status, count]) => <p key={status} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{status.replaceAll("_", " ")}: {number(count)}</p>)}</div>
        <p className="mt-4 text-xs text-slate-500">Client registration coverage: {date(data.first_client_registered_at)} — {date(data.last_client_registered_at)}. Appointment dates: {date(data.first_appointment_at)} — {date(data.last_appointment_at)}. Assessment dates: {date(data.first_assessment_on)} — {date(data.last_assessment_on)}.</p>
      </>}
      <p className="mt-4 text-xs text-slate-500">Appointments include all recorded statuses. Assessments count records, not completed appointments or revision saves. Reports delivered counts distinct reports with recorded provider delivery confirmation, once per report even after resends, including reports later withdrawn. Approval, release and sending acceptance alone do not establish delivery. Unrecorded historical delivery remains unknown.</p>
    </>}
    {section === "payments" && <>
      {!available ? <div className="mt-5 rounded-xl border border-slate-200 p-4"><p className="text-sm text-slate-500">Historical transaction totals by original currency</p><p className="mt-3 text-2xl font-semibold">Unavailable</p></div> : <>
        <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label="Historical payments by original currency"><table className="w-full text-left text-sm">
          <thead><tr>{["Original currency", "Verified transaction value", "Transactions", "Transactions marked refunded"].map(h => <th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead>
          <tbody>{(data.currencies ?? []).map(c => <tr key={c.currency} className="border-t border-slate-200"><td className="p-3">{c.currency}</td><td className="p-3">{amount(c.verified_transaction_value)}</td><td className="p-3">{number(c.transactions)}</td><td className="p-3">{number(c.transactions_marked_refunded)}</td></tr>)}</tbody>
        </table>{data.currencies?.length === 0 && <p className="py-3">No verified positive payment values recorded for eligible accounts.</p>}</div>
        <Metrics items={[["Verified payment transactions", data.verified_payment_transactions], ["Payment values unavailable", data.unavailable_value_transactions], ["Zero-value payment records excluded", data.zero_value_transactions], ["Non-payment records excluded", data.non_payment_transactions]]} />
        <p className="mt-4 text-xs text-slate-500">Ledger verification dates: {date(data.first_ledger_verification_at)} — {date(data.last_ledger_verification_at)}. These are verification dates, not purchase dates.</p>
      </>}
      <p className="mt-4 text-sm text-slate-500">Verified historical payment totals are separate from commercial attribution. Values cover eligible production transactions retained in the authoritative ledger, counted once per ledger transaction. Journey events are not aggregated.</p>
      <p className="mt-3 text-xs text-slate-500">Only verified positive full-price or discounted payments contribute. Original currencies remain separate; there is no currency conversion. Values include transactions marked refunded where an amount remains verified; they are not refund-adjusted net revenue or attributed revenue. Missing transactions and unavailable amounts are not reconstructed.</p>
    </>}
    {data?.as_of && <p className="mt-5 text-xs text-slate-500">As of {new Date(data.as_of).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time. Historical activity covers retained source records.</p>}
  </section>;
}
