"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabaseClient";

type Recipient = {
  id: string;
  template_key: string;
  recipient_email: string;
  full_name: string | null;
  state: string;
  attempts: number;
  scheduled_at: string;
  accepted_at: string | null;
  delivered_at: string | null;
  bounced_at: string | null;
  deferred_at: string | null;
  provider_failed_at: string | null;
  complained_at: string | null;
  provider_suppressed_at: string | null;
  last_error: string | null;
  opens: number;
  clicks: number;
  unsubscribed: boolean;
  last_open_at: string | null;
  clicked_links: {
    destination: string;
    clicked_at: string;
  }[];
};

const names: Record<string, string> = {
  paid_welcome: "Paid welcome",
  registered_unpaid: "Subscription conversion",
  paid_cancellation: "Cancellation feedback",
};

function date(value: string | null) {
  return value
    ? new Date(value).toLocaleString("en-GB")
    : "—";
}

export default function DeliveryAnalytics() {
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");

    try {
      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.auth.getSession();

      if (!data.session) throw new Error("Please sign in again.");

      const response = await fetch(
        "/api/admin/newsletter/communications",
        {
          headers: {
            Authorization: `Bearer ${data.session.access_token}`,
          },
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.analytics) {
        throw new Error("Unable to load delivery analytics.");
      }

      setRecipients(result.analytics.recipients);
    } catch {
      setError("Unable to load delivery analytics.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const selected = recipients.filter(
    r => filter === "all" || r.template_key === filter
  );

  const visible = selected.filter(r =>
    `${r.full_name || ""} ${r.recipient_email}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const accepted = selected.filter(
    r => r.state === "accepted"
  ).length;

  const opened = selected.filter(r => r.opens > 0).length;
  const clicked = selected.filter(r => r.clicks > 0).length;

  const metrics = [
    ["Provider accepted", accepted],
    ["Confirmed delivered", selected.filter(r => r.delivered_at).length],
    ["Bounced", selected.filter(r => r.bounced_at).length],
    ["Provider failed", selected.filter(r => r.provider_failed_at).length],
    ["Complaints", selected.filter(r => r.complained_at).length],
    ["Provider suppressed", selected.filter(r => r.provider_suppressed_at).length],
    ["Delivery delayed", selected.filter(r =>
      r.deferred_at && !r.delivered_at && !r.bounced_at &&
      !r.provider_failed_at && !r.provider_suppressed_at
    ).length],
    ["Recorded opens", opened],
    ["Recorded clickers", clicked],
    ["Pending", selected.filter(r =>
      ["pending", "retry", "processing"].includes(r.state)
    ).length],
    ["Failed", selected.filter(r => r.state === "failed").length],
    ["Uncertain", selected.filter(r => r.state === "uncertain").length],
    ["Suppressed", selected.filter(r => r.state === "suppressed").length],
    ["Unsubscribed", selected.filter(r => r.unsubscribed).length],
  ] as const;

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold">
          Automated email analytics
        </h2>
        <button
          onClick={load}
          disabled={loading}
          className="rounded-xl border bg-white px-5 py-3 font-bold"
        >
          Refresh analytics
        </button>
      </div>

      <p className="mt-2 text-sm text-gray-600">
        Real customer communications only. Test emails are excluded.
        Opens and clicks may include automated activity.
      </p>

      <div className="mt-5 flex flex-wrap gap-3">
        <select
          aria-label="Filter by email type"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          className="rounded-xl border bg-white p-3"
        >
          <option value="all">All automated emails</option>
          {Object.entries(names).map(([key, name]) => (
            <option key={key} value={key}>{name}</option>
          ))}
        </select>

        <input
          aria-label="Search customers"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search name or email"
          className="rounded-xl border bg-white p-3"
        />
      </div>

      {loading ? (
        <p className="mt-6">Loading analytics...</p>
      ) : error ? (
        <p role="alert" className="mt-6 text-red-600">{error}</p>
      ) : (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {metrics.map(([label, value]) => (
              <div
                key={label}
                className="rounded-2xl border border-[#0B1F4D]/20 bg-white p-5 shadow-sm"
              >
                <p className="text-sm font-semibold text-gray-600">
                  {label}
                </p>
                <p className="mt-3 text-3xl font-bold text-[#0B1F4D]">
                  {value}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border bg-white p-5">
            <p className="font-bold">
              Recorded open rate: {accepted
                ? (opened / accepted * 100).toFixed(1) + "%"
                : "—"}
              {" · "}
              Recorded click rate: {accepted
                ? (clicked / accepted * 100).toFixed(1) + "%"
                : "—"}
            </p>
            <p className="mt-2 text-xs text-gray-500">
              Rates use provider-accepted emails as the denominator.
              Provider acceptance does not confirm inbox delivery.
            </p>
          </div>

          <h3 className="mt-8 text-xl font-bold">Individual recipients</h3>

          {visible.length === 0 && (
            <p className="mt-4 rounded-xl border bg-white p-6 text-gray-600">
              No matching customer emails recorded yet.
            </p>
          )}

          {visible.map(r => (
            <article
              key={r.id}
              className="mt-3 rounded-2xl border bg-white p-5"
            >
              <button
                onClick={() => setExpanded(
                  expanded === r.id ? null : r.id
                )}
                className="w-full text-left"
              >
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <p className="font-bold">
                      {r.full_name || r.recipient_email}
                    </p>
                    <p className="text-sm text-gray-600">
                      {r.recipient_email}
                    </p>
                    <p className="mt-2 text-sm font-semibold">
                      {names[r.template_key] || r.template_key}
                    </p>
                  </div>

                  <div className="text-sm">
                    <p className="font-bold capitalize">{r.state}</p>
                    <p>{r.opens} opens · {r.clicks} clicks</p>
                    <p className="mt-2 text-blue-700">
                      {expanded === r.id ? "Hide details" : "View details"}
                    </p>
                  </div>
                </div>
              </button>

              {expanded === r.id && (
                <div className="mt-5 space-y-3 border-t pt-5 text-sm">
                  <p>Scheduled: {date(r.scheduled_at)}</p>
                  <p>Provider accepted: {date(r.accepted_at)}</p>
                  <p>Confirmed delivered: {date(r.delivered_at)}</p>
                  <p>Bounced: {date(r.bounced_at)}</p>
                  <p>Delivery delayed: {date(r.deferred_at)}</p>
                  <p>Provider failed: {date(r.provider_failed_at)}</p>
                  <p>Complaint received: {date(r.complained_at)}</p>
                  <p>Provider suppressed: {date(r.provider_suppressed_at)}</p>
                  <p>Last recorded open: {date(r.last_open_at)}</p>
                  <p>Delivery attempts: {r.attempts}</p>
                  <p>Unsubscribed: {r.unsubscribed ? "Yes" : "No"}</p>

                  {r.last_error && (
                    <p className="text-red-600">Error: {r.last_error}</p>
                  )}

                  <h4 className="font-bold">Clicked links</h4>

                  {r.clicked_links.length === 0 && (
                    <p>No recorded clicks.</p>
                  )}

                  {r.clicked_links.map((link, i) => (
                    <div key={i} className="rounded-lg bg-gray-50 p-3">
                      <p className="break-all">{link.destination}</p>
                      <p className="mt-1 text-gray-500">
                        {date(link.clicked_at)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
