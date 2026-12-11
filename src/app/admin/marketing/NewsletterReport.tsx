"use client";

import { useEffect, useState } from "react";
import { selectCampaigns, type NewsletterCampaign, type NewsletterDestination } from "../../../lib/marketing/newsletterPresentation";

const number = (value: number | null | undefined) => value == null ? "Unavailable" : value.toLocaleString("en-GB");
const date = (value: string | null) => value ? new Date(value).toLocaleDateString("en-GB", { timeZone: "Asia/Dubai" }) : "Date unavailable";

export default function NewsletterReport({ getToken, revision, audience, audienceState }: {
  getToken: () => Promise<string>; revision: number; audience?: number;
  audienceState?: { asOf?: string; loading: boolean; failed: boolean; refresh: () => void };
}) {
  const [campaigns, setCampaigns] = useState<NewsletterCampaign[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [updated, setUpdated] = useState<string | null>(null);
  const [campaign, setCampaign] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dates, setDates] = useState("all");
  const [detail, setDetail] = useState<{ campaign: string; destinations: NewsletterDestination[] | null; legacy: boolean; retrievedAt: string } | null>(null);
  const [detailFailed, setDetailFailed] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState<string | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setFailed(false);
      try {
        const response = await fetch("/api/admin/marketing/newsletter", {
          headers: { Authorization: `Bearer ${await getToken()}` }, cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.campaigns)) throw new Error();
        if (!controller.signal.aborted) { setCampaigns(data.campaigns); setUpdated(new Date().toISOString()); }
      } catch { if (!controller.signal.aborted) setFailed(true); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); return () => controller.abort();
  }, [getToken, revision, retry]);

  useEffect(() => {
    if (!campaign) return;
    const controller = new AbortController();
    async function load() {
      setDetailLoading(campaign); setDetailFailed(null);
      try {
        const response = await fetch(`/api/admin/marketing/newsletter?campaign=${encodeURIComponent(campaign)}`, {
          headers: { Authorization: `Bearer ${await getToken()}` }, cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (typeof data.legacy !== "boolean" || !(data.destinations === null || Array.isArray(data.destinations))) throw new Error();
        if (!controller.signal.aborted) setDetail({ ...data, campaign, retrievedAt: new Date().toISOString() });
      } catch { if (!controller.signal.aborted) setDetailFailed(campaign); }
      finally { if (!controller.signal.aborted) setDetailLoading(null); }
    }
    void load(); return () => controller.abort();
  }, [getToken, campaign, revision, retry, detailRetry]);

  const invalidRange = !!(from && to && from > to);
  const selected = selectCampaigns(campaigns ?? [], campaign, dates === "undated" ? "" : from, dates === "undated" ? "" : to, dates);
  const sum = (key: "failed" | "openEvents" | "clickEvents") => selected.some(c => c.analytics[key] == null)
    ? null : selected.reduce((total, c) => total + (c.analytics[key] ?? 0), 0);
  const selectedDetail = detail?.campaign === campaign ? detail : null;
  const field = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white p-3 text-sm";

  return <section className="mb-6 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 className="text-2xl font-semibold">Newsletter performance</h2>
      <button onClick={() => setRetry(v => v + 1)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">Refresh newsletter</button>
    </div>
    <p className="mt-3 text-sm text-slate-500">Current eligible audience: {number(audience)}. Campaign filters below do not change this audience snapshot.</p>
    {audienceState && <div className="mt-2 text-xs text-slate-500">
      {audienceState.loading && <p role="status">Refreshing audience snapshot…</p>}
      {audienceState.failed && <p role="alert">Audience refresh unavailable. {audience === undefined ? "Audience size is unavailable." : "Showing the previous audience snapshot."}</p>}
      {audienceState.asOf && <p>Audience snapshot as of {new Date(audienceState.asOf).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time.</p>}
      <button type="button" onClick={audienceState.refresh} className="mt-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">Refresh audience</button>
    </div>}
    <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <label className="min-w-0 text-sm sm:col-span-2">Campaign
        <select className={field} value={campaign} onChange={e => setCampaign(e.target.value)}>
          <option value="">All reported campaigns</option>
          {(campaigns ?? []).map(c => <option key={c.id} value={c.id}>{c.subject} — {date(c.sent_date)}</option>)}
        </select>
      </label>
      <label className="min-w-0 text-sm">From (Dubai date)<input className={field} type="date" value={from} disabled={dates === "undated"} onChange={e => setFrom(e.target.value)} /></label>
      <label className="min-w-0 text-sm">To (Dubai date)<input className={field} type="date" value={to} disabled={dates === "undated"} onChange={e => setTo(e.target.value)} /></label>
      <label className="min-w-0 text-sm sm:col-span-2">Sending-date coverage
        <select className={field} value={dates} onChange={e => setDates(e.target.value)}>
          <option value="all">Include undated historical campaigns</option>
          <option value="dated">Dated campaigns only</option>
          <option value="undated">Undated historical campaigns only</option>
        </select>
      </label>
      <button className="self-end rounded-lg border border-slate-200 px-4 py-3 text-sm" onClick={() => { setCampaign(""); setFrom(""); setTo(""); setDates("all"); }}>Reset newsletter filters</button>
    </div>
    <p className="mt-3 text-xs text-slate-500">Dates select campaigns by their recorded sending date, inclusively in Dubai time. Engagement remains cumulative for each selected campaign. Undated campaigns are retained unless “Dated campaigns only” is selected; no sending date is inferred.</p>
    {campaigns && <p className="mt-2 text-xs text-slate-500">{dates === "dated"
      ? `${campaigns.filter(c => !c.sent_date && (!campaign || c.id === campaign)).length} undated historical campaigns are excluded by this selection.`
      : `${selected.filter(c => !c.sent_date).length} undated historical campaigns included. Their sending dates cannot be placed within a selected date range.`}</p>}
    {invalidRange && dates !== "undated" && <p className="mt-3" role="alert">From date must not be later than To date.</p>}
    {loading && <p className="mt-4" role="status">{campaigns ? "Updating newsletter results…" : "Loading newsletter campaigns…"}</p>}
    {failed && <p className="mt-4" role="alert">{campaigns ? "Refresh unavailable. Showing previous newsletter results." : "Newsletter campaign reporting unavailable."}</p>}
    {campaigns && (!invalidRange || dates === "undated") && <>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["Selected campaigns", selected.length],
          ["Sending acknowledgements", selected.reduce((n, c) => n + (c.analytics.accepted ?? c.analytics.sent), 0)],
          ["Failed submissions", sum("failed")], ["Recorded open events", sum("openEvents")], ["Recorded click events", sum("clickEvents")],
        ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 p-4">
          <p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-2xl font-semibold">{number(value as number | null)}</p>
        </div>)}
      </div>
      <p className="mt-6 text-xs text-slate-500">Scroll horizontally through campaign results to view all engagement metrics.</p>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Newsletter campaign results; scroll horizontally for all metrics">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b border-slate-200">{["Campaign / recorded sending date", "Acknowledgements", "Confirmed deliveries", "Failed submissions", "Opened recipients", "Clicked recipients", "Open events", "Click events", "Open rate", "Click rate", "Apple store events", "Google Play events", "Apple Founder20 events"].map(label => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
          <tbody>{selected.map(c => {
            const a = c.analytics, sent = a.accepted ?? a.sent;
            return <tr key={c.id} className="border-b border-slate-100">
              <td className="min-w-64 p-3"><button className="text-left font-medium text-blue-700" onClick={() => setCampaign(c.id)}>{c.subject}</button>
                <p className="mt-1 text-xs text-slate-500">{date(c.sent_date)} · {c.legacy ? "Legacy acknowledgements" : "Provider delivery reporting"}</p></td>
              {[sent, c.legacy ? null : a.delivered, a.failed, a.opened, a.clicked, a.openEvents, a.clickEvents].map((value, i) => <td key={i} className="p-3">{number(value)}</td>)}
              <td className="p-3">{sent > 0 ? `${(100 * a.opened / sent).toFixed(1)}%` : "Unavailable"}</td>
              <td className="p-3">{sent > 0 ? `${(100 * a.clicked / sent).toFixed(1)}%` : "Unavailable"}</td>
              {[a.appStoreClicks, a.googlePlayClicks, a.appleFounder20Clicks].map((value, i) => <td key={i} className="p-3">{number(value)}</td>)}
            </tr>;
          })}</tbody>
        </table>
        {!selected.length && <p className="py-5 text-sm text-slate-500">No campaigns match this selection.</p>}
      </div>
    </>}
    <div className="mt-6 rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold">Destination engagement</h3>
      {campaign && <button type="button" onClick={() => setDetailRetry(v => v + 1)} className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">Refresh destinations</button>}
      {!campaign ? <p className="mt-3 text-sm text-slate-500">Select a campaign to view its available destination-level engagement.</p> :
        !selected.some(c => c.id === campaign) ? <p className="mt-3 text-sm text-slate-500">The selected campaign is outside the current date selection.</p> :
        <>
        {detailFailed === campaign && <p className="mt-3" role="alert">{selectedDetail ? "Refresh unavailable. Showing previous destination results." : "Destination analytics unavailable. Refresh to retry."}</p>}
        {detailLoading === campaign && <p className="mt-3" role="status">{selectedDetail ? "Updating campaign destinations…" : "Loading selected campaign destinations…"}</p>}
        {!selectedDetail ? null : selectedDetail.destinations === null ? <p className="mt-3 text-sm text-slate-500">Historical destination-level reporting is unavailable. Recorded store-link events remain shown above; missing direct-link activity cannot be reconstructed.</p> :
        <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr>{["Destination host / category", "Click events", "Recorded recipients for this link"].map(h => <th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead>
          <tbody>{selectedDetail.destinations.map((d, i) => <tr key={d.id} className="border-t border-slate-100"><td className="break-words p-3">Link {i + 1}: {d.destination}<p className="text-xs text-slate-500">{d.category.replaceAll("_", " ")}</p></td><td className="p-3">{number(d.events)}</td><td className="p-3">{number(d.unique_clickers)}</td></tr>)}</tbody>
        </table>{!selectedDetail.destinations.length && <p className="py-3 text-sm text-slate-500">No tracked destinations recorded for this campaign.</p>}</div>}
        {selectedDetail && <p className="mt-3 text-xs text-slate-500">Destination report retrieved {new Date(selectedDetail.retrievedAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time. This timestamp does not date the engagement events.</p>}
        </>}
    </div>
    <p className="mt-4 text-xs text-slate-500">Acknowledgements are not confirmed delivery. Legacy delivery confirmation is unavailable. Recipient counts are per campaign or link and must not be added as globally unique people. Rates use sending acknowledgements; recorded engagement can include automated activity. Store clicks do not establish app installs. Destination URLs are labelled by host to withhold customer-specific paths and query parameters.</p>
    {updated && <p className="mt-3 text-xs text-slate-500">Campaign report retrieved {new Date(updated).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} Dubai time. Retrieval time is not a sending date or a new verification of delivery.</p>}
  </section>;
}
