"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import PostOverview from "./PostOverview";
import { reelNumbers, type ReelIdea } from "../../../lib/marketing/reelReview";
import type { PostPublication, OriginalPost } from "../../../lib/marketing/organicPosts";
import { useMarketingNavigation } from "../../../lib/marketing/navigation";
import { refreshMessage, syncLabel, periodComparison, publicationComparison, datedMeasurements, safePublicationUrl, type Comparison, latestFollowers, accountMeasurements, comparisonGroup, dubaiDate, filterPublications, lifetimeMetric, metricLabel,
  metricValue, reportingRange, retentionSeries, type CurvePoint, type DateRange, type Measurement,
  type Period, type Publication, type SocialAccount } from "../../../lib/marketing/organic";

const box = "min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_2px_5px_0_#0f172a05]";
const control = "min-h-10 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800";
const time = (v?: string | null) => v ? new Date(v).toLocaleString("en-GB", { timeZone: "Asia/Dubai" }) + " Dubai" : "Unavailable";
type Base = { retrieved_at: string };
type Loader<T> = { data: T | null; loading: boolean; failed: boolean; refresh: () => void };
function useReport<T>(path: string | null, getToken: () => Promise<string>, revision = 0): Loader<T> {
  const [saved, setSaved] = useState<{ path: string; data: T } | null>(null);
  const [state, setState] = useState({ path: "", loading: false, failed: false });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    async function load() {
      setState({ path: path!, loading: true, failed: false });
      try {
        const token = await getToken();
        if (controller.signal.aborted) return;
        const r = await fetch(path!, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal });
        if (!r.ok) throw new Error("Reporting unavailable");
        const data = await r.json();
        if (!controller.signal.aborted) { setSaved({ path: path!, data }); setState({ path: path!, loading: false, failed: false }); }
      } catch {
        if (!controller.signal.aborted) setState({ path: path!, loading: false, failed: true });
      }
    }
    void load();
    return () => controller.abort();
  }, [path, getToken, revision, retry]);
  return { data: saved?.path === path ? saved.data : null, loading: !!path && (state.path !== path || state.loading),
    failed: state.path === path && state.failed, refresh: () => setRetry(v => v + 1) };
}
function TodayReel({ getToken, revision }: { getToken: () => Promise<string>; revision: number }) {
  const [day, setDay] = useState(() => dubaiDate(new Date()));
  const report = useReport<{ day: string; brief: ReelIdea | null }>(
    "/api/admin/marketing/recommendations?view=today-reel", getToken, revision + Number(day.replaceAll("-", ""))
  );
  const refresh = report.refresh;
  const missing = !report.data?.brief || report.failed;
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date(), today = dubaiDate(now);
      if (today !== day) setDay(today);
      else if (!document.hidden && missing && !report.loading) {
        // The author runs at 06:30 Dubai. Check private storage only, not the provider.
        const minutes = (now.getUTCHours() + 4) % 24 * 60 + now.getUTCMinutes();
        if (minutes >= 390 && minutes < 420) refresh();
      }
    }, 60000);
    return () => window.clearInterval(timer);
  }, [day, missing, report.loading, refresh]);
  const brief = report.data?.day === day && !report.failed ? report.data.brief : null;
  return <aside className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-sm text-slate-800 wrap-anywhere" aria-label="Today’s Reel recommendation">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold text-blue-800">Today’s Reel recommendation</h3>
      <button type="button" disabled={report.loading} className="font-medium text-blue-700" onClick={refresh}>Refresh idea</button>
    </div>
    {brief ? <>
      <h4 className="mt-2 text-xl font-semibold">{brief.topic}</h4>
      <p className="mt-1">{brief.idea}</p>
      <p className="mt-2"><strong>Why today: </strong>{brief.why}</p>
      {(brief.action || brief.measure) && <details className="mt-3">
        <summary className="cursor-pointer font-medium text-blue-800">What to try and how to judge it</summary>
        {brief.action && <p className="mt-2">{brief.action}</p>}
        {brief.measure && <p className="mt-2">{brief.measure}</p>}
      </details>}
    </> : <p className="mt-2" role="status">{report.failed ? "Couldn’t load today’s recommendation." :
      report.loading ? "Checking today’s recommendation…" : "No recommendation yet for today. Daily review: 06:30 Dubai."}</p>}
  </aside>;
}

type ReelProps = { getToken: () => Promise<string>; revision: number };
const decimal = (v?: number | null, unit = "") => v == null ? "—" : v.toFixed(1) + unit;

function InstagramCopy({ account, row, getToken, revision, copy }: ReelProps & {
  account: SocialAccount; row: PostPublication; copy: string;
}) {
  const report = useReport<Base & { publications: Publication[] }>(
    `/api/admin/marketing/social?section=detail&account=${account.id}&publication=${row.id}`, getToken, revision);
  const post = report.data?.publications.find(p => p.id === row.id && p.platform === "instagram");
  const n = !report.failed && post ? reelNumbers(post) : null;
  return <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
    <h4 className="font-semibold wrap-anywhere">{account.name}{copy}</h4>
    {n ? <>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        {[
          ["Skipped in 3s", decimal(n.skip, "%"), "Lower is better"],
          ["Average watch", decimal(n.seconds, " s"), "of " + decimal(post?.duration_seconds, " s")],
          ["Shares per 100", decimal(n.shareRate), (n.shares ?? "—") + " shares"],
          ["Likes per 100", decimal(n.likeRate), (n.likes ?? "—") + " likes"],
        ].map(([label, value, hint], i) => <div key={label}>
          <dt className="text-slate-600">{label}</dt>
          <dd className={i === 0 ? "text-2xl font-semibold text-blue-700" : "text-2xl font-semibold"}>{value}</dd>
          <dd className="text-xs text-slate-500">{hint}</dd>
        </div>)}
      </dl>
      <p className="mt-3 text-sm">Reach {n.reach ?? "—"} · Saves {n.saves ?? "—"} · Comments {n.comments ?? "—"}</p>
    </> : report.loading ? <p>Loading…</p> : <button className="text-blue-700" type="button" onClick={report.refresh}>Unavailable · Retry</button>}
  </article>;
}

function ReelReview({ post, accounts, ...props }: ReelProps & { post: OriginalPost; accounts: SocialAccount[] }) {
  const instagram = accounts.filter(a => a.platform === "instagram");
  if (!instagram.length) return null;
  return <section aria-label="Instagram Reel performance">
    <h3 className="text-lg font-semibold">Instagram · First 3 seconds</h3>
    <p className="mb-3 text-sm text-slate-600">Shares and likes per 100 accounts reached. Shares are not a count of private sends.</p>
    <div className="grid gap-3 md:grid-cols-2">{instagram.map(account => {
      const rows = post.rows.filter(r => r.platform === "instagram" && r.account_id === account.id);
      return rows.length ? rows.map((row, i) => <InstagramCopy key={row.id} row={row} account={account}
        copy={rows.length > 1 ? " · Copy " + (i + 1) : ""} {...props} />) :
        <p className="rounded-xl border border-slate-200 p-4 text-sm" key={account.id}>{account.name} · No matched copy</p>;
    })}</div>
    <p className="mt-3 text-xs text-slate-600">— means unavailable or not comparable, not zero. View sources aren’t in this import. Check the Reel in Instagram Insights.</p>
  </section>;
}

function Panel<T>({ title, report, children }: { title: string; report: Loader<T>; children?: ReactNode }) {
  return <section className={box} aria-label={title}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-xl font-semibold">{title}</h3><button type="button" className={control} onClick={report.refresh}>Refresh {title.toLowerCase()}</button></div>
    {report.loading && <p role="status" className="mt-3 text-sm text-slate-500">{report.data ? "Refreshing. Previous results remain visible with their original timestamps." : "Loading report…"}</p>}
    {report.failed && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{report.data ? "Refresh failed. These previous results have not been newly verified." : "This report is temporarily unavailable. Other reports remain independent."}</p>}
    {children}
  </section>;
}
function Freshness({ metric }: { metric: Measurement }) {
  return <div className="mt-2 space-y-1 text-xs text-slate-500">
    <p>{metric.source_as_of ? `Source as of ${time(metric.source_as_of)}` : `Source timestamp unavailable; imported ${time(metric.observed_at)}`}</p>
    {metric.source_as_of && <p>Imported {time(metric.observed_at)}</p>}
    {metric.retained && <p className="text-amber-800">Last valid measurement retained. Latest attempt: {time(metric.last_attempt_at)}.</p>}
    {(metric.provenance?.stale || metric.provenance?.syncPending) && <p className="text-amber-800">Provider marks this measurement stale or awaiting synchronisation.</p>}
    {metric.provenance?.cached && <p>Provider-cached measurement.</p>}
    {metric.provenance?.provisionalSince && <p>Provider marks recent measurements provisional.</p>}
  </div>;
}
function MetricCard({ label, metric }: { label: string; metric?: Measurement }) {
  return <div className="min-w-0 rounded-lg border border-slate-200 p-4">
    <p className="text-sm text-slate-500">{label}</p><p className="mt-2 break-words text-xl font-semibold tabular-nums">{metricValue(metric)}</p>
    {metric && <><p className="mt-2 text-xs text-slate-500">{metric.period_from ? `${metric.period_from} – ${metric.period_to} UTC · ${metric.basis}` : metric.basis === "cumulative" ? "Lifetime cumulative measurement" : "Latest retained snapshot"}</p><Freshness metric={metric} /></>}
  </div>;
}
function Chart({ title, points, xLabel, yLabel }: { title: string; points: CurvePoint[]; xLabel: string; yLabel: string }) {
  if (!points.length) return <p className="mt-4 text-sm text-slate-500">No retained measurements for this selection. Unavailable does not mean zero.</p>;
  const xs = points.map(p => p.x), ys = points.map(p => p.y), xmin = Math.min(...xs), xmax = Math.max(...xs);
  const ymin = Math.min(0, ...ys), ymax = Math.max(...ys, 0);
  const x = (v: number) => xmax === xmin ? 330 : 58 + (v - xmin) / (xmax - xmin) * 548;
  const y = (v: number) => 196 - (v - ymin) / (ymax - ymin || 1) * 166;
  return <div className="mt-5">
    <p className="text-sm font-medium">{title}</p>
    <svg viewBox="0 0 660 240" className="mt-3 w-full" role="img" aria-label={`${title}: ${points.length} recorded points. ${yLabel}. ${xLabel}.`}>
      <title>{title}</title><line x1="58" y1="196" x2="608" y2="196" stroke="#cbd5e1" />
      <line x1="58" y1="30" x2="58" y2="196" stroke="#cbd5e1" />
      <text x="50" y="35" textAnchor="end" fontSize="11" fill="#64748b">{ymax.toLocaleString("en-GB", { maximumFractionDigits: 4 })}</text>
      <text x="50" y="198" textAnchor="end" fontSize="11" fill="#64748b">{ymin}</text>
      {points.length > 1 && <polyline points={points.map(p => `${x(p.x)},${y(p.y)}`).join(" ")} fill="none" stroke="#2563eb" strokeWidth="2" />}
      {points.map((p, i) => <circle key={`${p.x}-${i}`} cx={x(p.x)} cy={y(p.y)} r="3" fill="#2563eb"><title>{p.label}: {p.y}</title></circle>)}
      <text x="58" y="218" fontSize="11" fill="#64748b">{points[0].label}</text>
      {points.length > 1 && <text x="608" y="218" textAnchor="end" fontSize="11" fill="#64748b">{points.at(-1)!.label}</text>}
    </svg>
    <p className="text-xs text-slate-500">{yLabel} · {xLabel} · {points.length} recorded points. {points.length === 1 && "One observation is not a historical trend."}</p>
    <details className="mt-3 text-sm"><summary className="cursor-pointer text-blue-700">View recorded values</summary><div className="mt-2 max-h-64 overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th className="p-2">{xLabel}</th><th>{yLabel}</th></tr></thead><tbody>{points.map((p, i) => <tr key={i}><td className="p-2">{p.label}</td><td>{p.y}</td></tr>)}</tbody></table></div></details>
  </div>;
}
function History({ account, range, getToken, revision }: { account: SocialAccount; range: DateRange; getToken: () => Promise<string>; revision: number }) {
  const path = `/api/admin/marketing/social?section=history&account=${account.id}${range ? `&from=${range.from}&to=${range.to}` : ""}`;
  const report = useReport<Base & { points: Measurement[]; truncated: boolean }>(path, getToken, revision);
  const [selected, setSelected] = useState("");
  const options = [...new Set(report.data?.points.map(m => `${m.name}|${m.basis}|${m.unit ?? "raw"}`) ?? [])];
  const metric = options.includes(selected) ? selected : options[0];
  const rows = (report.data?.points ?? []).filter(m => `${m.name}|${m.basis}|${m.unit ?? "raw"}` === metric)
    .sort((a, b) => (a.source_as_of ?? a.observed_at).localeCompare(b.source_as_of ?? b.observed_at));
  const dated = rows[0]?.basis === "daily" || rows[0]?.basis === "snapshot";
  const points = dated ? datedMeasurements(rows, rows[0].name, rows[0].basis, range) :
    rows.filter(m=>m.value!==null).map(m=>({x:Date.parse(m.source_as_of??m.observed_at),y:m.value!,label:time(m.source_as_of??m.observed_at)}));
  return <Panel title="Measurement history" report={report}>
    <p className="mt-3 text-sm text-slate-500">Actual retained account observations, not inferred daily activity. Period totals may overlap; repeated observations are never added together. Provider reporting dates and windows are UTC.</p>
    {!!options.length && <label className="mt-4 block text-sm">Measurement<select className={`${control} mt-2 block w-full sm:w-auto`} value={metric} onChange={e => setSelected(e.target.value)}>{options.map(o => <option key={o} value={o}>{metricLabel(o.split("|")[0], account.platform)} · {o.split("|").slice(1).join(" · ")}</option>)}</select></label>}
    {report.data && <><Chart title={metric ? metricLabel(metric.split("|")[0], account.platform) : "Account history"}
      points={points}
      xLabel={dated ? "Actual provider reporting date (UTC)" : "Source time, or import time when source time is unavailable (Dubai)"} yLabel={rows[0]?.unit ?? "Raw provider value"} />
      {!dated && rows.some(m => m.period_from) && <p className="mt-3 text-xs text-slate-500">Retained provider windows: {[...new Set(rows.map(m => `${m.period_from} – ${m.period_to} UTC`))].join("; ")}. This chart shows revisions to these windows, not Dubai-day totals.</p>}
      {report.data.truncated && <p className="mt-3 text-amber-800">Showing the latest 2,000 observations. Narrow the period for complete coverage.</p>}
      <p className="mt-3 text-xs text-slate-500">Report retrieved {time(report.data.retrieved_at)}. Retrieval is not provider freshness.</p></>}
  </Panel>;
}
function ContentDetail({ account, publication, getToken, revision, close, embedded = false }: { embedded?: boolean; account: SocialAccount; publication: string; getToken: () => Promise<string>; revision: number; close: () => void }) {
  const report = useReport<Base & { publications: Publication[] }>(`/api/admin/marketing/social?section=detail&account=${account.id}&publication=${publication}`, getToken, revision);
  useEffect(() => { if (!embedded) document.getElementById("organic-content-detail")?.scrollIntoView({ block: "start" }); }, [embedded]);
  const post = report.data?.publications[0];
  const primary = ["posts.views", "posts.reach", "posts.impressions", "posts.likes", "posts.comments", "posts.shares", "posts.saves", "posts.engagement", "posts.averageWatchTime", "posts.totalWatchTime", "posts.clicks"];
  const curves = post?.metrics.filter(m => m.name.endsWith("retentionCurve")) ?? [];
  return <div id="organic-content-detail" className="scroll-mt-6"><Panel title="Individual content analytics" report={report}>
    {!embedded && <button className={`${control} mt-4`} onClick={close}>Close content details</button>}
    {post && <>
      <p className="mt-4 break-all font-medium">{post.native_id}</p><p className="mt-1 text-sm text-slate-500">{account.name} · {post.format ?? "Format unavailable"} · Published {time(post.published_at)}</p>
      <div className="mt-4 flex items-start gap-4">
          <PublicationThumbnail key={post.id + revision} publication={post} />
          <div className="min-w-0">
            <p className="whitespace-pre-line text-sm wrap-anywhere">{post.caption || "Caption unavailable"}</p>
            {safePublicationUrl(post.permalink) && <a href={safePublicationUrl(post.permalink)!} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-medium text-blue-600">View original publication ↗</a>}
          </div>
        </div>
      {lifetimeMetric(post,"posts.views")?.provenance?.unavailableReason === "insufficient_viewers" &&
        <p className="mt-3 text-sm text-amber-800">Instagram has too few viewers to report insights for this publication. The account can still sync.</p>}
      <VideoPreview key={post.id + revision} publication={post} />
      <p className="mt-3 text-xs text-slate-500">Lifetime post measurements are independent of the selected account period. Each metric retains its original unit and freshness. Duration: {post.duration_seconds == null ? "Unavailable" : `${post.duration_seconds} seconds`}.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{post.metrics.filter(m => primary.includes(m.name)).map((m, i) => <MetricCard key={`${m.name}-${i}`} metric={m} label={metricLabel(m.name, account.platform)} />)}</div>
      <details className="mt-5"><summary className="cursor-pointer text-sm text-blue-700">Other stored engagement and video measurements</summary><div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{post.metrics.filter(m => !primary.includes(m.name) && !m.name.endsWith("retentionCurve")).map((m, i) => <MetricCard key={`${m.name}-${i}`} metric={m} label={metricLabel(m.name, account.platform)} />)}</div></details>
      <div className="mt-6 border-t border-slate-200 pt-5"><h4 className="text-lg font-semibold">Audience retention</h4>
        {!curves.length && <p className="mt-2 text-sm text-slate-500">Unavailable. No retention curve is stored for this publication.</p>}
        {curves.map((m, i) => <div key={i} className="mt-4"><p className="text-sm">{m.name} · {metricValue(m)}</p><Freshness metric={m} />
          <p className="mt-2 text-xs text-slate-500">Raw provider positions and units are preserved. Positions are not converted to seconds or percentages when their definition is unavailable.</p>
          {retentionSeries(m.payload).map(s => <Chart key={s.name} title={s.name} points={s.points} xLabel={m.provenance?.axis ?? "Provider position"} yLabel={m.unit ?? "Raw provider value"} />)}
        </div>)}
      </div>
    </>}
  </Panel></div>;
}
function VideoPreview({publication}: {publication: Publication}) {
  const [failed,setFailed] = useState<string | null>(null);
  const url = safePublicationUrl(publication.preview_url);
  if (!url) return null;
  return failed === url ? <p className="mt-2 text-sm text-slate-600">Video preview unavailable. The provider link may have expired.</p> :
    <video key={url} controls playsInline preload="none" aria-label="Video preview"
      poster={safePublicationUrl(publication.thumbnail_url) ?? undefined} src={url}
      onError={() => setFailed(url)} className="mt-4 max-h-96 w-full max-w-md rounded-lg bg-black" />;
}

function PublicationThumbnail({publication, compact = false}: {publication: Publication; compact?: boolean}) {
  const [failed,setFailed] = useState<string[]>([]);
  const url = [publication.thumbnail_url,publication.thumbnail_alternate].map(safePublicationUrl)
    .find(u => u && !failed.includes(u) && !/\.mp4(?:[?#]|$)/i.test(u));
  const clip = safePublicationUrl(publication.preview_url);
  return <span className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100 ${compact ? "h-10 w-full" : "h-12 w-[72px]"}`}>
    {url ?
      // eslint-disable-next-line @next/next/no-img-element
      <img key={url} src={url} alt="Publication thumbnail" loading="lazy" referrerPolicy="no-referrer"
        onError={() => setFailed(prev => [...prev,url])} className="h-full w-full object-cover" /> :
      clip && !failed.includes(clip) ?
      <video key={clip} src={clip.split("#")[0]+"#t=0.1"} muted playsInline preload="metadata" aria-hidden="true"
        onError={() => setFailed(prev => [...prev,clip])} className="h-full w-full object-cover" /> :
      <span className="text-slate-400"><DashboardIcon symbol={publication.format === "image" ? "▧" : "▷"} /></span>}
  </span>;
}

function Content({ account, range, getToken, revision }: {
  account: SocialAccount; range: DateRange;
  getToken: () => Promise<string>; revision: number
}) {
  const report = useReport<Base & {publications: Publication[]; truncated: boolean}>(
    `/api/admin/marketing/social?section=content&account=${account.id}`, getToken, revision
  );
  const { navigation, updateNavigation } = useMarketingNavigation();
  const { socialSearch: search, socialSort: sort, socialFormat: format, socialUndated: includeUndated, socialPage: page, socialPost: detail } = navigation;
  const setDetail = (id: string | null) => updateNavigation({ socialPost: id ?? "" });
  const setPage = (value: number) => updateNavigation({ socialPage: value });
  const editingSearch = useRef(false);
  useEffect(()=>{const reset=()=>{editingSearch.current=false;};window.addEventListener("popstate",reset);return()=>window.removeEventListener("popstate",reset);},[]);
  const [hoveredPost, setHoveredPost] = useState<string | null>(null);
  const [selected,setSelected] = useState<string[]>([]);
  const [compare,setCompare] = useState(false);
  const [compareMetric,setCompareMetric] = useState("posts.views");

  const all = filterPublications(report.data?.publications ?? [],"",range,includeUndated,"newest");
  const rows = filterPublications(all,search,range,includeUndated,sort)
    .filter(p => format === "all" || (p.format ?? "unknown") === format);
  const formats = [...new Set(all.map(p => p.format ?? "unknown"))].map(f => ({
    format:f,count:all.filter(p => (p.format ?? "unknown") === f).length
  })).sort((a,b) => b.count-a.count);
  const colors = ["#2563eb","#60a5fa","#93c5fd","#cbd5e1","#94a3b8"];
  const gradient = formats.map((f,i) => {
    const start = formats.slice(0,i).reduce((n,row)=>n+row.count,0)/all.length*100;
    return `${colors[i%colors.length]} ${start}% ${start+f.count/all.length*100}%`;
  }).join(",");

  const ranked = [...all].filter(p => {
    const m = lifetimeMetric(p,"posts.views");
    return m?.availability === "available" && m.value !== null;
  }).sort((a,b) => lifetimeMetric(b,"posts.views")!.value! - lifetimeMetric(a,"posts.views")!.value!);
  const top = ranked[0];
  const bars = ranked.slice(0,6);
  const maximum = Math.max(1,...bars.map(p => lifetimeMetric(p,"posts.views")!.value!));
  const hovered = bars.find(p => p.id === hoveredPost);
  const chosen = all.filter(p => selected.includes(p.id));
  const group = chosen[0] ? comparisonGroup(chosen[0],compareMetric) : null;
  const comparable = chosen.length >= 2 && group !== null &&
    chosen.every(p => comparisonGroup(p,compareMetric) === group);

  const count = (f:string) => report.data
    ? all.filter(p => p.format === f || (f === "video" && p.format === "reel")).length.toLocaleString("en-GB")
    : "Unavailable";

  function total(name:string) {
    if (!report.data || !all.length || report.data.truncated) return "Unavailable";
    const values = all.map(p => lifetimeMetric(p,name));
    if (values.some(m => !m || m.availability !== "available" || m.value === null)) return "Unavailable";
    const units = new Set(values.map(m => m!.unit));
    if (units.size !== 1 || !units.has("count")) return "Unavailable";
    return values.reduce((n,m) => n+m!.value!,0).toLocaleString("en-GB");
  }

  const pages = Math.max(1,Math.ceil(rows.length/10));
  const current = Math.min(page,pages);

  const thumbnail = (p:Publication) => <PublicationThumbnail publication={p} />;

  const countChange = (f?:string) => report.data && !report.data.truncated &&
    !all.some(p=>!p.published_at && (!f || p.format===f || (f==="video" && p.format==="reel")))
    ? publicationComparison(report.data.publications,range,f) : undefined;
  return <div className="space-y-4">
    {report.loading && <p className="text-sm text-slate-500">Loading content analytics…</p>}
    {report.failed && <p role="alert" className="text-sm text-amber-700">Content refresh failed. Previously retrieved results retain their original timestamps. <button onClick={report.refresh} className="underline">Retry</button></p>}
    {report.data?.truncated && <p className="text-sm text-amber-700">Catalogue coverage is limited to 1,000 publications.</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      <DashboardKPI label="Total publications" value={report.data ? String(all.length) : "Unavailable"} symbol="▱" change={includeUndated && all.some(p=>!p.published_at) ? undefined : countChange()} />
      <DashboardKPI label="Videos / Reels" value={count("video")} symbol="▷" change={countChange("video")} />
      <DashboardKPI label="Images" value={count("image")} symbol="▧" change={countChange("image")} />
      <DashboardKPI label="Text posts" value={count("text")} symbol="▤" change={countChange("text")} />
      <DashboardKPI label={account.platform === "youtube" ? "Public post views" : "Total post views"} value={total("posts.views")} symbol="◎" note="Lifetime post totals; not received-period activity" />
      <DashboardKPI label="Engagements" value={total("posts.engagement")} symbol="✧" note="Lifetime post totals; not received-period activity" />
    </div>

    <div className="grid gap-4 xl:grid-cols-[1fr_1.1fr_0.85fr]">
      <section className={box}>
        <h3 className="font-bold">Content type breakdown</h3>
        {all.length ? <div className="mt-5 flex flex-wrap items-center gap-4">
          <div className="flex h-32 w-32 shrink-0 items-center justify-center rounded-full" style={{background:`conic-gradient(${gradient})`}}>
            <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full bg-white">
              <span className="text-2xl font-bold">{all.length}</span>
              <span className="text-xs text-slate-500">Total posts</span>
            </div>
          </div>
          <div className="flex-1 space-y-3">
            {formats.map((f,i) => <div key={f.format} className="flex items-center gap-2 text-xs">
              <span className="h-3 w-3 rounded-full" style={{background:colors[i%colors.length]}} />
              <span className="flex-1 capitalize">{f.format}</span>
              <span>{f.count} ({(f.count/all.length*100).toFixed(1)}%)</span>
            </div>)}
          </div>
        </div> : <p className="mt-6 text-sm text-slate-500">Content unavailable.</p>}
      </section>

      <section className={`${box} relative`} aria-label="Top 6 posts by views" onMouseLeave={() => setHoveredPost(null)}>
        <h3 className="font-bold">Top 6 posts by views</h3>
        {bars.length ? <div className="mt-5 flex h-48 items-end gap-2">
          {bars.map(p => <button key={p.id} onClick={() => setDetail(p.id)}
            aria-label={`Open content analytics: ${p.native_id}`}
            aria-describedby={hovered?.id === p.id ? "organic-top-post-tooltip" : undefined}
            onMouseEnter={() => setHoveredPost(p.id)} onFocus={() => setHoveredPost(p.id)} onBlur={() => setHoveredPost(null)}
            className="flex h-full min-w-0 flex-1 flex-col items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600">
            <span className="text-xs tabular-nums">{metricValue(lifetimeMetric(p,"posts.views"))}</span>
            <span className="flex min-h-0 w-full flex-1 items-end"><span className="w-full rounded-t bg-gradient-to-t from-blue-600 to-blue-300"
              style={{height:Math.max(0,lifetimeMetric(p,"posts.views")!.value!)/maximum*100+"%"}} /></span>
            <PublicationThumbnail publication={p} compact />
          </button>)}
        </div> : <p className="mt-6 text-sm text-slate-500">Views unavailable.</p>}
        {hovered && <div id="organic-top-post-tooltip" role="tooltip" className="absolute left-0 right-0 top-full z-20 mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-lg">
          <p className="text-xs text-slate-500">Published {time(hovered.published_at)}</p>
          <p className="mt-1 font-semibold tabular-nums">{metricValue(lifetimeMetric(hovered,"posts.views"))} views · lifetime</p>
          <p className="mt-3 max-h-40 overflow-auto whitespace-pre-line break-words">{hovered.caption || "Caption unavailable"}</p>
        </div>}
      </section>

      <section className={box}>
        <h3 className="font-bold">Top performing post</h3>
        {top ? <>
          <button onClick={() => setDetail(top.id)} className="mt-5 flex items-center gap-3 text-left">
            {thumbnail(top)}
            <div className="min-w-0">
              <p className="line-clamp-2 text-sm font-semibold">{top.caption || (top.format === "story" ? "Instagram Story" : "Caption unavailable")}</p>
              <p className="text-xs text-slate-500">{top.published_at ? dubaiDate(top.published_at) : "Date unavailable"}</p>
            </div>
          </button>
          <div className="mt-5 grid grid-cols-3 divide-x border-t pt-4 text-center">
            {["views","reach","engagement"].map(name => <div key={name}>
              <p className="font-bold tabular-nums">{metricValue(lifetimeMetric(top,"posts."+name))}</p>
              <p className="text-xs capitalize text-slate-500">{name}</p>
            </div>)}
          </div>
        </> : <p className="mt-6 text-sm text-slate-500">Performance unavailable.</p>}
      </section>
    </div>

    <section className={box}>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Search content" className={control+" flex-1"} placeholder="Search content…" value={search}
          onFocus={() => {editingSearch.current=false;}} onBlur={() => {editingSearch.current=false;}}
          onChange={e => {updateNavigation({socialSearch:e.target.value,socialPage:1},editingSearch.current);editingSearch.current=true;}} />
        {[{format:"all",count:all.length},...formats].map(f => <button key={f.format}
          onClick={() => updateNavigation({socialFormat:f.format,socialPage:1})}
          className={`rounded-lg px-3 py-2 text-xs font-medium capitalize ${format === f.format ? "bg-blue-50 text-blue-700" : "border border-slate-200 text-slate-600"}`}>
          {f.format === "all" ? "All content" : f.format} ({f.count})
        </button>)}
        <select aria-label="Sort content" className={control} value={sort} onChange={e => updateNavigation({socialSort:e.target.value as typeof sort,socialPage:1})}>
          <option value="posts.views">Most views</option>
          <option value="posts.engagement">Most engagement</option>
          <option value="posts.reach">Most reach</option>
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
        </select>
      </div>

      <label className="mt-3 flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={includeUndated} onChange={e=>updateNavigation({socialUndated:e.target.checked,socialPage:1})}/>Include publications with unavailable dates</label>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(220px,1fr)]">
        <div className="min-w-0">
          <div className="relative overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>{["#","Content","Type","Published","Views","Reach","Engagement",""].map((h,i) => <th key={i} className="p-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>{rows.slice((current-1)*10,current*10).map((p,i) => <tr key={p.id} className="border-t border-slate-100">
                <td className="p-2"><span className="rounded bg-blue-50 px-2 py-1 text-blue-700">{(current-1)*10+i+1}</span></td>
                <td className="p-2"><button onClick={() => setDetail(p.id)} className="flex items-center gap-2 text-left">
                  {thumbnail(p)}
                  <span className="max-w-48 min-w-0">
                    <span className="block truncate font-medium">{p.caption || (p.format === "story" ? "Instagram Story" : "Caption unavailable")}</span>
                    <span className="block truncate text-xs text-slate-400">{p.native_id}</span>
                  </span>
                </button></td>
                <td className="p-2"><span className="rounded bg-blue-50 px-2 py-1 text-xs capitalize text-blue-700">{p.format ?? "Unknown"}</span></td>
                <td className="whitespace-nowrap p-2 text-xs">{p.published_at ? dubaiDate(p.published_at) : "Unavailable"}</td>
                {["views","reach","engagement"].map(name => <td key={name} className="p-2 tabular-nums">{metricValue(lifetimeMetric(p,"posts."+name))}</td>)}
                <td className="p-2"><input type="checkbox" aria-label={"Compare "+p.native_id} checked={selected.includes(p.id)}
                  disabled={!selected.includes(p.id) && chosen.length>=4}
                  onChange={e => {setCompare(false);setSelected(ids => e.target.checked ? [...ids,p.id] : ids.filter(id => id !== p.id));}} /></td>
              </tr>)}</tbody>
            </table>
            {!rows.length && <p className="p-5 text-sm text-slate-500">No matching imported content.</p>}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
            <span>{rows.length} publications · Page {current} of {pages}</span>
            <div className="flex gap-2">
              <button className={control} disabled={current<=1} onClick={() => setPage(current-1)}>Previous</button>
              <button className={control} disabled={current>=pages} onClick={() => setPage(current+1)}>Next</button>
            </div>
          </div>
        </div>

        <aside className="rounded-xl border border-slate-200 p-4">
          <h3 className="font-bold">Compare content</h3>
          <p className="mt-1 text-xs text-slate-500">Select up to four comparable publications.</p>
          <div className="mt-4 space-y-3">
            {chosen.map(p => <div key={p.id} className="flex items-center gap-2 border-b border-slate-100 pb-3">
              {thumbnail(p)}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{p.caption || (p.format === "story" ? "Instagram Story" : "Caption unavailable")}</p>
                <p className="text-xs text-slate-500">{p.format ?? "Unknown"}</p>
              </div>
              <button aria-label="Remove publication" className="text-slate-500" onClick={() => {setSelected(ids => ids.filter(id => id!==p.id));setCompare(false);}}>×</button>
            </div>)}
          </div>
          <select aria-label="Comparison metric" className={control+" mt-4 w-full"} value={compareMetric} onChange={e => {setCompareMetric(e.target.value);setCompare(false);}}>
            {["posts.views","posts.reach","posts.engagement","posts.averageWatchTime"].map(m => <option key={m} value={m}>{metricLabel(m,account.platform)}</option>)}
          </select>
          <button disabled={chosen.length<2} onClick={() => setCompare(true)}
            className="mt-4 w-full rounded-lg bg-blue-600 px-3 py-3 text-sm font-semibold text-white disabled:opacity-40">
            Compare selected ({chosen.length})
          </button>
          {compare && (comparable ? <div className="mt-4 space-y-2"><p className="text-xs text-slate-500">{group}. Same account and source-age band; not a controlled experiment.</p>
            {chosen.map(p => <DashboardKPI key={p.id} label={p.caption || p.native_id} value={metricValue(lifetimeMetric(p,compareMetric))} symbol="▥" metric={lifetimeMetric(p,compareMetric)} />)}
          </div> : <p className="mt-3 text-xs text-amber-700">These publications do not have matching measurement units, formats or publication-age groups.</p>)}
        </aside>
      </div>
      <p className="mt-4 text-xs text-slate-500">Lifetime metrics for imported publications in the selected date range. One latest valid cumulative measurement per post; repeated snapshots are not summed. Post audiences may overlap.</p>
      {report.data && <p className="mt-2 text-xs text-slate-500">Metadata coverage: {report.data.publications.filter(p=>p.caption).length}/{report.data.publications.length} captions; {report.data.publications.filter(p=>p.thumbnail_url).length}/{report.data.publications.length} thumbnails; {report.data.publications.filter(p=>p.permalink).length}/{report.data.publications.length} original links. Older or expired content may be restricted by the provider. Thumbnails may expire. Report retrieved {time(report.data.retrieved_at)}.</p>}
    </section>

    {detail && <ContentDetail key={detail} account={account} publication={detail} getToken={getToken} revision={revision} close={() => setDetail(null)} />}
  </div>;
}

function AccountDashboard({ account, getToken, revision, tab, setTab, selector }: {
  account: SocialAccount; getToken: () => Promise<string>; revision: number;
  tab:"overview"|"content"; setTab:(v:"overview"|"content")=>void; selector:ReactNode
}) {
  const [clock,setClock]=useState(()=>new Date());
  useEffect(()=>{const timer=setInterval(()=>setClock(new Date()),60000);return()=>clearInterval(timer);},[]);
  const { navigation, updateNavigation } = useMarketingNavigation();
  const period = navigation.socialPeriod, initial=reportingRange("30",clock)!;
  const from=navigation.socialFrom || initial.from, to=navigation.socialTo || initial.to;
  const setPeriod=(value:Period)=>updateNavigation({socialPeriod:value});
  const setFrom=(value:string)=>updateNavigation({socialFrom:value,socialTo:to});
  const setTo=(value:string)=>updateNavigation({socialFrom:from,socialTo:value});
  const range=useMemo(()=>period==="custom"?(from&&to&&from<=to?{from,to}:null):reportingRange(period,clock),[period,from,to,clock]);
  const invalid=period==="custom"&&(!from||!to||from>to);
  const report=useReport<Base & {account:SocialAccount;metrics:Measurement[];coverage:{publications:number}}>(`/api/admin/marketing/social?section=account&account=${account.id}`,getToken,revision);
  const source=report.data?.account??account;
  const status=syncLabel(source,clock.getTime());
  const overdue=status!=="Synced";
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3">
      {selector}
      <span className={`rounded-lg px-3 py-2 text-xs font-semibold ${overdue?"bg-amber-50 text-amber-800":"bg-emerald-50 text-emerald-700"}`}>{overdue?status:"✓ Synced"}</span>
      <span className="text-xs text-slate-500">Last sync {time(source.last_success_at)}</span>
      <div className="ml-auto flex flex-wrap gap-2">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1">
          {([["7","7 days"],["30","30 days"],["90","90 days"],["all","Available history"]] as const).map(([v,label])=><button key={v} onClick={()=>setPeriod(v)} aria-pressed={period===v} className={`rounded-lg px-3 py-2 text-xs font-medium ${period===v?"bg-blue-600 text-white shadow-sm":"text-slate-600 hover:bg-slate-50"}`}>{label}</button>)}
        </div>
        <select aria-label="More reporting periods" value={["custom","month","previous"].includes(period)?period:""} onChange={e=>{if(e.target.value)setPeriod(e.target.value as Period);}} className={control}>
          <option value="">Calendar</option><option value="custom">Custom range</option><option value="month">Current month</option><option value="previous">Previous month</option>
        </select>
      </div>
    </div>
    {period==="custom"&&<div className="flex flex-wrap gap-3"><label className="text-xs">From<input aria-label="Start date" type="date" className={control+" ml-2"} value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-xs">To<input aria-label="End date" type="date" className={control+" ml-2"} value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
    {invalid?<p role="alert" className="text-red-700">Choose a valid date range.</p>:<SocialWorkspace account={account} range={range} getToken={getToken} revision={revision} metrics={report.data?.metrics??[]} publicationCount={report.data?.coverage.publications} lastSync={source.last_success_at} loading={report.loading} failed={report.failed} tab={tab} setTab={setTab} refresh={report.refresh} retrievedAt={report.data?.retrieved_at}/>}
  </div>;
}

function DashboardIcon({symbol}: {symbol:string}) {
  const paths: Record<string, ReactNode> = {
    "♙": <><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M21 20v-3a6 6 0 0 0-4-5"/></>,
    "◎": <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>,
    "✧": <path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z"/>,
    "↻": <><path d="M20 4v6h-6M4 20v-6h6M20 10A8 8 0 0 0 6 5M4 14a8 8 0 0 0 14 5"/></>,
    "▷": <><rect x="3" y="3" width="18" height="18" rx="3"/><path d="m10 8 6 4-6 4Z"/></>,
    "▧": <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/></>,
    "▱": <><path d="m12 2 10 6-10 6L2 8Z M2 12l10 6 10-6M2 16l10 6 10-6"/></>,
    "▤": <><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M10 8l6 4-6 4Z"/></>
  };
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths[symbol] ?? paths["▤"]}
  </svg>;
}

function ChangeBadge({change, cohort=false}: {change?: Comparison; cohort?: boolean}) {
  if (!change) return null;
  const days = change.previousRange ? Math.round((Date.parse(change.previousRange.to)-Date.parse(change.previousRange.from))/86400000)+1 : null;
  return <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] leading-4">
    {change.percent === null ? <span className="text-slate-500">{change.reason}</span> : <>
      <span className={`rounded-md px-2 py-1 font-semibold tabular-nums ${change.percent > 0 ? "bg-emerald-50 text-emerald-700" : change.percent < 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>
        {change.percent > 0 ? "↑ +" : change.percent < 0 ? "↓ " : ""}{change.percent.toFixed(1)}%
      </span><span className="text-slate-500">vs. previous {days} days{cohort ? " · published posts" : ""}</span>
    </>}
  </div>;
}
function DashboardKPI({label,value,symbol,note,change,cohort=false,metric}: {
  label:string; value:string; symbol:string; note?:string; change?:Comparison; cohort?:boolean; metric?:Measurement
}) {
  const sync = symbol === "↻", parts = value.split(",");
  return <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_2px_5px_0_#0f172a05]">
    <div className={`flex min-h-[64px] items-start gap-3 ${sync ? "rounded-xl bg-blue-50/70 p-3" : ""}`}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-blue-600"><DashboardIcon symbol={symbol}/></span>
      <div className="min-w-0 flex-1"><p className="text-xs font-medium text-slate-800">{label}</p>
        {sync && parts.length > 1 ? <div className="mt-2 text-base font-semibold leading-6 tabular-nums"><div>{parts[0]}</div><div>{parts.slice(1).join(",").trim()}</div></div> :
          <p className={`mt-2 break-words font-bold tracking-tight tabular-nums ${value.length > 11 ? "text-sm" : "text-[30px] leading-9"}`}>{value}</p>}
      </div>
    </div>
    <ChangeBadge change={change} cohort={cohort}/>
    {note && <p className="mt-2 text-[11px] leading-4 text-slate-500">{note}</p>}
    {metric && <details className="mt-2 text-[11px] text-slate-500"><summary className="cursor-pointer">Measurement freshness</summary><Freshness metric={metric}/></details>}
  </div>;
}

function DashboardChart({points,bars=false,label="Follower snapshots"}: {points:CurvePoint[]; bars?:boolean; label?:string}) {
  const width=560,height=200,left=44,right=14,top=16,bottom=30;
  if (!points.length) return <div className="flex h-[200px] items-center justify-center text-sm text-slate-400">No genuine dated measurements available</div>;
  const values=points.map(p=>p.y), low=bars?0:Math.min(...values), high=Math.max(...values), spread=Math.max(high-low,1);
  const min=bars?0:Math.max(0,Math.floor(low-Math.max(2,spread*.15))), max=Math.ceil(high+Math.max(2,spread*.15));
  const start=points[0].x, end=points.at(-1)!.x, span=end-start;
  const x=(v:number)=>span?left+8+(v-start)/span*(width-left-right-16):(width+left-right)/2;
  const y=(v:number)=>top+(max-v)/(max-min||1)*(height-top-bottom), baseline=height-bottom;
  const groups:CurvePoint[][]=[];
  for(const point of points){const last=groups.at(-1);if(!last || point.x-last.at(-1)!.x>86400000)groups.push([point]);else last.push(point);}
  const short=(value:string)=>new Date(value).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
  const barWidth=Math.min(20,span?86400000/span*(width-left-right)*.65:20);
  const ticks=points.filter((p,i)=>i===0 || i===points.length-1 ||
    (x(p.x)-x(points[0].x)>65 && x(points.at(-1)!.x)-x(p.x)>65 && !points.slice(1,i).some(q=>Math.floor((x(q.x)-left)/85)===Math.floor((x(p.x)-left)/85))));
  return <div>
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 w-full" role="img" aria-label={`${label}: ${points.length} genuine UTC-dated measurements`}>
      {Array.from({length:5},(_,i)=>{const v=min+(max-min)*i/4;return <g key={i}><line x1={left} x2={width-right} y1={y(v)} y2={y(v)} stroke="#e2e8f0"/><text x={left-8} y={y(v)+4} textAnchor="end" fontSize="11" fill="#64748b">{Math.round(v).toLocaleString("en-GB")}</text></g>;})}
      {bars ? points.map(p=><rect key={p.x} x={x(p.x)-barWidth/2} y={y(p.y)} width={barWidth} height={Math.max(0,baseline-y(p.y))} rx="2" fill="#60a5fa"><title>{p.label}: {p.y}</title></rect>) : <>
        {groups.filter(g=>g.length>1).map((g,i)=><g key={i}><polygon points={`${x(g[0].x)},${baseline} ${g.map(p=>`${x(p.x)},${y(p.y)}`).join(" ")} ${x(g.at(-1)!.x)},${baseline}`} fill="#dbeafe"/><polyline points={g.map(p=>`${x(p.x)},${y(p.y)}`).join(" ")} fill="none" stroke="#2563eb" strokeWidth="2.5"/></g>)}
        {points.map(p=><circle key={p.x} cx={x(p.x)} cy={y(p.y)} r="3" fill="white" stroke="#2563eb" strokeWidth="1.5"><title>{p.label}: {p.y}</title></circle>)}
      </>}
      {ticks.map(p=><text key={p.x} x={x(p.x)} y={height-8} fontSize="11" textAnchor="middle" fill="#64748b">{short(p.label)}</text>)}
    </svg>
    <p className="mt-2 text-[11px] text-slate-500">{points.length} recorded UTC dates. Missing days are gaps, not zero.{points.length===1 && " One observation does not establish a trend."}</p>
    <details className="mt-2 text-xs text-slate-500"><summary className="cursor-pointer">View chart values</summary><div className="mt-2 max-h-48 overflow-auto"><table className="w-full text-left"><thead><tr><th>Provider date · UTC</th><th>Value</th></tr></thead><tbody>{points.map(p=><tr key={p.x}><td>{p.label}</td><td>{p.y.toLocaleString("en-GB")}</td></tr>)}</tbody></table></div></details>
  </div>;
}

function SocialWorkspace({account, range, getToken, revision, metrics, publicationCount, lastSync, loading, failed, tab, setTab, refresh, retrievedAt}: {
  account: SocialAccount; range: DateRange; getToken: () => Promise<string>; revision: number;
  metrics: Measurement[]; publicationCount?: number; lastSync: string | null;
  loading: boolean; failed: boolean; tab: "overview" | "content"; setTab: (v:"overview"|"content")=>void; refresh:()=>void; retrievedAt?:string
}) {
  const history = useReport<Base & {points: Measurement[]; truncated: boolean}>(
    `/api/admin/marketing/social?section=history&account=${account.id}${range ? `&from=${range.from}&to=${range.to}` : ""}`, getToken, revision
  );
  const catalogue = useReport<Base & {publications: Publication[]; truncated: boolean}>(
    `/api/admin/marketing/social?section=content&account=${account.id}`, getToken, revision
  );
  const selected = accountMeasurements(metrics, range);
  const follower = latestFollowers(metrics);
  const exact = (name: string) => selected.find(m => m.name === name && m.basis === "period");
  const views = exact("accounts.views");
  const engagement = exact("accounts.engagement");
  const rows = filterPublications(catalogue.data?.publications ?? [], "", range, false, "newest");
  const formats = [...new Set(rows.map(p => p.format ?? "Unknown"))].map(format => ({
    format, count: rows.filter(p => (p.format ?? "Unknown") === format).length
  })).sort((a,b) => b.count-a.count);
  const colors = ["#2563eb","#60a5fa","#93c5fd","#cbd5e1","#94a3b8"];
  const gradient = formats.map((f,i) => {
    const start = formats.slice(0,i).reduce((n,row)=>n+row.count,0)/rows.length*100;
    return `${colors[i%colors.length]} ${start}% ${start+f.count/rows.length*100}%`;
  }).join(",");
  const top = [...rows].filter(p => lifetimeMetric(p,"posts.engagement")?.availability === "available")
    .sort((a,b) => (lifetimeMetric(b,"posts.engagement")?.value ?? -1) - (lifetimeMetric(a,"posts.engagement")?.value ?? -1)).slice(0,3);

  const dated = [...metrics, ...(history.data?.points ?? [])];
  const followerPoints = datedMeasurements(dated,"accounts.followers","snapshot",range);
  const viewPoints = datedMeasurements(dated,"accounts.views","daily",range);
  const followerChange = periodComparison(metrics,"accounts.followers",range,true);
  const viewsChange = periodComparison(metrics,"accounts.views",range);
  const engagementChange = periodComparison(metrics,"accounts.engagement",range);
  const publicationChange = catalogue.data && !catalogue.data.truncated ? publicationComparison(catalogue.data.publications,range) : undefined;

  return <div className="space-y-5">
    {loading && <p role="status" className="text-sm text-slate-500">{metrics.length ? "Refreshing account analytics; previous measurements retain their original timestamps." : "Loading account analytics…"}</p>}
    {failed && <p role="alert" className="text-sm text-amber-700">{metrics.length ? "Account refresh failed. Showing previous measurements, not newly verified data." : "Account analytics are temporarily unavailable."} <button className="underline" onClick={refresh}>Retry account report</button></p>}
    {tab === "overview" ? <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <DashboardKPI label={account.platform === "youtube" ? "Subscribers" : "Followers"} value={metricValue(follower)} symbol="♙" change={followerChange} metric={follower} note={follower ? `Reported ${follower.provenance?.providerReportingDate ?? follower.reporting_date ?? "date unavailable"}` : undefined} />
        <DashboardKPI label="Imported publications" value={catalogue.data ? rows.length.toLocaleString("en-GB") : "Unavailable"} symbol="▤" change={publicationChange} note="Published in selected period · retained records" />
        <DashboardKPI label="Post views" value={metricValue(views)} symbol="◎" change={viewsChange} cohort metric={views} note="Posts published in provider window" />
        <DashboardKPI label="Engagements" value={metricValue(engagement)} symbol="✧" change={engagementChange} cohort metric={engagement} note="Posts published in provider window" />
        <DashboardKPI label="Last sync" value={time(lastSync)} symbol="↻" note="Last successful import" />
      </div>
      {history.loading && <p role="status" className="text-xs text-slate-500">Refreshing history; retained dated measurements remain visible.</p>}
      {history.failed && <p role="alert" className="text-xs text-amber-800">History refresh failed. Charts use available retained dated measurements. <button className="underline" onClick={history.refresh}>Retry history</button></p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={box}>
          <h3 className="text-lg font-bold">Follower growth</h3>
          <p className="mt-2 text-2xl font-bold">{metricValue(follower)}</p>
          <ChangeBadge change={followerChange}/><DashboardChart points={followerPoints} label="Follower snapshots" />
        </section>
        <section className={box}>
          <h3 className="text-lg font-bold">Post views by publication date</h3>
          <p className="mt-2 text-2xl font-bold">{metricValue(views)}</p>
          <ChangeBadge change={viewsChange} cohort/><DashboardChart points={viewPoints} bars label="Views on posts published on each date" />
        </section>
      </div>
      {catalogue.failed && <p role="alert" className="text-xs text-amber-800">Content report refresh failed. Previously retrieved content is not newly verified. <button className="underline" onClick={catalogue.refresh}>Retry content report</button></p>}
      <div className="grid gap-4 xl:grid-cols-[2fr_3fr]">
        <section className={box}>
          <h3 className="text-lg font-bold">Content performance</h3>
          <p className="mt-1 text-xs text-slate-500">Imported content mix in selected period</p>
          {rows.length ? <div className="mt-6 flex flex-wrap items-center gap-5">
            <div className="relative flex h-36 w-36 shrink-0 items-center justify-center rounded-full" style={{background:`conic-gradient(${gradient})`}}>
              <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full bg-white">
                <span className="text-2xl font-bold">{rows.length}</span>
                <span className="text-xs text-slate-500">Total posts</span>
              </div>
            </div>
            <div className="min-w-32 flex-1 space-y-3">
              {formats.map((f,i) => <div key={f.format} className="flex items-center gap-2 text-sm">
                <span className="h-3 w-3 rounded-full" style={{background:colors[i%colors.length]}} />
                <span className="flex-1 capitalize">{f.format}</span>
                <span className="text-slate-500">{f.count} ({(f.count/rows.length*100).toFixed(1)}%)</span>
              </div>)}
            </div>
          </div> : <p className="mt-6 text-sm text-slate-500">No matching imported content available.</p>}
        </section>
        <section className={box}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-bold">Top performing content</h3>
            <button onClick={() => setTab("content")} className="text-sm font-medium text-blue-600">View all content →</button>
          </div>
          <p className="mt-1 text-xs text-slate-500">Highest lifetime engagement among selected publications</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr>{["Content","Type","Views","Reach","Engagement"].map(h => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{top.map(p => <tr key={p.id} className="border-b border-slate-100">
                <td className="p-2"><div className="flex items-center gap-2"><PublicationThumbnail publication={p} /><div className="min-w-0"><p className="line-clamp-1 font-medium">{p.caption || (p.format === "story" ? "Instagram Story" : "Caption unavailable")}</p><p className="text-xs text-slate-500">{p.published_at ? dubaiDate(p.published_at) : "Date unavailable"}</p></div></div></td>
                <td className="p-2 capitalize">{p.format ?? "Unknown"}</td>
                {["posts.views","posts.reach","posts.engagement"].map(name => <td key={name} className="p-2 tabular-nums">{metricValue(lifetimeMetric(p,name))}</td>)}
              </tr>)}</tbody>
            </table>
            {!top.length && <p className="py-4 text-sm text-slate-500">Performance data unavailable.</p>}
          </div>
        </section>
      </div>
      <p className="text-[11px] text-slate-500">{range ? `${range.from} – ${range.to} inclusive.` : "Available retained history."} Provider account dates are UTC; publication display dates are Dubai. Comparisons use matching windows and definitions. Post totals are attributed to publication date, not the day interactions arrived. {publicationCount ?? "Unavailable"} publications retained across all dates. Account report retrieved {time(retrievedAt)}.</p>
      <details className="rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-medium text-slate-600">Detailed measurements and reporting history</summary>
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-3">{selected.map((m,i) => <MetricCard key={i} label={metricLabel(m.name,account.platform)} metric={m} />)}</div>
          <History account={account} range={range} getToken={getToken} revision={revision} />
        </div>
      </details>
    </> : <Content account={account} range={range} getToken={getToken} revision={revision} />}
  </div>;
}

function CommercialContext({ getToken, revision }: { getToken: () => Promise<string>; revision: number }) {
  const report = useReport<{ as_of: string; accounts: { paying: number; registered: number }; contacts: { unique_contacts: number } }>("/api/admin/marketing/business", getToken, revision);
  return <Panel title="Commercial context" report={report}><p className="mt-3 text-sm text-slate-500">Existing business-wide reporting. These customers and contacts are not attributed to organic content. Social audiences overlap. Organic-attributed revenue, CAC and ROAS are unavailable.</p>
    {report.data && <><div className="mt-4 grid gap-3 sm:grid-cols-3">{[["Verified paying customers", report.data.accounts.paying], ["Eligible app registrations", report.data.accounts.registered], ["Consolidated contacts", report.data.contacts.unique_contacts]].map(([label, value]) => <div key={label} className="rounded-lg border border-slate-200 p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold">{typeof value === "number" ? value.toLocaleString("en-GB") : "Unavailable"}</p></div>)}</div><p className="mt-3 text-xs text-slate-500">Business snapshot as of {time(report.data.as_of)}. Organic account, publication and date filters do not apply.</p></>}
  </Panel>;
}
export default function OrganicSocial({ getToken, revision, onBack }: { getToken: () => Promise<string>; revision: number; onBack?:()=>void }) {
  const [refresh,setRefresh]=useState(0);
  const [collecting,setCollecting]=useState(false);
  const [notice,setNotice]=useState("");
  async function manualRefresh() {
    if (collecting) return;
    setCollecting(true);
    setNotice("Checking for a due Zernio import…");
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/marketing/social", {
        method:"POST", headers:{Authorization:`Bearer ${token}`}, cache:"no-store", signal:AbortSignal.timeout(65000),
      });
      if (!response.ok) throw new Error();
      setNotice(refreshMessage(await response.json()));
    } catch {
      setNotice("Import could not be confirmed. Check the last successful sync times.");
    } finally {
      setCollecting(false);
      setRefresh(v=>v+1);
    }
  }
  const report=useReport<Base & {accounts:SocialAccount[]}>("/api/admin/marketing/social?section=accounts",getToken,revision+refresh);
  const { navigation, updateNavigation } = useMarketingNavigation();
  const accountId=navigation.socialAccount, tab=navigation.socialTab;
  const setAccountId=(id:string)=>updateNavigation({socialAccount:id,socialPost:""});
  const setTab=(value:"overview"|"content")=>updateNavigation({socialTab:value, socialPost:""});
  const account=report.data?.accounts.find(a=>a.id===accountId)??report.data?.accounts[0];
  const posts = useReport<Base & {publications:PostPublication[]}>(
    tab === "posts" ? "/api/admin/marketing/social?section=posts" : null, getToken, revision + refresh
  );
  // Re-read the stored report while visible. Only the database scheduler contacts Zernio.
  useEffect(() => {
    const reload = () => { if (!document.hidden) setRefresh(v => v + 1); };
    const timer = window.setInterval(reload, 30 * 60 * 1000);
    document.addEventListener("visibilitychange", reload);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", reload);
    };
  }, []);
  if (tab === "posts") return <PostOverview
    accounts={report.data?.accounts} publications={posts.data?.publications}
    loading={collecting || report.loading || posts.loading} failed={report.failed || posts.failed}
    refresh={manualRefresh} refreshKey={refresh} checkedAt={report.data?.retrieved_at} notice={notice}
    recommendation={<TodayReel getToken={getToken} revision={revision+refresh} />}
    reelReview={(post, accounts) => <ReelReview post={post} accounts={accounts} getToken={getToken} revision={revision+refresh} />}
    detail={(account, id, close) => <ContentDetail embedded account={account} publication={id}
      getToken={getToken} revision={revision+refresh} close={close}/>}
  />;
  const selector=<label className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 sm:w-[290px]">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold uppercase text-white" aria-hidden="true">{account?.platform.slice(0,1)}</span>
    <span className="sr-only">Social account</span><select aria-label="Social account" className="min-w-0 w-full bg-white text-sm font-semibold text-slate-900" value={account?.id??""} onChange={e=>setAccountId(e.target.value)}>{report.data?.accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.platform}</option>)}</select>
  </label>;
  return <div className="grid min-h-[900px] bg-[#f8faff] text-slate-950 lg:grid-cols-[185px_minmax(0,1fr)]">
    <aside className="flex flex-col border-b border-slate-200 bg-white/70 p-4 lg:border-b-0 lg:border-r">
      <div className="mb-5 flex items-center gap-2 border-b border-slate-100 pb-5 text-sm font-bold"><span className="rounded-lg bg-blue-600 p-2 text-white"><DashboardIcon symbol="▱"/></span>Social Analytics</div>
      <nav aria-label="Organic social pages" className="flex flex-wrap gap-2 lg:flex-col">
        <button type="button" className="rounded-lg px-3 py-3 text-left text-sm font-semibold text-blue-700 hover:bg-blue-50" onClick={()=>updateNavigation({socialTab:"posts", socialPost:""})}>← All posts</button>
        {(["overview","content"] as const).map(t=><button key={t} onClick={()=>setTab(t)} aria-current={tab===t?"page":undefined} className={`flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-semibold capitalize ${tab===t?"bg-blue-50 text-blue-600":"text-slate-700 hover:bg-slate-50"}`}><DashboardIcon symbol={t==="overview"?"▱":"▷"}/>{t}</button>)}</nav>
      <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-xs text-slate-500 lg:mt-auto">
        <p>{report.data?.accounts.length??"—"} independently reported accounts</p><p>Read-only analytics</p>
        {onBack&&<button onClick={onBack} className="text-blue-700">← Marketing reports</button>}
      </div>
    </aside>
    <div className="min-w-0">
      <div className="flex h-12 items-center justify-end gap-3 border-b border-slate-100 bg-white/60 px-5 text-xs text-slate-500"><span>Administrator</span><button className="rounded-lg border border-slate-200 px-3 py-1.5" disabled={collecting || report.loading} onClick={manualRefresh}>Refresh analytics</button></div>
      <div className="space-y-5 p-4 sm:p-6">
        <header><h2 className="text-[28px] font-bold tracking-tight">{tab==="overview"?"Organic Social Analytics":"Content Analytics"}</h2><p className="mt-1 text-sm text-slate-600">{tab==="overview"?"Audience growth and content performance":"See which posts are driving views, reach and engagement"}</p></header>
        {notice && !report.failed && <p role="status" className="text-sm text-slate-600">{notice}</p>}
        {report.loading&&<p role="status" className="text-xs text-slate-500">Refreshing connected account catalogue…</p>}
        {report.failed&&<p role="alert" className="text-sm text-amber-800">Account catalogue refresh unavailable; prior data retains its original freshness. <button className="underline" onClick={report.refresh}>Retry accounts</button></p>}
        {account&&<AccountDashboard key={account.id} account={account} getToken={getToken} revision={revision+refresh} tab={tab} setTab={setTab} selector={selector}/>}
        <details className="rounded-xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer text-sm font-medium text-slate-600">Business-wide commercial context</summary><div className="mt-4"><CommercialContext getToken={getToken} revision={revision+refresh}/></div></details>
      </div>
    </div>
  </div>;
}
