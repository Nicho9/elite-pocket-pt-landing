"use client";

import { useEffect, useState } from "react";
import styles from "../_components/Management.module.css";

type BusinessReport = {
  as_of: string;
  accounts: {
    registered: number;
    with_access: number;
    paying: number;
    excluded: number;
  };
  contacts: {
    unique_contacts: number;
    without_app_accounts: number;
  };
  newsletter: {
    all_newsletter_contacts: number;
    lead_only: number;
    accepted: number;
  };
  newsletter_campaigns: {
    id: string;
    subject: string;
    sent_date: string | null;
    legacy: boolean;
    analytics: {
      sent: number;
      accepted?: number;
      delivered?: number;
      opened: number;
      clicked: number;
      appStoreClicks: number;
      googlePlayClicks: number;
    };
  }[];
  acquisition_sources: {
    source: string;
    registrations: number;
    paying_customers: number;
    accounts_with_access: number;
  }[];
  channel_performance: {
    channel: string;
    contacts: number;
    app_accounts: number;
    paying_customers: number;
  }[];
};

const labels: Record<string, string> = {
  instagram_mike_nicholson: "Mike Nicholson Instagram",
  instagram_pocket_pt: "Elite Pocket PT Instagram",
  friend_referral: "Friend referrals",
  facebook: "Facebook",
  other: "Other",
  unknown: "Unknown",
  manual_import: "Imported newsletter contacts",
  app_signup: "Newsletter signups via app",
  landing_waitlist: "Website waitlist",
  consultation_client: "Consultation clients",
  free_webinar_performance_nutrition: "Free nutrition webinar",
  kick_start_consultation: "Kick-start consultations",
  landing_page: "Website newsletter signups",
};

export default function BusinessOverview({
  getToken,
  revision,
}: {
  getToken: () => Promise<string>;
  revision: number;
}) {
  const [report, setReport] = useState<BusinessReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    setFailed(false);
    setReport(null);

    async function load() {
      try {
        const token = await getToken();
        const response = await fetch("/api/admin/marketing/business", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) throw new Error();

        const data = await response.json();

        if (!controller.signal.aborted) setReport(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }

    void load();
    return () => controller.abort();
  }, [getToken, revision, retry]);

  if (!report) {
    return (
      <section className={`${styles.panel} mb-6`}>
        <h2 className="text-xl font-semibold">Business overview</h2>
        <p className="mt-4" role="status">
          {failed
            ? "Business reporting is currently unavailable."
            : "Loading business performance..."}
        </p>
        {failed && (
          <button
            className="mt-4 rounded-lg border border-slate-500 px-4 py-2"
            onClick={() => setRetry(v => v + 1)}
          >
            Refresh
          </button>
        )}
      </section>
    );
  }

  const metrics = [
    ["Newsletter-only leads", report.newsletter.lead_only],
    ["Registered app accounts", report.accounts.registered],
    ["Verified paying subscribers", report.accounts.paying],
    ["Monthly revenue", null],
    ["Unique known contacts", report.contacts.unique_contacts],
    ["Contacts without app accounts", report.contacts.without_app_accounts],
  ] as const;

  return (
    <>
      <section className={`${styles.panel} mb-6`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Business overview</h2>
          <button
            className="rounded-lg border border-slate-500 px-4 py-2"
            onClick={() => setRetry(v => v + 1)}
          >
            Refresh
          </button>
        </div>

        <p className="mt-2 text-sm text-slate-400">
          Existing business records and current verified subscriptions.
          Campaign filters do not apply to these totals.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {metrics.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-700 p-4">
              <p className="text-sm">{label}</p>
              <p className="mt-2 text-3xl font-semibold">
                {value === null ? "Unavailable" : value.toLocaleString("en-GB")}
              </p>
            </div>
          ))}
        </div>

        <p className="mt-4 text-xs text-slate-400">
          Known contacts include overlapping marketing audiences,
          deduplicated by email. They are not all eligible for marketing emails.
        </p>

        <p className="mt-2 text-xs text-slate-400">
          Updated: {new Date(report.as_of).toLocaleString("en-GB", {
            timeZone: "Asia/Dubai",
          })} Dubai time
        </p>
      </section>

      <section className={`${styles.panel} mb-6`}>
        <h2 className="text-xl font-semibold">Customer acquisition</h2>
        <p className="mt-2 text-sm text-slate-400">
          Recorded app registration sources and current paying subscribers.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th scope="col" className="p-3">Source</th>
                <th scope="col" className="p-3 text-right">Registrations</th>
                <th scope="col" className="p-3 text-right">Paying</th>
                <th scope="col" className="p-3 text-right">Currently paying %</th>
              </tr>
            </thead>
            <tbody>
              {report.acquisition_sources.map(row => (
                <tr key={row.source} className="border-b border-slate-800">
                  <td className="p-3">{labels[row.source] ?? row.source}</td>
                  <td className="p-3 text-right">{row.registrations}</td>
                  <td className="p-3 text-right">{row.paying_customers}</td>
                  <td className="p-3 text-right">
                    {row.registrations > 0
                      ? `${(100 * row.paying_customers / row.registrations).toFixed(1)}%`
                      : "Unavailable"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-xs text-slate-400">
          Registration sources are self-reported.
          Percentages are current paying proportions, not lifetime conversion rates.
        </p>
      </section>

      <section className={`${styles.panel} mb-6`}>
        <h2 className="text-xl font-semibold">Marketing channel performance</h2>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                <th scope="col" className="p-3">Channel</th>
                <th scope="col" className="p-3 text-right">Contacts</th>
                <th scope="col" className="p-3 text-right">App accounts</th>
                <th scope="col" className="p-3 text-right">Paying</th>
              </tr>
            </thead>
            <tbody>
              {report.channel_performance.map(row => (
                <tr key={row.channel} className="border-b border-slate-800">
                  <td className="p-3">
                    {labels[row.channel] ?? row.channel ?? "Unknown"}
                  </td>
                  <td className="p-3 text-right">{row.contacts}</td>
                  <td className="p-3 text-right">{row.app_accounts}</td>
                  <td className="p-3 text-right">{row.paying_customers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-xs text-slate-400">
          Matching email addresses establish audience overlap, not confirmed
          acquisition. Channels overlap and must not be added together.
        </p>
      </section>

      <section className={`${styles.panel} mb-6`}>
        <h2 className="text-xl font-semibold">Newsletter performance</h2>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {[
            ["Eligible newsletter audience", report.newsletter.all_newsletter_contacts],
            ["Emails accepted for sending", report.newsletter.accepted],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-700 p-4">
              <p className="text-sm">{label}</p>
              <p className="mt-2 text-3xl font-semibold">
                {value.toLocaleString("en-GB")}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 overflow-x-auto">
          <h3 className="mb-4 font-semibold">Newsletter campaign results</h3>
          {Array.isArray(report.newsletter_campaigns) ? (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  {["Campaign", "Sent", "Delivered", "Opened", "Open rate", "Clicked", "Click rate", "Apple clicks", "Google clicks"].map(label => (
                    <th key={label} scope="col" className="p-3">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.newsletter_campaigns.map(c => {
                  const a = c.analytics;
                  const sent = a.accepted ?? a.sent;
                  return (
                    <tr key={c.id} className="border-b border-slate-800">
                      <td className="min-w-64 p-3">
                        <p className="font-medium">{c.subject}</p>
                        <p className="text-xs text-slate-400">
                          {c.sent_date ? new Date(c.sent_date).toLocaleDateString("en-GB", {
                            timeZone: "Asia/Dubai",
                          }) : "Date unavailable"}
                        </p>
                      </td>
                      <td className="p-3">{sent}</td>
                      <td className="p-3">{a.delivered ?? "Unavailable"}</td>
                      <td className="p-3">{a.opened}</td>
                      <td className="p-3">{sent > 0 ? (100 * a.opened / sent).toFixed(1) + "%" : "Unavailable"}</td>
                      <td className="p-3">{a.clicked}</td>
                      <td className="p-3">{sent > 0 ? (100 * a.clicked / sent).toFixed(1) + "%" : "Unavailable"}</td>
                      <td className="p-3">{a.appStoreClicks}</td>
                      <td className="p-3">{a.googlePlayClicks}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p>Newsletter campaign reporting unavailable.</p>
          )}
          <p className="mt-4 text-xs text-slate-400">
            Recorded opens and clicks may include automated activity.
            Historical delivery confirmation is unavailable.
            App store clicks do not establish installations.
          </p>
        </div>

        <p className="mt-4 text-xs text-slate-400">
          Accepted emails are cumulative sending acknowledgements,
          not confirmed deliveries or unique recipients.
        </p>
      </section>

      <section className={`${styles.panel} mb-6`}>
        <h2 className="text-xl font-semibold">Marketing expenditure</h2>
        <div className="mt-4 grid gap-3 text-sm">
          <p>Advertising spend: Not connected</p>
          <p>Customer acquisition cost: Unavailable</p>
          <p>Return on advertising spend: Unavailable</p>
        </div>
      </section>
    </>
  );
}
