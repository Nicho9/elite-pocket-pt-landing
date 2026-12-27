"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useMarketingNavigation } from "../../../lib/marketing/navigation";
import BusinessOverview from "./BusinessOverview";
import AnalysisParticipant, { ParticipantRow, type Assessment, type Participant } from "./AnalysisParticipant";
import ActivityReport from "./ActivityReport";
import CustomerJourneys from "./CustomerJourneys";
import TrafficAnalytics from "./TrafficAnalytics";
import MarketingDirectorRecommendations from "./MarketingDirectorRecommendations";
import { useAdminAccess } from "../_components/useAdminAccess";
import ManagementState from "../_components/ManagementState";
import styles from "../_components/Management.module.css";

const channels = [
  ["Instagram", "organic", "instagram", "organic_social"],
  ["Facebook", "organic", "facebook", "organic_social"],
  ["TikTok", "organic", "tiktok", "organic_social"],
  ["LinkedIn", "organic", "linkedin", "organic_social"],
  ["YouTube", "organic", "youtube", "organic_social"],
  ["Meta Ads", "meta", "meta", "paid_social"],
  ["Apple Ads", "apple_ads", "apple_ads", "cpc"],
  ["Google Ads", "google_ads", "google", "cpc"],
  ["Newsletter", "newsletter", "newsletter", "email"],
  ["Referral", "referral", "friend", "referral"],
  ["Affiliate", "affiliate", "affiliate", "affiliate"],
  ["Partnership", "partnership", "partner", "partnership"],
];

const destinations = [
  ["/", "Homepage"],
  ["/newsletter", "Newsletter"],
  ["/48-hour-analysis", "48-hour analysis"],
  ["/consultations", "Consultations"],
  ["/vip-webinars", "Webinar catalogue"],
  ["/vip-webinars/post-workout-nutrition", "Post-Workout Nutrition Blueprint"],
  ["/vip-webinars/post-workout-nutrition/register", "Post-Workout webinar registration"],
  ["/elite-band", "Elite Band"],
  ["/how-to", "App tutorials"],
];

type CampaignRecord = {
  link_id: string;
  name: string;
  platform: string;
  tracking_code: string;
  destination_path: string;
  campaign_active: boolean;
  link_active: boolean;
};

type CommercialReport = {
  last_successful_sync: string | null;
  customer_metrics: {
    acquisition_classification: string;
    attribution_status: string;
    refund_status: string;
    customers: number;
    transactions: number;
  }[];
  campaign_metrics: {
    campaign_id: string;
    attribution_status: string;
    customers: number;
  }[];
  monetary_metrics: {
    campaign_id: string | null;
    currency: string;
    attribution_status: string;
    transactions: number;
    verified_purchase_value: string;
  }[];
  archived_campaign_metrics: {
    reporting_month: string;
    campaign_id: string;
    currency: string;
    purchase_count: number;
    purchase_value_at_archival: string;
  }[];
  archived_values_refund_adjusted_after_expiry: boolean;
  unknown_monetary_values: number;
  unknown_refund_status: number;
};

type AcquisitionFunnel = {
  recorded_touchpoints: number;
  observed_sessions: number;
  unique_leads: number;
  newsletter_leads: number;
  webinar_leads: number;
  apple_store_clicks: number;
  google_play_clicks: number;
  likely_app_registrations: number;
  confirmed_paying_customers: number;
  likely_paying_customers: number;
  unattributed_paying_customers: number;
};

type AcquisitionReport = {
  individual_capture_configured?: boolean;
  historical_funnel?: Record<string, number> | null;

  funnel?: AcquisitionFunnel | null;
  scheduler_health?: {
    jobs: {
      name: string;
      enabled: boolean;
      last_run_status: string | null;
      last_started_at: string | null;
      last_finished_at: string | null;
    }[];
  } | null;
  operational_health?: {
    collection_enabled: boolean;
    commercial_sync_status: string;
    last_successful_sync: string | null;
    unknown_payment_values: number;
    unknown_refund_status: number;
    checked_at: string;
  } | null;
  commercial?: CommercialReport | null;
  status: {
    enabled: boolean;
    acquisition_start_at: string | null;
  };
  recorded_touchpoints: number;
  observed_sessions: number;
  aggregate_campaign_requests: number;
  aggregate_campaigns: {
    campaign_id: string;
    request_count: number;
  }[];
  archived_recorded_touchpoints: number;
  archived_campaigns: {
    campaign_key: string;
    recorded_touchpoints: number;
  }[];
  archived_sources: {
    acquisition_channel: string;
    acquisition_source: string;
    evidence_type: string;
    recorded_touchpoints: number;
  }[];
  campaigns: {
    campaign_id: string;
    name: string;
    platform: string;
    recorded_touchpoints: number;
    observed_sessions: number;
  }[];
  sources: {
    acquisition_channel: string;
    acquisition_source: string;
    evidence_type: string;
    recorded_touchpoints: number;
    observed_sessions: number;
  }[];
};

const marketingSections = [
  ["overview", "Overview"],
  ["recommendations", "Marketing Director Recommendations"],
  ["customers", "Paying customers"],
  ["acquisition", "Customer acquisition"],
  ["revenue", "Revenue"],
  ["leads", "Lead generation"],
  ["newsletter", "Newsletter"],
  ["consultations", "Consultations"],
  ["traffic", "Website traffic"],
  ["webinars", "Webinars"],
  ["social", "Organic social"],
  ["advertising", "Paid advertising"],
  ["campaigns", "Campaign management"],
] as const;

type MarketingSection = typeof marketingSections[number][0];

// State for optional sections of the existing report interface. Keep the last
// successful response and its exact query/timestamp together across failures.
function useReportSection<T>(url: string, getToken: () => Promise<string>, enabled: boolean, revision = 0) {
  const [result, setResult] = useState<{ data: T; url: string; retrievedAt: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function load() {
      try {
        const token = await getToken();
        if (controller.signal.aborted) return;
        setLoading(true); setFailed(false);
        const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const body = await response.json();
        if (body.schema_version !== 1 || body.data == null || !Number.isFinite(Date.parse(body.retrieved_at))) throw new Error();
        if (!controller.signal.aborted) setResult({ data: body.data, url, retrievedAt: body.retrieved_at });
      } catch { if (!controller.signal.aborted) setFailed(true); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); return () => controller.abort();
  }, [url, getToken, enabled, revision, retry]);
  return { data: result?.data ?? null, loadedUrl: result?.url, retrievedAt: result?.retrievedAt, loading, failed, selectionChanged: !!result && result.url !== url, refresh: () => setRetry(v => v + 1) };
}
function reportFeedback(state: { data: unknown; retrievedAt?: string; loading: boolean; failed: boolean }, name: string) {
  const generatedAt = state.data && typeof state.data === "object" && "generated_at" in state.data && typeof state.data.generated_at === "string" ? state.data.generated_at : null;
  return <div className="mt-3 text-sm text-slate-500">
    {(state.loading || (!state.data && !state.failed)) && <p role="status">{state.data ? `Refreshing ${name}. Showing previous results.` : `Loading ${name}…`}</p>}
    {state.failed && <p role="alert">{state.data ? `Refresh unavailable. Showing previous ${name}; it has not been newly verified.` : `${name} is temporarily unavailable.`}</p>}
    {state.retrievedAt && <p className="mt-2 text-xs">Report retrieved {new Date(state.retrievedAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time. Retrieval time does not replace source event or synchronisation dates.</p>}
    {generatedAt && Number.isFinite(Date.parse(generatedAt)) && <p className="mt-1 text-xs">Source report generated {new Date(generatedAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time.</p>}
  </div>;
}

const analysisUrl = "/api/admin/marketing/analysis";
function ParticipantDetails({ row, getToken, close }: {
  row: Participant; getToken: () => Promise<string>; close: () => void;
}) {
  const detail = useReportSection<Assessment>(analysisUrl + "?id=" + row.id, getToken, true);
  return <AnalysisParticipant participant={row} data={detail.data} failed={detail.failed} close={close} />;
}

function AnalysisParticipants({ getToken, revision }: { getToken: () => Promise<string>; revision: number }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Participant | null>(null);
  const list = useReportSection<{ rows: Participant[]; more: boolean }>(
    analysisUrl + "?page=" + page, getToken, true, revision,
  );
  const data = list.selectionChanged || list.failed ? null : list.data;
  return <div className="mt-6 border-t border-slate-200 pt-5">
    <h3 className="text-lg font-semibold">Participants</h3>
    {list.failed ? <p role="alert" className="mt-2 text-sm">Unable to load participants. <button onClick={list.refresh} className="font-semibold text-blue-700">Retry</button></p>
      : !data ? <p role="status" className="mt-2 text-sm">Loading participants…</p>
      : data.rows.length === 0 ? <p className="mt-2 text-sm text-slate-500">No participants to show.</p>
      : <table aria-label="48-hour analysis participants" className="mt-3 block w-full text-left md:table">
        <thead className="sr-only bg-slate-50 text-xs font-semibold text-slate-600 md:not-sr-only">
          <tr>{["Name and email", "Registered (Dubai)", "Diary progress", "Submission", "Report delivery", "Details"].map(label =>
            <th key={label} scope="col" className="px-3 py-3">{label}</th>)}</tr>
        </thead>
        <tbody className="block md:table-row-group">{data.rows.map(row =>
          <ParticipantRow key={row.id} row={row} open={() => setSelected(row)} />)}</tbody>
      </table>}
    {(page > 1 || data?.more) && <div className="mt-3 flex items-center justify-end gap-3 text-sm">
      <button disabled={page === 1} onClick={() => setPage(page-1)} className="min-h-10 font-semibold text-blue-700 disabled:text-slate-400">Previous</button>
      Page {page}
      <button disabled={!data?.more} onClick={() => setPage(page+1)} className="min-h-10 font-semibold text-blue-700 disabled:text-slate-400">Next</button>
    </div>}
    {selected && <ParticipantDetails key={selected.id} row={selected} getToken={getToken} close={() => setSelected(null)} />}
  </div>;
}

function MarketingPage() {
  const { navigation, updateNavigation } = useMarketingNavigation();
  const activeSection = navigation.section;
  const setActiveSection = (section: MarketingSection) => updateNavigation(
    section === "social" ? { section, socialTab: "posts", socialPost: "" } : { section }
  );
  const access = useAdminAccess({ preserveNewsletterEditor: true });
  const getBusinessToken = useCallback(async () => {
    if (!access.client) throw new Error("Session unavailable");
    const { data, error } = await access.client.auth.getSession();
    if (error || !data.session) throw new Error("Session unavailable");
    return data.session.access_token;
  }, [access.client]);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState("0");
  const [destination, setDestination] = useState("/");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const submitting = useRef(false);
  const pendingRequest = useRef<{
    fingerprint: string;
    id: string;
  } | null>(null);

  const [history, setHistory] = useState<CampaignRecord[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [offset, setOffset] = useState(0);
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [filterCampaign, setFilterCampaign] = useState("");
  const [reportQuery, setReportQuery] = useState("");
  const [filterError, setFilterError] = useState("");


  const canReport = access.status === "authorized";
  const analysis = useReportSection<Record<string,number>>(analysisUrl, getBusinessToken, canReport && activeSection === "leads", revision);
  const campaignReports = canReport && activeSection === "campaigns";
  const acquisition = useReportSection<AcquisitionReport>("/api/admin/marketing/report?section=acquisition", getBusinessToken, canReport && (activeSection === "campaigns" || activeSection === "revenue"), revision);
  const commercial = useReportSection<CommercialReport>("/api/admin/marketing/report?section=commercial", getBusinessToken, canReport && activeSection === "revenue");
  const funnel = useReportSection<AcquisitionFunnel>("/api/admin/marketing/report?section=funnel" + (reportQuery ? "&" + reportQuery.slice(1) : ""), getBusinessToken, campaignReports);
  const historical = useReportSection<Record<string, number>>("/api/admin/marketing/report?section=historical", getBusinessToken, campaignReports);
  const operations = useReportSection<NonNullable<AcquisitionReport["operational_health"]>>("/api/admin/marketing/report?section=operations", getBusinessToken, campaignReports);
  const scheduler = useReportSection<NonNullable<AcquisitionReport["scheduler_health"]>>("/api/admin/marketing/report?section=scheduler", getBusinessToken, campaignReports);
  const report = acquisition.data;
  const displayedFilters = new URLSearchParams(funnel.loadedUrl?.split("?")[1]);
  const [historyRetry, setHistoryRetry] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyRetrievedAt, setHistoryRetrievedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!campaignReports || !access.client) return;

    const client = access.client;
    const controller = new AbortController();

    async function load() {
      setHistoryLoading(true);
      setHistoryError("");

      try {
        const { data, error } = await client.auth.getSession();
        if (error || !data.session) throw new Error();

        const response = await fetch(
          "/api/admin/marketing/campaigns?offset=" + offset,
          {
            headers: {
              Authorization: "Bearer " + data.session.access_token,
            },
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const result = await response.json();

        if (!response.ok || !Array.isArray(result.campaigns)) {
          throw new Error();
        }

        if (!controller.signal.aborted) {
          setHistory(result.campaigns);
          setHistoryOffset(offset);
          setHistoryRetrievedAt(new Date().toISOString());
        }
      } catch {
        if (!controller.signal.aborted) {
          setHistoryError("Campaign list refresh unavailable. Any displayed campaigns are from the previous successful request.");
        }
      } finally {
        if (!controller.signal.aborted) setHistoryLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [campaignReports, access.client, revision, offset, historyRetry]);


  async function createCampaign(event: FormEvent) {
    event.preventDefault();

    if (
      submitting.current ||
      access.status !== "authorized" ||
      !access.client
    ) return;

    submitting.current = true;
    setBusy(true);
    setError("");
    setLink("");
    setCopied(false);

    try {
      const { data, error: authError } =
        await access.client.auth.getSession();

      if (authError || !data.session) {
        throw new Error("Your session has expired.");
      }

      const selected = channels[Number(channel)];

      const campaign = name.trim().toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 100);

      if (!campaign) {
        throw new Error("Enter a campaign name using letters or numbers.");
      }

      const fingerprint = JSON.stringify([
        name.trim(), channel, destination, campaign
      ]);

      if (pendingRequest.current?.fingerprint !== fingerprint) {
        pendingRequest.current = {
          fingerprint,
          id: crypto.randomUUID(),
        };
      }

      const response = await fetch(
        "/api/admin/marketing/campaigns",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + data.session.access_token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            requestId: pendingRequest.current.id,
            name: name.trim(),
            platform: selected[1],
            source: selected[2],
            medium: selected[3],
            destination,
            campaign,
          }),
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Campaign creation failed.");
      }

      if (
        typeof result.tracking_code !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(result.tracking_code)
      ) {
        throw new Error("Invalid tracking link response.");
      }

      setLink(
        "https:" + "//www.elitepocketpt.com/go/" +
        result.tracking_code
      );
      pendingRequest.current = null;
      setOffset(0);
      setRevision(value => value + 1);

    } catch (err) {
      setError(err instanceof Error ? err.message : "Campaign creation failed.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (access.status !== "authorized") {
    return <ManagementState error={access.error} onRetry={access.retry} />;
  }

  const compactHeader = activeSection === "recommendations" || activeSection === "advertising" || activeSection === "social";
  const fieldStyle = "w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900";

  return (
    <main className={compactHeader ? "min-h-screen bg-slate-50 px-3 py-4 text-slate-900 sm:px-6 lg:px-10" : "min-h-screen bg-slate-50 px-5 py-10 text-slate-900 md:px-10"}>
      <div className={activeSection === "social" ? "mx-auto max-w-[1600px]" : styles.container}>
        <div className={compactHeader ? "sr-only" : "mb-8 flex flex-wrap items-center justify-between gap-5"}>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-blue-700">Customer acquisition</p>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Marketing</h1>
            <p className="mt-2 text-sm text-slate-500">
              Understand your leads, customer acquisition and commercial performance.
            </p>
          </div>
        </div>

        {compactHeader && <nav aria-label="Marketing reports" className="mb-4 lg:hidden">
          <select aria-label="Marketing report" value={activeSection}
            onChange={event => setActiveSection(event.target.value as MarketingSection)}
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-800">
            {marketingSections.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </nav>}
        <nav aria-label="Marketing reports"
          className={compactHeader ? "mb-5 hidden flex-wrap gap-1 border-b border-slate-200 pb-3 lg:flex" : "mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-4"}>
          {marketingSections.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-current={activeSection === key ? "page" : undefined}
              onClick={() => setActiveSection(key)}
              className={`rounded-lg ${compactHeader ? "px-3 py-2" : "px-4 py-2.5"} text-sm font-medium transition-colors ${
                activeSection === key
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {activeSection === "leads" && <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-xl font-bold">48-hour analysis</h2>
          <p className="mt-1 text-sm text-slate-600">Diaries opened in the last 30 days. Delivery requires a signed provider event.</p>
          {analysis.data && <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {[["registrations","Registrations"],["completed","Submitted diaries"],["accepted","Reports accepted"],
              ["delivered","Reports delivered"],["failed","Reports needing review"],["converted","Matched purchases"]].map(([key,label])=>
              <div className="rounded-lg bg-slate-50 p-3" key={key}><dt className="text-sm text-slate-600">{label}</dt>
                <dd className="mt-2 text-2xl font-semibold">{analysis.data?.[key]??"—"}</dd></div>)}
          </dl>}
          <p className="mt-3 text-xs text-slate-600">Purchases count consenting diaries with a matching first non-refunded purchase after submission in main-project commercial reporting. Independent guest orders are outside this match. A match does not establish causation.</p>
          {reportFeedback(analysis,"48-hour analysis")}
          {analysis.failed&&<button onClick={analysis.refresh}>Retry</button>}
          <AnalysisParticipants getToken={getBusinessToken} revision={revision} />
        </section>}

        {activeSection === "traffic" && (
          <TrafficAnalytics getToken={getBusinessToken} />
        )}

        {activeSection === "recommendations" && <MarketingDirectorRecommendations getToken={getBusinessToken} />}

        {activeSection !== "traffic" &&
          activeSection !== "recommendations" &&
          activeSection !== "campaigns" &&
          activeSection !== "revenue" && (
          <BusinessOverview
            getToken={getBusinessToken}
            revision={revision}
            section={activeSection}
            onNavigate={setActiveSection}
          />
        )}

        {(activeSection === "acquisition" || activeSection === "customers") && (
          <CustomerJourneys getToken={getBusinessToken} />
        )}

        {activeSection === "revenue" && (
        <>
        <ActivityReport section="payments" getToken={getBusinessToken} revision={revision} />
        <section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
          <h2 className="text-xl font-semibold">
            Commercial attribution reporting
          </h2>

          <p className="mt-3 text-sm text-slate-500">
            Acquisition classifications and available purchase values in their original currencies.
            These are not verified historical payment totals, net revenue or revenue attributable to a marketing channel.
          </p>
          <button type="button" onClick={commercial.refresh}
            className="mt-4 rounded-lg border border-slate-200 px-4 py-2 text-sm">
            Refresh commercial report
          </button>
          {reportFeedback(commercial, "commercial report")}
          <p className="mt-3 text-xs text-slate-500">All retained commercial attribution records. Campaign and date filters do not apply. Attributed revenue: Unavailable.</p>

          {!commercial.data ? null : !commercial.data.last_successful_sync ? (
            <p className="mt-4">
              Awaiting initial commercial synchronisation.
            </p>
          ) : (
            <div className="mt-5 grid gap-6">
              <p className="text-sm text-slate-500">
                Last synchronised: {
                  new Date(
                    commercial.data.last_successful_sync
                  ).toLocaleString("en-GB", {
                    timeZone: "Asia/Dubai"
                  })
                } Dubai time
              </p>

              <h3 className="font-semibold">
                Verified first-observed purchase values
              </h3>

              {commercial.data.monetary_metrics.length === 0 &&
                <p>No eligible purchase values recorded.</p>}

              {commercial.data.monetary_metrics.map(row => (
                <div
                  key={JSON.stringify([
                    row.campaign_id,
                    row.currency,
                    row.attribution_status
                  ])}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <p className="font-semibold">
                    {row.currency} {row.verified_purchase_value}
                  </p>
                  <p className="capitalize">
                    Recorded acquisition match: {row.attribution_status}
                  </p>
                  <p className="text-sm">
                    {report?.campaigns.find(c =>
                      c.campaign_id === row.campaign_id
                    )?.name ?? "Unassigned campaign"}
                  </p>
                  <p>{row.transactions} transactions</p>
                </div>
              ))}

              <h3 className="font-semibold">
                Archived campaign purchase values
              </h3>

              {commercial.data.archived_campaign_metrics.length === 0 &&
                <p>No archived commercial activity.</p>}

              {commercial.data.archived_campaign_metrics.map(row => (
                <div
                  key={JSON.stringify([
                    row.reporting_month,
                    row.campaign_id,
                    row.currency
                  ])}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <p className="font-semibold">
                    {report?.campaigns.find(c =>
                      c.campaign_id === row.campaign_id
                    )?.name ?? "Historical campaign"}
                  </p>
                  <p className="text-sm">
                    {row.reporting_month.slice(0, 7)}
                  </p>
                  <p>{row.purchase_count} archived purchases</p>
                  <p>
                    {row.currency} {row.purchase_value_at_archival}
                  </p>
                </div>
              ))}

              <p className="text-sm text-slate-500">
                Historical values reflect verified purchase values at
                archival. Subsequent refunds are not reflected.
                These values are not current net revenue.
              </p>

              <h3 className="font-semibold">
                Customer acquisition
              </h3>

              <div className="grid gap-4 sm:grid-cols-3">
                {["confirmed", "candidate", "unattributed"].map(status => (
                  <div key={status}
                    className="rounded-xl border border-slate-200 p-4">
                    <p>{
                      ({
                        confirmed: "Confirmed conversions",
                        candidate: "Likely conversions",
                        unattributed: "Unknown acquisition source"
                      } as Record<string, string>)[status]
                    }</p>
                    <p className="mt-2 text-3xl font-semibold">
                      {commercial.data!.customer_metrics
                        .filter(row =>
                          row.acquisition_classification ===
                            "first_observed_purchase" &&
                          row.attribution_status === status &&
                          row.refund_status === "not_refunded"
                        )
                        .reduce((sum, row) => sum + row.customers, 0)
                        .toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>

              <h3 className="font-semibold">
                Returning customer transactions
              </h3>

              <p className="text-2xl font-semibold">
                {commercial.data.customer_metrics
                  .filter(row =>
                    row.acquisition_classification ===
                      "returning_customer" &&
                    row.refund_status === "not_refunded"
                  )
                  .reduce((sum, row) => sum + row.transactions, 0)
                  .toLocaleString()}
              </p>

              <h3 className="font-semibold">
                Campaign conversions
              </h3>

              {commercial.data.campaign_metrics.length === 0 &&
                <p>No campaign conversions recorded.</p>}

              {commercial.data.campaign_metrics.map(row => (
                <div
                  key={row.campaign_id + row.attribution_status}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <p className="font-semibold">
                    {report?.campaigns.find(c =>
                      c.campaign_id === row.campaign_id
                    )?.name ?? "Campaign unavailable"}
                  </p>
                  <p className="capitalize">
                    {row.attribution_status}: {row.customers} customers
                  </p>
                </div>
              ))}

              <div className="text-sm text-slate-500">
                <p>
                  Unknown purchase values:
                  {" "}{commercial.data.unknown_monetary_values}
                </p>
                <p>
                  Unknown refund status:
                  {" "}{commercial.data.unknown_refund_status}
                </p>
                <p className="mt-3">
                  Acquisition figures represent first observed paid
                  purchases, not guaranteed first-ever purchases.
                  Likely conversions are based on matching email addresses and are not independently confirmed.
                  Purchase values are not net revenue or profit.
                  Currencies are reported separately.
                </p>
              </div>
            </div>
          )}
        </section>
        </>
        )}

        <div hidden={activeSection !== "campaigns"}>

        <details className="mb-6">
          <summary className="cursor-pointer rounded-xl border border-slate-200 p-4 font-semibold">
            Operational tracking and system health
          </summary>
          <div className="mt-4">
        <section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
          <h2 className="text-xl font-semibold">Tracked campaign activity</h2>

            <div className="mt-4 rounded-xl border border-slate-200 p-4">
              <h3 className="font-semibold">Archived campaign tracking activity</h3>
              <button type="button" onClick={historical.refresh} className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">Refresh archived activity</button>
              {reportFeedback(historical, "archived tracking activity")}
              <p className="mt-2 text-xs text-slate-500">
                Archived retained counts outside the identifiable
                retention period. Date and campaign filters do not apply.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {[
                  ["Apple Store clicks", "app_store_clicked"],
                  ["Google Play clicks", "google_play_clicked"],
                  ["Lead registration observations", "lead_registration_observations"],
                  ["Likely app registrations", "app_registered"]
                ].map(([label, key]) => (
                  <div key={key}>
                    <p className="text-sm">{label}</p>
                    <p className="text-2xl font-semibold">
                      {historical.data?.[key]?.toLocaleString() ?? "Unavailable"}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          <p className="mt-2 text-sm text-slate-500">
            Retained campaign tracking records. These are separate from website visitors, current business snapshots and customer-reported acquisition.
          </p>

          <form
            className="mt-5 grid gap-4 sm:grid-cols-2"
            onSubmit={event => {
              event.preventDefault();
              if (filterFrom && filterTo && filterFrom > filterTo) {
                setFilterError("Start date must precede the end date.");
                return;
              }
              setFilterError("");
              const params = new URLSearchParams();
              if (filterFrom) params.set("from", filterFrom);
              if (filterTo) params.set("to", filterTo);
              if (filterCampaign) params.set("campaign", filterCampaign);
              const next = params.size ? "?" + params.toString() : "";
              if (next === reportQuery) funnel.refresh();
              setReportQuery(next);
            }}
          >
            <label className="grid gap-2">
              From date
              <input
                type="date"
                value={filterFrom}
                onChange={event => setFilterFrom(event.target.value)}
                className={fieldStyle}
              />
            </label>

            <label className="grid gap-2">
              To date
              <input
                type="date"
                value={filterTo}
                onChange={event => setFilterTo(event.target.value)}
                className={fieldStyle}
              />
            </label>

            <label className="grid gap-2">
              Campaign
              <select
                value={filterCampaign}
                onChange={event => setFilterCampaign(event.target.value)}
                className={fieldStyle}
              >
                <option value="">All campaigns</option>
                {report?.campaigns.map(campaign => (
                  <option
                    key={campaign.campaign_id}
                    value={campaign.campaign_id}
                  >
                    {campaign.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-wrap items-end gap-3">
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white"
              >
                Apply filters
              </button>
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-5 py-3"
                onClick={() => {
                  setFilterFrom("");
                  setFilterTo("");
                  setFilterCampaign("");
                  setFilterError("");
                  if (!reportQuery) funnel.refresh();
                  setReportQuery("");
                }}
              >
                Reset
              </button>
            </div>

            {filterError && <p role="alert">{filterError}</p>}
          </form>

          <p className="mt-3 text-xs text-slate-500">
            Date and campaign filters apply only to the tracking figures below. Dates are inclusive Dubai calendar dates; the server uses an exclusive midnight boundary after the To date. They do not filter archived summaries, campaign lists, commercial reports or current business snapshots.
          </p>

          <button type="button" onClick={funnel.refresh} className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-sm">Refresh tracking activity</button>
          {reportFeedback(funnel, "tracking activity")}
          {funnel.selectionChanged && <p className="mt-3 text-sm text-amber-700" role="status">Requested filters have not loaded. The figures below still use the previous displayed selection.</p>}
          {funnel.data && <p className="mt-3 text-xs text-slate-500">Displayed tracking dates: {displayedFilters.get("from") || "Earliest retained date"} to {displayedFilters.get("to") || "Latest retained date"} (Dubai, inclusive). Displayed campaign: {displayedFilters.get("campaign") ? report?.campaigns.find(c => c.campaign_id === displayedFilters.get("campaign"))?.name ?? "Selected campaign (name unavailable)" : "All campaigns"}.</p>}
          {funnel.data && (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {([
                ["Observed sessions", "observed_sessions"],
                ["Marketing touchpoints", "recorded_touchpoints"],
                ["Unique marketing leads", "unique_leads"],
                ["Newsletter leads", "newsletter_leads"],
                ["Webinar leads", "webinar_leads"],
                ["Apple App Store clicks", "apple_store_clicks"],
                ["Google Play clicks", "google_play_clicks"],
                ["Likely app registrations", "likely_app_registrations"],
                ["Confirmed paying customers", "confirmed_paying_customers"],
                ["Likely paying customers", "likely_paying_customers"],
                ["Unknown acquisition source", "unattributed_paying_customers"]
              ] as [string, keyof AcquisitionFunnel][]).map(([label, key]) => (
                <div key={key}
                  className="rounded-xl border border-slate-200 p-4">
                  <p className="text-sm">{label}</p>
                  <p className="mt-2 text-3xl font-semibold">
                    {funnel.data![key].toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}

          <p className="mt-4 text-xs text-slate-500">
            These are retained-record activity counts, not a single
            sequential customer cohort. Campaign participation can overlap.
            Store clicks are not installations. Paying customers represent
            eligible first observed purchases.
          </p>
        </section>

        <section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mb-6`}>
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-xl font-semibold">Acquisition overview</h2>
            <button
              type="button"
              onClick={acquisition.refresh}
              className="rounded-lg border border-slate-300 px-4 py-2"
            >
              Refresh
            </button>
          </div>

          {reportFeedback(acquisition, "acquisition overview")}
          <p className="mt-3 text-xs text-slate-500">All retained and archived campaign activity. The funnel filters above do not apply.</p>

            <div className="mt-5 grid gap-6">
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="font-semibold">System health</h3>

                <button type="button" onClick={scheduler.refresh} className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">Refresh schedule status</button>
                {reportFeedback(scheduler, "schedule status")}
                <div className="mt-3 grid gap-2 text-sm">
                  {!scheduler.data ? (
                    <p>Scheduler monitoring unavailable</p>
                  ) : scheduler.data.jobs.length === 0 ? (
                    <p>Marketing schedules not installed</p>
                  ) : scheduler.data.jobs.map(job => (
                    <div key={job.name}
                      className="rounded-lg border border-slate-200 p-3">
                      <p className="font-medium">
                        {job.name === "eppt-marketing-commercial-sync"
                          ? "Commercial synchronisation"
                          : "Daily privacy and retention"}
                      </p>
                      <p>
                        Schedule: {job.enabled ? "Enabled" : "Disabled"}
                      </p>
                      <p>
                        Last execution: {
                          job.last_run_status ?? "Not yet executed"
                        }
                      </p>
                      {job.last_finished_at && <p className="text-xs">Last finished {new Date(job.last_finished_at).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time.</p>}
                      {job.last_run_status === "failed" && (
                        <p role="alert">
                          Execution failed — investigation required
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <button type="button" onClick={operations.refresh} className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">Refresh operational status</button>
                {reportFeedback(operations, "operational status")}
                {!operations.data ? (
                  <p role="status">Monitoring unavailable</p>
                ) : (
                  <div className="mt-2 grid gap-2 text-sm">
                    <p className="text-xs">Operational snapshot checked {new Date(operations.data.checked_at).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time.</p>
                    <p>
                      Commercial synchronisation: {
                        ({
                          disabled: "Disabled",
                          awaiting_initial_sync: "Awaiting initial synchronisation",
                          overdue: "Overdue — investigation required",
                          recent: "Recently synchronised"
                        } as Record<string, string>)[
                          operations.data.commercial_sync_status
                        ] ?? "Unknown"
                      }
                    </p>
                    <p>
                      Missing payment values: {
                        operations.data.unknown_payment_values ?? "Unavailable"
                      }
                    </p>
                    <p>
                      Unconfirmed refund status: {
                        operations.data.unknown_refund_status ?? "Unavailable"
                      }
                    </p>
                  </div>
                )}
              </div>

              {report && <>
              <p className="text-sm">
                Acquisition collection configured: {report.status.enabled ? "Enabled" : "Disabled"}
              </p>

              <p className="text-sm text-slate-500">{report.individual_capture_configured === false ? "Individual website session capture is not enabled in this website configuration. Zero tracked sessions does not mean zero website visitors." : report.individual_capture_configured === true ? "Individual session capture is enabled in configuration; this does not establish successful collection. Session figures count only retained tracking records." : "Individual session capture configuration is unavailable. Session figures count only retained tracking records."}</p>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 p-4">
                  <p>Campaign link requests</p>
                  <p className="mt-2 text-3xl font-semibold">
                    {report.aggregate_campaign_requests.toLocaleString()}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Aggregate measurement without individual tracking.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <p>Recorded touchpoints</p>
                  <p className="mt-2 text-3xl font-semibold">
                    {(
                      report.recorded_touchpoints +
                      report.archived_recorded_touchpoints
                    ).toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <p>Retained-record sessions</p>
                  <p className="mt-2 text-3xl font-semibold">
                    {report.observed_sessions.toLocaleString()}
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-500">
                Campaign requests may include bots, previews and repeat visits.
                They are not unique visitors or verified conversions.
                Touchpoint totals include retained and archived activity.
                Session counts exclude archived records and are not unique
                people. Verified purchase values are reported separately.
              </p>

              <h3 className="font-semibold">Campaign performance</h3>

              {report.campaigns.length === 0 && <p>No campaigns yet.</p>}

              {report.campaigns.map(item => (
                <div key={item.campaign_id}
                  className="rounded-xl border border-slate-200 p-4">
                  <p className="font-semibold">{item.name}</p>
                  <p className="text-sm">{item.platform}</p>
                  <p>{(
                    report.aggregate_campaigns.find(
                      row => row.campaign_id === item.campaign_id
                    )?.request_count ?? 0
                  ).toLocaleString()} campaign link requests</p>
                  <p>{(
                    item.recorded_touchpoints +
                    (report.archived_campaigns.find(
                      archived => archived.campaign_key === item.campaign_id
                    )?.recorded_touchpoints ?? 0)
                  ).toLocaleString()} retained and archived touchpoints</p>
                  <p>{item.observed_sessions} observed sessions</p>
                </div>
              ))}

              <h3 className="font-semibold">Archived acquisition sources</h3>

              {report.archived_sources.length === 0 && (
                <p>No archived activity.</p>
              )}

              {report.archived_sources.map(item => (
                <div
                  key={JSON.stringify([
                    item.acquisition_channel,
                    item.acquisition_source,
                    item.evidence_type
                  ])}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <p className="font-semibold">
                    {item.acquisition_source}
                  </p>
                  <p className="text-sm">
                    {item.acquisition_channel} · {item.evidence_type}
                  </p>
                  <p>{item.recorded_touchpoints.toLocaleString()} archived touchpoints</p>
                </div>
              ))}

              <h3 className="font-semibold">Retained acquisition sources</h3>

              {report.sources.length === 0 && (
                <p>No acquisition activity recorded.</p>
              )}

              {report.sources.map(item => (
                <div
                  key={JSON.stringify([
                    item.acquisition_channel,
                    item.acquisition_source,
                    item.evidence_type
                  ])}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <p className="font-semibold">
                    {item.acquisition_source || "Unknown"}
                  </p>
                  <p className="text-sm">
                    {item.acquisition_channel} · {item.evidence_type}
                  </p>
                  <p>{item.recorded_touchpoints} touchpoints</p>
                  <p>{item.observed_sessions} observed sessions</p>
                </div>
              ))}
              </>}
            </div>
        </section>



          </div>
        </details>

        <section className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm">
          <h2 className="mb-6 text-xl font-semibold">
            Create campaign link
          </h2>

          <form onSubmit={createCampaign} className="grid max-w-2xl gap-5">
            <label className="grid gap-2">
              Campaign name
              <input
                required
                maxLength={200}
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Post-workout nutrition campaign"
                className={fieldStyle}
              />
            </label>

            <label className="grid gap-2">
              Marketing channel
              <select
                value={channel}
                onChange={e => setChannel(e.target.value)}
                className={fieldStyle}
              >
                {channels.map((item, index) =>
                  <option key={index} value={index}>{item[0]}</option>
                )}
              </select>
            </label>

            <label className="grid gap-2">
              Destination
              <select
                value={destination}
                onChange={e => setDestination(e.target.value)}
                className={fieldStyle}
              >
                {destinations.map(([path, title]) =>
                  <option key={path} value={path}>{title}</option>
                )}
              </select>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Creating..." : "Generate tracking link"}
            </button>

            {error && <p role="alert" className="text-red-700">{error}</p>}

            {link && (
              <div className="grid gap-3 rounded-xl border border-slate-300 p-4">
                <label htmlFor="tracking-link">Your tracking link</label>
                <input
                  id="tracking-link"
                  readOnly
                  value={link}
                  className={fieldStyle}
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      setCopied(true);
                    } catch {
                      setError("Copy the link manually from the field.");
                    }
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2"
                >
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
            )}
          </form>
        </section>

        <section className={`rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm mt-6`}>
          <h2 className="mb-4 text-xl font-semibold">
            Campaign history
          </h2>

          <button type="button" onClick={() => setHistoryRetry(v => v + 1)} className="mb-3 rounded-lg border border-slate-200 px-4 py-2 text-sm">Refresh campaign list</button>
          <p className="mb-3 text-xs text-slate-500">Campaign definitions, independent of tracking date and campaign filters.</p>
          {historyLoading && <p role="status">{historyRetrievedAt ? "Refreshing campaign list. Showing the previous page until the request succeeds." : "Loading campaigns..."}</p>}
          {historyRetrievedAt && <p className="mb-3 text-xs text-slate-500">Displayed list page {historyOffset / 100 + 1}. Retrieved {new Date(historyRetrievedAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time.</p>}

          {historyError && (
            <div role="alert">
              <p>{historyError}</p>
              <button onClick={() => setHistoryRetry(v => v + 1)}>
                Retry
              </button>
            </div>
          )}

          {!historyLoading && !historyError && history.length === 0 && (
            <p>No campaigns on this page.</p>
          )}

          {history.map(item => {
            const url = "https:" + "//www.elitepocketpt.com/go/" +
              item.tracking_code;

            return (
              <article key={item.link_id}
                className="mb-3 grid gap-2 rounded-xl border border-slate-200 p-4">
                <h3 className="font-semibold">{item.name}</h3>
                <p className="text-sm">
                  {item.platform} · {item.destination_path}
                </p>
                <p className="text-sm">
                  {item.campaign_active && item.link_active
                    ? "Active" : "Disabled"}
                </p>
                <input readOnly value={url}
                  aria-label={`Tracking link for ${item.name}`}
                  className={fieldStyle} />
                <button type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(url);
                    } catch {
                      setError("Copy the tracking link manually.");
                    }
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2">
                  Copy link
                </button>
              </article>
            );
          })}

          <div className="flex gap-4">
            <button disabled={historyOffset === 0 || historyLoading || historyOffset !== offset}
              onClick={() => setOffset(v => Math.max(0, v - 100))}>
              Previous
            </button>
            <button disabled={history.length < 100 || historyLoading || historyOffset !== offset}
              onClick={() => setOffset(v => v + 100)}>
              Next
            </button>
          </div>
        </section>
        </div>
      </div>
    </main>
  );
}

export default function MarketingDashboardPage() {
  return <Suspense fallback={<p role="status" className="p-6">Loading Marketing dashboard…</p>}><MarketingPage /></Suspense>;
}
