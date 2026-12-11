"use client";

import { useEffect, useState } from "react";

type Interaction = {
  channel: string;
  activity: string;
  occurred_at: string;
  evidence: string;
};

type CommercialEvent = {
  event_type: string;
  occurred_at: string;
  provider: string;
  payment_status: string;
  refunded: boolean | null;
  money: {
    amount?: string;
    currency?: string;
    status?: string;
  } | null;
};

type Customer = {
  user_id: string;
  name: string | null;
  discovery_source: string;
  original_discovery_source?: string;
  correction_reason?: string | null;
  corrected_at?: string | null;
  primary_acquisition: string | null;
  registered_at: string;
  first_purchase: string | null;
  currently_paying: boolean;
  assisted_channels: string[];
  interactions: Interaction[];
  commercial_history: CommercialEvent[];
};

const labels: Record<string, string> = {
  instagram_mike_nicholson: "Mike Nicholson Instagram",
  instagram_pocket_pt: "Elite Pocket PT Instagram",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  friend_referral: "Personal referral",
  consultation: "Consultation",
  webinar: "Webinar",
  newsletter: "Newsletter",
  paid_advertising: "Paid advertising",
  email: "Email",
  google_search: "Google Search",
  chatgpt: "ChatGPT",
  claude: "Claude",
  gemini: "Gemini",
  unknown: "Unknown",
  other: "Other",
  recorded_email_click: "Recorded email click",
  matched_registration: "Matching registration",
  matched_assessment: "Recorded assessment",
  recorded_completion: "Recorded completion",
  consented_matching_email: "Consented email match",
};

const label = (value: string | null) =>
  value ? labels[value] ?? value.replaceAll("_", " ") : "Unavailable";

const originalSource = (customer: Customer) =>
  customer.original_discovery_source ??
  (customer.corrected_at ? null : customer.discovery_source);

const date = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export default function CustomerJourneys({
  getToken,
}: {
  getToken: () => Promise<string>;
}) {
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [scope, setScope] = useState("paying");
  const [search, setSearch] = useState("");
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retrievedAt, setRetrievedAt] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [source, setSource] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const token = await getToken();
        if (controller.signal.aborted) return;
        setLoading(true); setFailed(false);
        const response = await fetch("/api/admin/marketing/journeys", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) throw new Error();

        const result = await response.json();
        if (!Array.isArray(result.customers)) throw new Error();

        if (!controller.signal.aborted) {
          setCustomers(result.customers);
          setRetrievedAt(new Date().toISOString());
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [getToken, revision]);

  const panel =
    "rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm";

  const reportStatus = <div className="mt-3 text-sm text-slate-500">
    {loading && customers && <p role="status">Refreshing customer journeys. Showing previous results.</p>}
    {failed && customers && <p role="alert">Refresh unavailable. Showing previous results; current paying status and corrections have not been reloaded.</p>}
    {retrievedAt && <p className="mt-2 text-xs">Journeys retrieved {new Date(retrievedAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time. Historical interactions are retained records; paying status is a snapshot at retrieval. Dates below use Dubai time. Campaign and date filters do not apply.</p>}
  </div>;

  if (!customers) {
    return (
      <section className={panel}>
        <h2 className="text-xl font-semibold">Customer journeys</h2>
        <p className="mt-3 text-sm text-slate-500" role="status">
          {failed
            ? "Customer journeys unavailable."
            : "Loading customer journeys…"}
        </p>
        {failed && (
          <button onClick={() => setRevision(v => v + 1)}
            className="mt-4 rounded-lg border border-slate-200 px-4 py-2">
            Retry
          </button>
        )}
      </section>
    );
  }

  const cohort = customers.filter(c =>
    scope === "paying" ? c.currently_paying :
    scope === "historical" ? c.first_purchase !== null : true
  );

  const purchasers = cohort.filter(c =>
    c.currently_paying || c.first_purchase !== null
  );

  const summary = new Map<string, {
    discovery: number;
    effective: number;
    primary: number;
    assists: number;
  }>();

  function channel(name: string) {
    if (!summary.has(name)) {
      summary.set(name, { discovery: 0, effective: 0, primary: 0, assists: 0 });
    }
    return summary.get(name)!;
  }

  for (const c of purchasers) {
    channel(originalSource(c) ?? "unknown").discovery += 1;
    channel(c.discovery_source).effective += 1;
    channel(c.primary_acquisition ?? "unknown").primary += 1;
    for (const assist of new Set(c.assisted_channels)) {
      channel(assist).assists += 1;
    }
  }

  const rows = Array.from(summary.entries())
    .sort((a, b) => b[1].primary - a[1].primary);

  const visible = cohort.filter(c =>
    `${c.name ?? ""} ${label(originalSource(c))} ${label(c.discovery_source)} ${label(c.primary_acquisition)}`
      .toLowerCase().includes(search.toLowerCase())
  );

  const customer = customers.find(c => c.user_id === selected);

  async function saveCorrection() {
    if (!customer || saving || !reason.trim()) return;
    setSaving(true);
    setSaveError("");
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/marketing/journeys", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: customer.user_id,
          source,
          reason: reason.trim(),
        }),
      });
      if (!response.ok) throw new Error();
      setEditing(false);
      setReason("");
      setRevision(v => v + 1);
    } catch {
      setSaveError("Correction could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const firstRecordedInteraction = customer
    ? customer.interactions
        .filter(i =>
          Date.parse(i.occurred_at) <= Date.parse(customer.registered_at)
        )
        .sort((a, b) =>
          Date.parse(a.occurred_at) - Date.parse(b.occurred_at)
        )[0]
    : undefined;

  const timeline = customer ? [
    ...customer.interactions.map(i => ({
      date: i.occurred_at,
      title: i.activity,
      detail: `${label(i.channel)} · ${label(i.evidence)}`,
    })),
    {
      date: customer.registered_at,
      title: "App registration",
      detail: `Original customer response: ${label(originalSource(customer))}`,
    },
    ...customer.commercial_history.map(e => ({
      date: e.occurred_at,
      title: label(e.event_type),
      detail: `${label(e.provider)} · ${label(e.payment_status)}${
        e.money?.status === "verified"
          ? ` · ${e.money.currency} ${e.money.amount}`
          : ""
      }${e.refunded ? " · Refunded" : ""}`,
    })),
  ].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)) : [];

  if (customer) {
    return (
      <section className={panel}>
        <button
          disabled={saving} onClick={() => { setEditing(false); setSelected(null); }}
          className="mb-6 text-sm font-medium text-blue-700"
        >
          ← All customers
        </button>

        <h2 className="text-2xl font-semibold">
          {customer.name || "Unnamed customer"}
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          {customer.currently_paying ? "Paying subscriber" :
            customer.first_purchase ? "Previous purchaser" : "Registered user"}
        </p>
        <button disabled={saving || editing} onClick={() => setRevision(v => v + 1)} className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-sm">Refresh journeys</button>
        {reportStatus}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 p-5">
            <p className="text-sm text-slate-500">Original customer-reported acquisition</p>
            <p className="mt-2 text-xl font-semibold">
              {label(originalSource(customer))}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-5">
            <p className="text-sm text-slate-500">Effective acquisition source</p>
            <p className="mt-2 text-xl font-semibold">
              {label(customer.discovery_source)}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {customer.corrected_at ? "Administrator-corrected response" : "Original response; no correction recorded"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-5">
            <p className="text-sm text-slate-500">First recorded interaction</p>
            <p className="mt-2 text-xl font-semibold">
              {firstRecordedInteraction
                ? label(firstRecordedInteraction.channel)
                : "Not recorded"}
            </p>
            {firstRecordedInteraction && (
              <p className="mt-2 text-sm text-slate-500">
                {firstRecordedInteraction.activity}
                {" · "}{date(firstRecordedInteraction.occurred_at)}
              </p>
            )}
          </div>
          <div className="rounded-xl border border-slate-200 p-5">
            <p className="text-sm text-slate-500">Primary conversion attribution</p>
            <p className="mt-2 text-xl font-semibold">
              {label(customer.primary_acquisition ?? "unknown")}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold">Recorded commercial evidence</h3>
          <p className="mt-3 text-sm">
            First recorded purchase: {customer.first_purchase ? date(customer.first_purchase) : "Not recorded"}
          </p>
          <p className="mt-2 text-sm">
            Current verified paying status: {customer.currently_paying ? "Paying" : "Not currently paying"}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Recorded transactions appear in the timeline below. Payment evidence does not establish an acquisition source.
          </p>
        </div>

        <div className="mt-5 rounded-xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">Acquisition correction</h3>
            {!editing && (
              <button
                className="text-sm font-medium text-blue-700"
                onClick={() => {
                  setSource(customer.discovery_source);
                  setReason("");
                  setSaveError("");
                  setEditing(true);
                }}>
                Edit discovery source
              </button>
            )}
          </div>

          {customer.corrected_at && (
            <div className="mt-3 text-sm text-slate-600">
              <p>Original response: {label(customer.original_discovery_source ?? null)}</p>
              <p>Correction: {label(customer.discovery_source)}</p>
              <p>Reason: {customer.correction_reason}</p>
              <p>Updated: {date(customer.corrected_at)}</p>
            </div>
          )}

          {editing && (
            <div className="mt-4 space-y-3">
              <label className="block text-sm font-medium">
                Corrected discovery source
                <select
                  value={source}
                  disabled={saving}
                  onChange={e => setSource(e.target.value)}
                  className="mt-2 block w-full rounded-lg border border-slate-200 bg-white p-3">
                  {[
                    "instagram_mike_nicholson", "instagram_pocket_pt",
                    "email", "facebook", "friend_referral",
                    "google_search", "consultation", "webinar",
                    "newsletter", "paid_advertising", "tiktok",
                    "linkedin", "youtube", "chatgpt", "claude",
                    "gemini", "other", "unknown",
                  ].map(value => (
                    <option key={value} value={value}>{label(value)}</option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium">
                Reason for correction
                <textarea
                  value={reason}
                  disabled={saving}
                  maxLength={500}
                  onChange={e => setReason(e.target.value)}
                  className="mt-2 block w-full rounded-lg border border-slate-200 p-3"
                  rows={2}
                />
              </label>

              <p className="text-xs text-slate-500">
                The original customer response and recorded marketing evidence
                will be preserved.
              </p>

              {saveError && (
                <p role="alert" className="text-sm text-slate-600">{saveError}</p>
              )}

              <div className="flex gap-3">
                <button
                  disabled={saving || !reason.trim()}
                  onClick={saveCorrection}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50">
                  {saving ? "Saving…" : "Save correction"}
                </button>
                <button
                  disabled={saving}
                  onClick={() => setEditing(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        <h3 className="mt-7 font-semibold">Assisted conversions</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {customer.assisted_channels.length
            ? customer.assisted_channels.map(source => (
              <span key={source}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                {label(source)}
              </span>
            ))
            : <p className="text-sm text-slate-500">No recorded assists.</p>}
        </div>

        <h3 className="mt-8 text-lg font-semibold">Customer timeline</h3>
        <ol className="mt-5 ml-2 border-l-2 border-slate-200">
          {timeline.map((event, index) => (
            <li key={index} className="relative pb-7 pl-6">
              <span className="absolute -left-[7px] top-1 h-3 w-3 rounded-full bg-blue-600 ring-4 ring-white" />
              <p className="text-xs text-slate-500">{date(event.date)}</p>
              <p className="mt-1 font-semibold">{event.title}</p>
              <p className="mt-1 text-sm text-slate-600">{event.detail}</p>
            </li>
          ))}
        </ol>

        <p className="text-xs text-slate-500">
          Only recorded interactions are shown. Primary acquisition follows
          the business attribution hierarchy and does not prove causation.
        </p>
      </section>
    );
  }

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold">Customer acquisition journeys</h2>
        <button onClick={() => setRevision(v => v + 1)}
          className="rounded-lg border border-slate-200 px-4 py-2 text-sm">
          Refresh
        </button>
      </div>

      {reportStatus}
      <p className="mt-3 text-xs text-slate-500">Customer group selection affects summaries and the list. Search narrows only the individual customer list. Unknown acquisition is not a zero customer count.</p>

      <div className="mt-5 flex flex-wrap gap-2">
        {[
          ["paying", "Current paying customers"],
          ["historical", "All historical purchasers"],
          ["all", "All registered accounts"],
        ].map(([key, text]) => (
          <button key={key} onClick={() => setScope(key)}
            aria-pressed={scope === key}
            className={`rounded-lg px-4 py-2 text-sm ${
              scope === key
                ? "bg-blue-600 text-white"
                : "border border-slate-200 bg-white text-slate-700"
            }`}>
            {text}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          ["Customers in view", cohort.length],
          ["Currently paying", cohort.filter(c => c.currently_paying).length],
          ["Verified purchasers", purchasers.length],
        ].map(([text, value]) => (
          <div key={text} className="rounded-xl border border-slate-200 p-5">
            <p className="text-sm text-slate-500">{text}</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      <h3 className="mt-8 text-lg font-semibold">Acquisition performance</h3>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              {["Channel", "Original customer response", "Effective source", "Primary", "Assisted", "Primary share"].map(text => (
                <th key={text} className="p-3">{text}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, values]) => (
              <tr key={name} className="border-b border-slate-100">
                <td className="p-3 font-medium">{label(name)}</td>
                <td className="p-3">{values.discovery}</td>
                <td className="p-3">{values.effective}</td>
                <td className="p-3">{values.primary}</td>
                <td className="p-3">{values.assists}</td>
                <td className="p-3">
                  {purchasers.length
                    ? (100 * values.primary / purchasers.length).toFixed(1) + "%"
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-slate-500">
        Based on recorded purchasers in the selected group.
        Original responses and effective sources describe the same customers; effective sources include administrator corrections.
        Primary acquisition follows the reporting hierarchy and does not establish causation.
        Assisted conversions overlap and must not be added to primary conversions.
      </p>

      <h3 className="mt-8 text-lg font-semibold">Individual customers</h3>
      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        aria-label="Search customer or acquisition source"
        placeholder="Search customer or acquisition source"
        className="mt-4 w-full rounded-lg border border-slate-200 bg-white p-3 text-slate-900"
      />

      <div className="mt-4 divide-y divide-slate-100">
        {visible.map(c => (
          <button key={c.user_id} onClick={() => setSelected(c.user_id)}
            className="grid w-full gap-2 py-4 text-left hover:bg-slate-50 sm:grid-cols-3">
            <span className="font-semibold">{c.name || "Unnamed customer"}</span>
            <span className="text-sm text-slate-600">{label(c.discovery_source)}</span>
            <span className="flex justify-between text-sm text-slate-700">
              {label(c.primary_acquisition)}
              <span aria-hidden="true">→</span>
            </span>
          </button>
        ))}
        {!visible.length && (
          <p className="py-5 text-sm text-slate-500">No matching customers.</p>
        )}
      </div>
    </section>
  );
}
