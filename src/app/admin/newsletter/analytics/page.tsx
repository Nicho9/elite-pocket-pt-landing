"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createBrowserSupabaseClient } from "../../../../lib/supabaseClient";

type Campaign = {
  id: string;
  subject: string;
  status: string;
  scheduled_date: string | null;
};

type Click = {
  destination: string;
  linkId: string;
  category: string;
  clickedAt: string;
};

type Recipient = {
  emailLogId: string;
  name: string;
  email: string;
  status: string;
  opened: boolean;
  clicked: boolean;
  openCount: number;
  clickCount: number;
  openedAt?: string;
  lastClickedAt?: string;
  acceptedAt?: string;
  deliveredAt?: string;
  bouncedAt?: string;
  failedAt?: string;
  deferredAt?: string;
  complainedAt?: string;
  providerSuppressedAt?: string;
  unsubscribedAt?: string;
  failureReason?: string;
  currentSuppressionReason?: string;
  attempts?: number;
  openHistory?: string[];
  clickedLinks?: Click[];
  appStoreClicks?: number;
  googlePlayClicks?: number;
  appleFounder20Clicks?: number;
};

type Destination = {
  id: string;
  destination: string;
  category: string;
  events: number;
  unique_clickers: number;
};

type Report = {
  success: boolean;
  legacy?: boolean;
  analytics: Record<string, number | null>;
  recipientAnalytics: Recipient[];
  destinations?: Destination[];
  limitations?: string;
  error?: string;
};

const metrics = [
  ["total", "Total recipients"],
  ["accepted", "Provider accepted"],
  ["delivered", "Confirmed delivered"],
  ["opened", "Unique openers"],
  ["clicked", "Unique clickers"],
  ["failed", "Failed"],
  ["bounced", "Bounced"],
  ["suppressed", "Suppressed"],
  ["unsubscribed", "Unsubscribed"],
  ["pending", "Pending"],
  ["processing", "Processing"],
  ["retrying", "Retrying"],
  ["deferred", "Deferred"],
  ["uncertain", "Uncertain"],
  ["complained", "Complaints"],
  ["cancelled", "Cancelled"],
] as const;

const panel =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

const control =
  "rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold";

function date(value?: string | null) {
  return value
    ? new Date(value).toLocaleString("en-GB", {
        timeZone: "Asia/Dubai",
      })
    : "Not recorded";
}

function count(value?: number | null) {
  return typeof value === "number"
    ? value.toLocaleString()
    : "Unavailable";
}

function rate(n?: number | null, d?: number | null) {
  return typeof n === "number" && typeof d === "number" && d > 0
    ? `${((n / d) * 100).toFixed(2)}%`
    : "Unavailable";
}

export default function NewsletterAnalyticsPage() {
  const supabase = useMemo(
    () => createBrowserSupabaseClient(),
    []
  );

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selected, setSelected] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [filter, setFilter] = useState("total");
  const [destination, setDestination] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCampaigns() {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          window.location.href = "/login";
          return;
        }

        const res = await fetch(
          "/api/admin/newsletter/drafts?scope=history",
          {
            cache: "no-store",
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${data.session.access_token}`,
            },
          }
        );

        const result = await res.json();

        if (!res.ok || !result.success)
          throw new Error(result.error || "Campaigns unavailable.");

        const rows = result.drafts as Campaign[];

        setCampaigns(rows);
        setSelected(rows[0]?.id || "");
        if (!rows.length) setLoading(false);
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "Unavailable.");
          setLoading(false);
        }
      }
    }

    void loadCampaigns();
    return () => controller.abort();
  }, [supabase]);

  useEffect(() => {
    if (!selected) return;

    const controller = new AbortController();

    async function loadReport() {
      setLoading(true);
      setError("");
      setReport(null);
      setRecipients([]);
      setExpanded("");

      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) throw new Error("Session unavailable.");

        const headers = {
          Authorization: `Bearer ${data.session.access_token}`,
        };

        const rows: Recipient[] = [];
        let first: Report | null = null;
        let total = 0;

        do {
          const response = await fetch(
            `/api/admin/newsletter/campaigns/${encodeURIComponent(selected)}/analytics?offset=${rows.length}`,
            {
              cache: "no-store",
              signal: controller.signal,
              headers,
            }
          );

          const result = (await response.json()) as Report;

          if (!response.ok || !result.success)
            throw new Error(result.error || "Report unavailable.");

          if (!first) first = result;

          total = first.analytics.total ?? 0;

          if (!result.recipientAnalytics.length && rows.length < total)
            throw new Error("Incomplete recipient records.");

          rows.push(...result.recipientAnalytics);
        } while (rows.length < total);

        if (!controller.signal.aborted) {
          setReport(first);
          setRecipients(rows);
          setPage(0);
        }
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Report unavailable.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadReport();
    return () => controller.abort();
  }, [selected, refresh, supabase]);

  const analytics = report?.analytics;
  const accepted = analytics?.accepted ?? analytics?.sent;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();

    return recipients
      .filter((r) => {
        const matches: Record<string, boolean> = {
          total: true,
          accepted:
            !!r.acceptedAt ||
            r.status === "accepted" ||
            r.status === "sent",
          delivered: !!r.deliveredAt,
          opened: r.opened,
          clicked: r.clicked,
          failed: !!r.failedAt || r.status === "failed",
          bounced: !!r.bouncedAt,
          suppressed:
            !!r.providerSuppressedAt || r.status === "suppressed",
          unsubscribed: !!r.unsubscribedAt,
          pending: r.status === "pending",
          processing: r.status === "processing",
          retrying: r.status === "retry",
          uncertain: r.status === "uncertain",
          complained: !!r.complainedAt,
          cancelled: r.status === "cancelled",
          deferred:
            !!r.deferredAt &&
            !r.deliveredAt &&
            !r.bouncedAt &&
            !r.failedAt &&
            !r.complainedAt &&
            !r.providerSuppressedAt,
          destination: !!r.clickedLinks?.some(
            (l) => l.linkId === destination
          ),
        };

        return (
          matches[filter] &&
          `${r.name || ""} ${r.email || ""}`
            .toLowerCase()
            .includes(term)
        );
      })
      .sort((a, b) => {
        if (sort === "opens") return b.openCount - a.openCount;
        if (sort === "clicks") return b.clickCount - a.clickCount;
        if (sort === "email")
          return a.email.localeCompare(b.email);

        return (a.name || a.email).localeCompare(b.name || b.email);
      });
  }, [recipients, filter, destination, search, sort]);

  function choose(key: string, link = "") {
    setFilter(key);
    setDestination(link);
    setSearch("");
    setPage(0);
    setExpanded("");
  }

  function outcome(r: Recipient) {
    if (r.bouncedAt) return "Bounced";
    if (r.failedAt || r.status === "failed") return "Failed";
    if (r.complainedAt) return "Complaint";
    if (r.providerSuppressedAt || r.status === "suppressed")
      return "Suppressed";
    if (r.deliveredAt) return "Delivered";
    if (r.deferredAt) return "Deferred";
    return r.status;
  }

  const pageSize = 25;
  const visible = filtered.slice(
    page * pageSize,
    (page + 1) * pageSize
  );

  return (
    <main className="min-h-screen bg-[#F5F7FB] px-4 py-10 text-[#0B1220]">
      <section className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#1157D8]">
              Elite Pocket PT
            </p>
            <h1 className="mt-2 text-3xl font-bold">
              Newsletter Analytics
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Campaign performance and individual recipient activity.
            </p>
          </div>

          <Link href="/admin/newsletter" className={control}>
            Back to newsletter
          </Link>
        </div>

        <div className={panel}>
          <label className="block text-sm font-bold">
            Select campaign
          </label>

          <div className="mt-3 flex flex-wrap gap-3">
            <select
              className={`${control} min-w-0 flex-1`}
              value={selected}
              onChange={(e) => {
                setSelected(e.target.value);
                choose("total");
              }}
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.subject || "Untitled campaign"} — {c.status}
                </option>
              ))}
            </select>

            <button
              className={control}
              onClick={() => setRefresh((v) => v + 1)}
              disabled={loading || !selected}
            >
              Refresh analytics
            </button>

            {selected && (
              <Link
                className={control}
                href={`/admin/newsletter/drafts/${selected}`}
              >
                Open newsletter
              </Link>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 p-4 text-red-700">
            {error}
          </div>
        )}

        {loading && (
          <div className={panel}>Loading campaign analytics...</div>
        )}

        {!loading && report && analytics && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                ["Delivery rate", rate(analytics.delivered, accepted)],
                ["Recorded open rate", rate(analytics.opened, accepted)],
                ["Recorded click rate", rate(analytics.clicked, accepted)],
              ].map(([label, value]) => (
                <div key={label} className={panel}>
                  <p className="text-sm font-bold text-slate-500">
                    {label}
                  </p>
                  <p className="mt-2 text-3xl font-bold">{value}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {metrics.map(([key, label]) => {
                const value =
                  key === "accepted" ? accepted : analytics[key];

                return (
                  <button
                    key={key}
                    disabled={typeof value !== "number"}
                    onClick={() => choose(key)}
                    className={`${panel} text-left transition hover:border-blue-500 ${
                      filter === key
                        ? "ring-2 ring-[#1157D8]"
                        : ""
                    } disabled:opacity-60`}
                  >
                    <p className="text-xs font-bold uppercase text-slate-500">
                      {label}
                    </p>
                    <p className="mt-2 text-2xl font-bold">
                      {count(value)}
                    </p>
                    <p className="mt-2 text-xs text-[#1157D8]">
                      {typeof value === "number"
                        ? "View recipients"
                        : "Evidence unavailable"}
                    </p>
                  </button>
                );
              })}
            </div>

            <section className={panel}>
              <h2 className="text-xl font-bold">Link performance</h2>

              <p className="mt-1 text-sm text-slate-500">
                Select any destination to see who clicked it.
              </p>

              <div className="mt-4 space-y-3">
                {report.destinations?.map((l) => (
                  <button
                    key={l.id}
                    onClick={() => choose("destination", l.id)}
                    className={`block w-full rounded-xl border p-4 text-left hover:bg-blue-50 ${
                      destination === l.id
                        ? "border-blue-500 bg-blue-50"
                        : "border-slate-200"
                    }`}
                  >
                    <p className="break-all font-semibold text-[#1157D8]">
                      {l.destination}
                    </p>
                    <p className="mt-2 text-sm">
                      {l.events} recorded clicks · {l.unique_clickers} unique clickers
                    </p>
                  </button>
                ))}

                {!report.destinations?.length && (
                  <p className="text-sm text-slate-500">
                    Individual destination reporting is unavailable
                    for this campaign.
                  </p>
                )}
              </div>
            </section>

            <section className={panel}>
              <h2 className="text-xl font-bold">
                Recipient analytics
              </h2>

              <div className="mt-4 flex flex-wrap gap-3">
                <select
                  className={control}
                  value={filter}
                  onChange={(e) => choose(e.target.value)}
                >
                  {metrics.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                  {filter === "destination" && (
                    <option value="destination">
                      Selected link clickers
                    </option>
                  )}
                </select>

                <input
                  className={`${control} min-w-0 flex-1`}
                  placeholder="Search name or email"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                />

                <select
                  className={control}
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="name">Sort by name</option>
                  <option value="email">Sort by email</option>
                  <option value="opens">Most opens</option>
                  <option value="clicks">Most clicks</option>
                </select>
              </div>

              <p className="mt-4 text-sm font-bold text-slate-600">
                {filtered.length} matching recipients
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      {["Recipient", "Delivery", "Opens", "Clicks", "Unsubscribed", "Details"].map(
                        (label) => (
                          <th key={label} className="p-3">
                            {label}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {visible.map((r) => (
                      <tr key={r.emailLogId} className="align-top">
                        <td className="p-3">
                          <p className="font-bold">{r.name || "Not set"}</p>
                          <p className="text-xs text-slate-500">{r.email}</p>
                        </td>

                        <td className="p-3 font-semibold">{outcome(r)}</td>
                        <td className="p-3">{r.openCount}</td>
                        <td className="p-3">{r.clickCount}</td>
                        <td className="p-3">
                          {r.unsubscribedAt ? "Yes" : report.legacy ? "Unavailable" : "No"}
                        </td>
                        <td className="p-3">
                          <button
                            className="font-bold text-[#1157D8]"
                            onClick={() =>
                              setExpanded(
                                expanded === r.emailLogId ? "" : r.emailLogId
                              )
                            }
                          >
                            {expanded === r.emailLogId ? "Close" : "View details"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {!filtered.length && (
                <p className="py-8 text-sm text-slate-500">
                  No matching recipient records.
                </p>
              )}

              <div className="mt-5 flex items-center justify-between">
                <button
                  className={control}
                  disabled={page === 0}
                  onClick={() => setPage((v) => v - 1)}
                >
                  Previous
                </button>
                <span className="text-sm">
                  Page {page + 1} of {Math.max(1, Math.ceil(filtered.length / pageSize))}
                </span>
                <button
                  className={control}
                  disabled={(page + 1) * pageSize >= filtered.length}
                  onClick={() => setPage((v) => v + 1)}
                >
                  Next
                </button>
              </div>
            </section>

            {expanded && (() => {
              const r = recipients.find((x) => x.emailLogId === expanded);
              if (!r) return null;

              return (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
                  <section className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-6 shadow-xl">
                    <div className="flex justify-between gap-4">
                      <div>
                        <h2 className="text-2xl font-bold">{r.name || "Recipient"}</h2>
                        <p className="break-all text-sm text-slate-500">{r.email}</p>
                      </div>
                      <button className={control} onClick={() => setExpanded("")}>
                        Close
                      </button>
                    </div>

                    <h3 className="mt-6 font-bold">Delivery evidence</h3>

                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {[
                        ["Accepted", r.acceptedAt],
                        ["Delivered", r.deliveredAt],
                        ["Bounced", r.bouncedAt],
                        ["Failed", r.failedAt],
                        ["Deferred", r.deferredAt],
                        ["Suppressed", r.providerSuppressedAt],
                        ["Unsubscribed", r.unsubscribedAt],
                        ["Complaint", r.complainedAt],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-xl bg-slate-50 p-3">
                          <p className="text-xs font-bold text-slate-500">{label}</p>
                          <p className="mt-1 text-sm">{date(value)}</p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 space-y-2 text-sm">
                      <p>Submission state: {r.status}</p>
                      <p>Attempts: {count(r.attempts)}</p>
                      <p>Recorded failure reason: {r.failureReason || "Not recorded"}</p>
                      <p>Current suppression reason: {r.currentSuppressionReason || "Not recorded"}</p>
                    </div>

                    <h3 className="mt-6 font-bold">
                      Open activity — {r.openCount} recorded events
                    </h3>

                    {(r.openHistory ?? (r.openedAt ? [r.openedAt] : [])).map(
                      (at, i) => (
                        <p key={i} className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">
                          {date(at)}
                        </p>
                      )
                    )}

                    <h3 className="mt-6 font-bold">
                      Click activity — {r.clickCount} recorded events
                    </h3>

                    {r.clickedLinks?.map((l, i) => (
                      <div key={i} className="mt-2 rounded-xl bg-slate-50 p-3">
                        <p className="break-all text-sm font-bold text-[#1157D8]">
                          {l.destination}
                        </p>
                        <p className="mt-1 text-xs">{date(l.clickedAt)}</p>
                      </div>
                    ))}

                    {!r.clickedLinks && r.clicked && (
                      <div className="mt-3 space-y-1 text-sm">
                        <p>Historical App Store clicks: {count(r.appStoreClicks)}</p>
                        <p>Historical Google Play clicks: {count(r.googlePlayClicks)}</p>
                        <p>Historical offer clicks: {count(r.appleFounder20Clicks)}</p>
                        <p>Last recorded click: {date(r.lastClickedAt)}</p>
                      </div>
                    )}
                  </section>
                </div>
              );
            })()}

            <p className="text-xs leading-5 text-slate-500">
              {report.limitations} Timestamps are displayed in Dubai time.
              Rates use provider-accepted recipients as the denominator.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
