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
  consultation_acquisition?: {
    clients: number;
    subsequent_app_registrations: number;
    subsequent_registrations_currently_paying: number;
  };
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
  section,
  onNavigate,
}: {
  getToken: () => Promise<string>;
  revision: number;
  section: "overview" | "leads" | "acquisition" | "customers" | "newsletter" | "consultations" | "webinars" | "social" | "advertising" | "revenue";
  onNavigate: (section: "traffic" | "leads" | "acquisition" | "customers" | "newsletter" | "consultations" | "webinars" | "social" | "advertising" | "revenue") => void;
}) {
  const [report, setReport] = useState<BusinessReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [campaigns, setCampaigns] = useState<BusinessReport["newsletter_campaigns"] | null>(null);
  const [campaignsFailed, setCampaignsFailed] = useState(false);
  const overviewReady = report !== null;

  useEffect(() => {
    if (!overviewReady || section !== "newsletter") return;

    const controller = new AbortController();
    setCampaignsFailed(false);

    async function loadCampaigns() {
      try {
        const token = await getToken();
        const response = await fetch("/api/admin/marketing/newsletter", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.campaigns)) throw new Error();

        if (!controller.signal.aborted) setCampaigns(data.campaigns);
      } catch {
        if (!controller.signal.aborted) setCampaignsFailed(true);
      }
    }

    void loadCampaigns();
    return () => controller.abort();
  }, [getToken, overviewReady, revision, retry, section]);

  useEffect(() => {
    const controller = new AbortController();

    setFailed(false);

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
      <section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-xl font-semibold">Business overview</h2>
        <p className="mt-4" role="status">
          {failed
            ? "Business reporting is currently unavailable."
            : "Loading business performance..."}
        </p>
        {failed && (
          <button
            className="mt-4 rounded-lg border border-slate-300 px-4 py-2"
            onClick={() => setRetry(v => v + 1)}
          >
            Refresh
          </button>
        )}
      </section>
    );
  }

  const format = (value: number | undefined) =>
    value == null ? "Unavailable" : value.toLocaleString("en-GB");

  const consultation = report.consultation_acquisition;
  const webinar = report.channel_performance.find(
    row => row.channel === "free_webinar_performance_nutrition"
  );

  const cards = [
    { key: "traffic", title: "Website traffic", value: "Explore traffic", detail: "Visitors, sources and page views" },
    { key: "leads", title: "Lead generation", value: format(report.contacts.without_app_accounts), detail: "Known contacts without app accounts" },
    { key: "acquisition", title: "Customer acquisition", value: format(report.accounts.registered), detail: "Eligible registered app accounts" },
    { key: "customers", title: "Paying customers", value: format(report.accounts.paying), detail: "Verified paying subscribers" },
    { key: "newsletter", title: "Newsletter", value: format(report.newsletter.all_newsletter_contacts), detail: "Eligible newsletter audience" },
    { key: "consultations", title: "Consultations", value: format(consultation?.clients), detail: `${format(consultation?.subsequent_registrations_currently_paying)} currently paying` },
    { key: "webinars", title: "Webinars", value: format(webinar?.contacts), detail: "Historical free webinar registrations" },
    { key: "social", title: "Organic social", value: "Not connected", detail: "Reach, engagement and clicks" },
    { key: "advertising", title: "Paid advertising", value: "Not connected", detail: "Spend, acquisition cost and return" },
    { key: "revenue", title: "Revenue", value: "Unavailable", detail: "Monthly commercial performance" },
  ] as const;

  if (section === "overview") {
    return (
      <section className="mb-8">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-semibold">Performance overview</h2>
            <p className="mt-1 text-sm text-slate-500">Select a report to explore your results.</p>
          </div>
          <button
            onClick={() => setRetry(v => v + 1)}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
          >
            Refresh
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map(card => (
            <button
              key={card.key}
              type="button"
              onClick={() => onNavigate(card.key)}
              className="flex min-h-44 flex-col rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-500 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
            >
              <span className="text-sm font-medium text-blue-700">{card.title}</span>
              <span className="mt-3 text-2xl font-semibold tabular-nums">{card.value}</span>
              <span className="mt-2 text-sm text-slate-500">{card.detail}</span>
              <span className="mt-auto flex w-full justify-between border-t border-slate-200 pt-4 text-xs font-medium">
                View full report <span aria-hidden="true">→</span>
              </span>
            </button>
          ))}
        </div>
        <p className="mt-5 text-xs text-slate-500">
          Updated {new Date(report.as_of).toLocaleString("en-GB", {
            timeZone: "Asia/Dubai",
          })} Dubai time
        </p>
      </section>
    );
  }

  if (section === "customers" || section === "consultations" ||
      section === "webinars" || section === "social" || section === "revenue") {
    const selected = cards.find(card => card.key === section)!;
    const details: [string, number | string | undefined][] =
      section === "customers" ? [
        ["Verified paying subscribers", report.accounts.paying],
        ["Registered app accounts", report.accounts.registered],
        ["Accounts with access", report.accounts.with_access],
      ] : section === "consultations" ? [
        ["Consultation clients", consultation?.clients],
        ["Subsequent app registrations", consultation?.subsequent_app_registrations],
        ["Currently paying", consultation?.subsequent_registrations_currently_paying],
        ["Clients currently paying", consultation && consultation.clients > 0
          ? (100 * consultation.subsequent_registrations_currently_paying / consultation.clients).toFixed(1) + "%"
          : "Unavailable"],
      ] : section === "webinars" ? [
        ["Historical free webinar registrations", webinar?.contacts],
        ["Matched app accounts", webinar?.app_accounts],
        ["Currently paying", webinar?.paying_customers],
      ] : section === "social" ? [
        ["Reach", "Not connected"],
        ["Impressions", "Not connected"],
        ["Engagement", "Not connected"],
        ["Link clicks", "Not connected"],
      ] : [
        ["Monthly revenue", "Unavailable"],
        ["Revenue by acquisition channel", "Unavailable"],
      ];

    return (
      <section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-2xl font-semibold">{selected.title}</h2>
        <p className="mt-2 text-sm text-slate-500">{selected.detail}</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {details.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200 p-5">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-2xl font-semibold">
                {typeof value === "number" ? format(value) : value ?? "Unavailable"}
              </p>
            </div>
          ))}
        </div>
        {section === "consultations" && (
          <p className="mt-4 text-xs text-slate-500">
            Email-matched customers may also appear in other reported acquisition channels.
          </p>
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


      {section === "leads" && (
<section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-xl font-semibold">Where are your leads coming from?</h2>

        <div className="mt-5 grid gap-5">
          {report.channel_performance
            .filter(row => row.channel !== "app_signup")
            .sort((a, b) => b.contacts - a.contacts)
            .map(row => {
              const max = Math.max(
                1,
                ...report.channel_performance
                  .filter(item => item.channel !== "app_signup")
                  .map(item => item.contacts)
              );

              return (
                <div key={row.channel}>
                  <div className="mb-2 flex items-center justify-between gap-4">
                    <span className="font-medium">
                      {labels[row.channel] ?? row.channel ?? "Unknown"}
                    </span>
                    <span className="text-xl font-semibold">
                      {row.contacts.toLocaleString("en-GB")}
                    </span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${100 * row.contacts / max}%` }}
                    />
                  </div>
                </div>
              );
            })}
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Recorded contacts by source. Audiences may overlap.
          Imported contacts have no verified original acquisition channel.
          App-generated newsletter signups are excluded from this chart.
        </p>
      </section>
)}

      {section === "acquisition" && (
<section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-xl font-semibold">Customer acquisition</h2>

        <div className="mt-5 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-semibold">Consultation acquisition</h3>

          {report.consultation_acquisition ? (
            <div className="mt-4 grid grid-cols-3 gap-4">
              {[
                ["Consultation clients", report.consultation_acquisition.clients],
                ["Subsequent app registrations", report.consultation_acquisition.subsequent_app_registrations],
                ["Currently paying", report.consultation_acquisition.subsequent_registrations_currently_paying],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-sm text-slate-700">{label}</p>
                  <p className="mt-2 text-3xl font-semibold">{value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3">Consultation acquisition data unavailable.</p>
          )}

          <p className="mt-4 text-xs text-slate-500">
            Email-matched clients who registered after their consultation registration.
            These customers may also appear in the registration sources below.
          </p>
        </div>

        <h3 className="mt-6 font-semibold">Reported registration sources</h3>
        <p className="mt-2 text-sm text-slate-500">
          Recorded app registration sources and current paying subscribers.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className="p-3">Source</th>
                <th scope="col" className="p-3 text-right">Registrations</th>
                <th scope="col" className="p-3 text-right">Paying</th>
                <th scope="col" className="p-3 text-right">Currently paying %</th>
              </tr>
            </thead>
            <tbody>
              {report.acquisition_sources.map(row => (
                <tr key={row.source} className="border-b border-slate-100">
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

        <p className="mt-4 text-xs text-slate-500">
          Registration sources are self-reported.
          Percentages are current paying proportions, not lifetime conversion rates.
        </p>
      </section>
)}

      {section === "leads" && (
<section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-xl font-semibold">Marketing channel performance</h2>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className="p-3">Channel</th>
                <th scope="col" className="p-3 text-right">Contacts</th>
                <th scope="col" className="p-3 text-right">App accounts</th>
                <th scope="col" className="p-3 text-right">Paying</th>
              </tr>
            </thead>
            <tbody>
              {report.channel_performance.map(row => (
                <tr key={row.channel} className="border-b border-slate-100">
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

        <p className="mt-4 text-xs text-slate-500">
          Matching email addresses establish audience overlap, not confirmed
          acquisition. Channels overlap and must not be added together.
        </p>
      </section>
)}

      {section === "newsletter" && (
<section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-xl font-semibold">Newsletter performance</h2>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {[
            ["Eligible newsletter audience", report.newsletter.all_newsletter_contacts],
            ["Emails accepted for sending", report.newsletter.accepted],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200 p-4">
              <p className="text-sm">{label}</p>
              <p className="mt-2 text-3xl font-semibold">
                {value.toLocaleString("en-GB")}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 overflow-x-auto">
          <h3 className="mb-4 font-semibold">Newsletter campaign results</h3>
          {campaigns !== null ? (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  {["Campaign", "Sent", "Delivered", "Opened", "Open rate", "Clicked", "Click rate", "Apple clicks", "Google clicks"].map(label => (
                    <th key={label} scope="col" className="p-3">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {campaigns.map(c => {
                  const a = c.analytics;
                  const sent = a.accepted ?? a.sent;
                  return (
                    <tr key={c.id} className="border-b border-slate-100">
                      <td className="min-w-64 p-3">
                        <p className="font-medium">{c.subject}</p>
                        <p className="text-xs text-slate-500">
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
            <p role="status">{campaignsFailed ? "Newsletter campaign reporting unavailable." : "Loading newsletter campaign results..."}</p>
          )}
          <p className="mt-4 text-xs text-slate-500">
            Recorded opens and clicks may include automated activity.
            Historical delivery confirmation is unavailable.
            App store clicks do not establish installations.
          </p>
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Accepted emails are cumulative sending acknowledgements,
          not confirmed deliveries or unique recipients.
        </p>
      </section>
)}

      {section === "advertising" && (
<section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-xl font-semibold">Marketing expenditure</h2>
        <div className="mt-4 grid gap-3 text-sm">
          <p>Advertising spend: Not connected</p>
          <p>Customer acquisition cost: Unavailable</p>
          <p>Return on advertising spend: Unavailable</p>
        </div>
      </section>
)}
    </>
  );
}
