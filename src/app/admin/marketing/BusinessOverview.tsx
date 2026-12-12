"use client";

import { useEffect, useState } from "react";
import NewsletterReport from "./NewsletterReport";
import ActivityReport from "./ActivityReport";
import OrganicSocial from "./OrganicSocial";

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
  section: "overview" | "leads" | "acquisition" | "customers" | "newsletter" | "consultations" | "webinars" | "social" | "advertising";
  onNavigate: (section: "overview" | "traffic" | "leads" | "acquisition" | "customers" | "newsletter" | "consultations" | "webinars" | "social" | "advertising" | "revenue") => void;
}) {
  const [report, setReport] = useState<BusinessReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const needsBusiness = !["social", "advertising", "webinars"].includes(section);
  useEffect(() => {
    if (!needsBusiness) return;
    const controller = new AbortController();

    async function load() {
      try {
        const token = await getToken();
        if (controller.signal.aborted) return;
        setLoading(true); setFailed(false);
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
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [getToken, revision, retry, needsBusiness]);

  const snapshotState = { asOf: report?.as_of, loading, failed, refresh: () => setRetry(v => v + 1) };
  if (section === "newsletter") return <NewsletterReport getToken={getToken} revision={revision} audience={report?.newsletter.all_newsletter_contacts} audienceState={snapshotState} />;
  if (section === "webinars") return <ActivityReport getToken={getToken} revision={revision} section="webinars" />;
  if (section === "consultations") return <ActivityReport getToken={getToken} revision={revision} section="consultations" consultation={report?.consultation_acquisition} consultationState={snapshotState} />;

  if (section === "social") return <OrganicSocial getToken={getToken} revision={revision} onBack={() => onNavigate("overview")} />;

  if (section === "advertising") return <section className="mb-6 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm">
    <h2 className="text-2xl font-semibold">Marketing expenditure</h2>
    <p className="mt-3 text-sm text-slate-500">This dashboard has no connected measurement source for these figures. Unavailable does not mean zero.</p>
    <div className="mt-4 grid gap-3 text-sm">{["Advertising spend", "Customer acquisition cost", "Return on advertising spend", "Attributed revenue"].map(label => <p key={label}>{label}: Unavailable</p>)}</div>
  </section>;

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
  const snapshotStatus = <div className="my-4 text-sm text-slate-500">
    <button type="button" onClick={() => setRetry(v => v + 1)} className="mb-3 rounded-lg border border-slate-200 px-4 py-2 text-slate-700">Refresh business snapshot</button>
    {loading && <p role="status">Refreshing business snapshot. Showing the previous snapshot until the request succeeds.</p>}
    {failed && <p role="alert">Refresh unavailable. Showing the previous business snapshot; it has not been newly verified.</p>}
    <p className="text-xs">Business snapshot as of {new Date(report.as_of).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time. Registration and contact counts cover retained records; access and paying status are current at that snapshot. Campaign and date filters do not apply.</p>
  </div>;
  const webinar = report.channel_performance.find(
    row => row.channel === "free_webinar_performance_nutrition"
  );

  const cards = [
    { key: "customers", title: "Verified paying customers", value: format(report.accounts.paying), detail: "Current verified paying subscribers" },
    { key: "acquisition", title: "Eligible app registrations", value: format(report.accounts.registered), detail: "Eligible registered app accounts" },
    { key: "customers", title: "Accounts with app access", value: format(report.accounts.with_access), detail: "Current access, including eligible non-paying accounts" },
    { key: "leads", title: "Consolidated contacts", value: format(report.contacts.unique_contacts), detail: "Deduplicated known contacts across reported sources" },
    { key: "newsletter", title: "Newsletter audience", value: format(report.newsletter.all_newsletter_contacts), detail: "Eligible newsletter contacts" },
    { key: "leads", title: "Contacts without app accounts", value: format(report.contacts.without_app_accounts), detail: "Known contacts without matched app accounts" },
    { key: "consultations", title: "Consultation clients", value: format(consultation?.clients), detail: `${format(consultation?.subsequent_registrations_currently_paying)} subsequent registrants currently paying` },
    { key: "revenue", title: "Revenue", value: "View reports", detail: "Historical payments and commercial attribution" },
    { key: "traffic", title: "Website traffic", value: "Explore traffic", detail: "Visitors, sources and page views" },
    { key: "webinars", title: "Webinars", value: format(webinar?.contacts), detail: "Historical free webinar registrations" },
    { key: "social", title: "Organic social", value: "Explore accounts", detail: "Account performance, content and synchronisation" },
    { key: "advertising", title: "Paid advertising", value: "Not connected", detail: "Spend, acquisition cost and return" },
  ] as const;

  if (section === "overview") {
    return (
      <section className="mb-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold">Performance overview</h2>
            <p className="mt-1 text-sm text-slate-500">Current business figures. Select a report to explore the evidence.</p>
          </div>
        </div>
        {snapshotStatus}
        <p className="mb-5 text-sm text-slate-500">
          Audiences overlap and must not be added together. App access and verified paying status are separate measures.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map(card => (
            <button
              key={card.title}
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
      </section>
    );
  }

  if (section === "customers") {
    const selected = cards.find(card => card.key === section)!;
    const details: [string, number | string | undefined][] =
      [
        ["Verified paying customers", report.accounts.paying],
        ["Eligible app registrations", report.accounts.registered],
        ["Accounts with app access", report.accounts.with_access],
      ];

    return (
      <section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-2xl font-semibold">{selected.title}</h2>
        <p className="mt-2 text-sm text-slate-500">{selected.detail}</p>
        {snapshotStatus}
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
        {section === "customers" && (
          <p className="mt-4 text-xs text-slate-500">
            These account groups overlap. Access does not establish payment; current paying status is separate from historical purchases.
          </p>
        )}

      </section>
    );
  }

  return (
    <>


      {section === "leads" && (
<section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
        <h2 className="text-xl font-semibold">Where are your leads coming from?</h2>
        {snapshotStatus}

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {([
            ["Consolidated contacts", report.contacts.unique_contacts],
            ["Contacts without app accounts", report.contacts.without_app_accounts],
          ] as const).map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200 p-4">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-2 text-3xl font-semibold">{value.toLocaleString("en-GB")}</p>
            </div>
          ))}
        </div>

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
        {snapshotStatus}

        <div className="mt-5 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-lg font-semibold">Consultation acquisition</h3>

          {report.consultation_acquisition ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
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
                  <td className="p-3">{labels[row.source?.trim() || "unknown"] ?? row.source}</td>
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

    </>
  );
}
