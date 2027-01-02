"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useMarketingNavigation } from "../../../lib/marketing/navigation";
import { safePublicationUrl, syncLabel, type SocialAccount } from "../../../lib/marketing/organic";
import {
  accountBreakdown, originalPosts, platformNames, type OriginalPost, type Platform, type PostPublication,
} from "../../../lib/marketing/organicPosts";

const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric" });
const sync = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const views = (value: number | null) => value == null ? "—" : value.toLocaleString("en-GB");
const control = "min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium hover:border-slate-400";

const marks = {
  instagram: <g fill="none" stroke="#db2777" strokeWidth="2.4"><rect x="2" y="2" width="20" height="20" rx="6"/><circle cx="12" cy="12" r="4.7"/><circle cx="18" cy="6" r="1.4" fill="#db2777" stroke="none"/></g>,
  facebook: <><circle cx="12" cy="12" r="11.5" fill="#1877F2"/><path fill="white" d="M10 23.5v-8H7V12h3V9c0-3 1.6-4.7 4.6-4.7l2.7.2v3.2h-1.8C14.2 7.7 14 8.4 14 9.5V12h3.3l-.6 3.5H14v8Z"/></>,
  youtube: <><rect x=".5" y="4" width="23" height="16" rx="4.5" fill="#f00"/><path fill="white" d="M10 8v8l6.5-4Z"/></>,
  tiktok: <path fill="currentColor" d="M13 2h4a5 5 0 0 0 5 5v4a9 9 0 0 1-5-1.5V16a7 7 0 1 1-7-7v4a3 3 0 1 0 3 3Z"/>,
  linkedin: <><rect width="22" height="22" x="1" y="1" rx="3" fill="#0a66c2"/><path stroke="white" strokeWidth="3" fill="none" d="M6.3 10v9m5-9v9m0-4.5c0-4.8 6.4-5.2 6.4-.7V19"/><circle cx="6.3" cy="6.5" r="1.8" fill="white"/></>,
};
function Icon({ platform }: { platform: Platform }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">{marks[platform]}</svg>;
}

function thumbnailUrl(value: string | null) {
  const src = safePublicationUrl(value);
  if (!src) return null;
  const { pathname, searchParams } = new URL(src);
  if (/\.mp4$/i.test(pathname) || /(?:^|[/_.-])(?:placeholder|no[-_]?image|image[-_]?unavailable)(?:[/_.-]|$)/i.test(pathname)) return null;

  // Meta signs CDN URLs with a hexadecimal expiry. TikTok uses Unix seconds.
  const oe = searchParams.get("oe");
  const expires = oe && /^[0-9a-f]{8}$/i.test(oe)
    ? parseInt(oe, 16)
    : Number(searchParams.get("x-expires") ?? searchParams.get("Expires"));
  return expires > 0 && expires * 1000 <= Date.now() ? null : src;
}

function Preview({ post }: { post: OriginalPost }) {
  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState<string | null>(null);
  const candidates = post.rows.flatMap(r => [thumbnailUrl(r.thumbnail_url), thumbnailUrl(r.thumbnail_alternate ?? null)]).filter((u): u is string => !!u && !failed.includes(u));
  const src = candidates.find(u => u.startsWith("https://i.ytimg.com/")) || candidates[0];
  const clip = post.rows.map(r => safePublicationUrl(r.preview_url)).find(u => u && !failed.includes(u));
  const limited = post.rows.some(r => r.view_reason === "insufficient_viewers");
  const reject = () => setFailed(previous => [...previous, src]);
  const seconds = Math.round(post.rows.find(r => r.duration_seconds)?.duration_seconds ?? 0);
  return <div className="relative aspect-[2/1] overflow-hidden bg-linear-to-br from-slate-600 to-slate-900 text-white">
    {/* Provider thumbnails can expire. Fall through to another copy of this post. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {src ? <img key={src} loading="lazy" referrerPolicy="no-referrer" alt="" src={src} onError={reject}
      style={{ opacity: loaded === src ? 1 : 0 }}
      onLoad={({ currentTarget: image }) => {
        // YouTube can return a decodable 120 × 90 placeholder even on a 404.
        if (image.naturalWidth <= 120 && image.naturalHeight <= 90) reject();
        else setLoaded(src);
      }}
      className="h-full w-full object-cover object-[50%_36%] transition-transform duration-300 motion-safe:group-hover:scale-[1.025]" />
      : clip ? <video key={clip} src={clip.split("#")[0] + "#t=0.1"} muted playsInline preload="metadata"
        aria-hidden="true" onError={() => setFailed(previous => [...previous, clip])}
        className="h-full w-full object-cover object-[50%_36%]" />
      : <span className="absolute inset-x-0 top-1/3 text-center text-sm text-slate-200">No preview available</span>}
    {seconds > 0 && <span className="absolute right-3 top-3 rounded-md bg-black/65 px-2 py-1 text-xs font-medium">▶ {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>}
    <div className="absolute inset-x-0 bottom-0 flex items-baseline gap-2 bg-linear-to-t from-black/85 to-transparent px-5 pt-10 pb-3">
      <strong className="text-3xl tracking-tight">{views(post.views)}</strong>
      <span className="text-sm font-medium">{post.views == null ? limited ? "Too few viewers for insights" : "Views unavailable" : post.partial ? "Known views" : "Total views"}</span>
    </div>
  </div>;
}

function AccountRows({ post, accounts, open, active }: {
  post: OriginalPost; accounts: SocialAccount[]; open: (id: string) => void; active?: string;
}) {
  return <div className={active ? "divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-4" :
    "mx-4 divide-y divide-slate-100 border-t border-slate-100 pb-2"}>
    {accountBreakdown(post, accounts).map(({ account, copies, views: count, partial }) => {
      const platform = account.platform as Platform;
      const status = !copies.length ? "No publication" : count == null ? "Views unavailable" :
        views(count) + (partial ? " known views" : " views");
      const label = [platformNames[platform], account.name, status].join(" · ");
      const selected = copies.some(row => row.id === active);
      return <div key={account.id} data-account={account.id} className={active ? "py-2" : "py-0.5"}>
        <button type="button" aria-label={label} title={label} disabled={!copies.length}
          onClick={() => open(copies[0].id)}
          className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-1 text-left text-sm enabled:cursor-pointer enabled:hover:bg-blue-50 enabled:hover:text-blue-700 disabled:text-slate-500 [&>svg]:shrink-0 ${selected ? "font-semibold text-blue-700" : ""}`}>
          <Icon platform={platform}/>
          <span className="min-w-0 wrap-anywhere">{account.name}</span>
          {copies.length > 1 && <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{copies.length} posts</span>}
          <span className="ml-auto font-semibold tabular-nums">{count == null
            ? <span className="text-xs font-normal">{status}</span> : views(count) + (partial ? "+" : "")}</span>
        </button>
        {(active || copies.length > 1) && copies.map((row, index) => {
          const url = safePublicationUrl(row.permalink);
          const name = copies.length > 1 ? "Post " + (index + 1) : "Post";
          return <div key={row.id} data-publication={row.id}
            className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-8 pr-1 text-xs">
            {url ? <a href={url} target="_blank" rel="noopener noreferrer"
              aria-label={`Open ${account.name} ${name} in ${platformNames[platform]}`}
              className="font-medium text-blue-700 hover:underline">{name} ↗</a>
              : <span className="text-slate-500">{name} · No link</span>}
            {row.published_at && <span className="text-slate-500">{sync.format(new Date(row.published_at))}</span>}
            <button type="button" aria-pressed={row.id === active} onClick={() => open(row.id)}
              aria-label={`View analytics for ${account.name} ${name}`}
              className="ml-auto rounded-md px-2 py-1.5 font-medium text-slate-700 tabular-nums hover:bg-blue-50 aria-pressed:bg-blue-50 aria-pressed:text-blue-700">
              {row.views == null ? "Views unavailable" : views(row.views) + " views"} ›
            </button>
          </div>;
        })}
      </div>;
    })}
  </div>;
}

function Card({ post, accounts, open }: { post: OriginalPost; accounts: SocialAccount[]; open: (id: string) => void }) {
  return <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-shadow hover:shadow-md">
    <button type="button" className="group flex flex-1 cursor-pointer flex-col text-left focus-visible:outline-offset-[-3px] [&>div]:w-full" onClick={() => open(post.rows[0].id)}>
      <Preview post={post} />
      <div className="px-5 pt-4 pb-3">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          {post.published ? date.format(new Date(post.published)) : "Date unavailable"}
          {post.partial && <span className="text-amber-800">· {post.views == null ? post.rows.some(r => r.view_reason === "sync_pending") ? "Awaiting provider" : "Insights unavailable" : `Views for ${post.rows.filter(r => r.views != null).length} of ${post.rows.length} copies`}</span>}
          {post.rows.some(r => r.stale) && <span className="text-amber-800">· Stale data</span>}
          <span aria-hidden="true" className="ml-auto text-lg leading-4 text-blue-600">↗</span>
        </div>
        <span className="mt-2 line-clamp-2 min-h-12 text-lg leading-6 font-semibold tracking-tight wrap-anywhere group-hover:text-blue-700">{post.title}</span>
      </div>
    </button>
    <AccountRows post={post} accounts={accounts} open={open} />
  </article>;
}

type Props = {
  accounts?: SocialAccount[];
  publications?: PostPublication[];
  loading: boolean;
  failed: boolean;
  refresh: () => void;
  notice?: string;
  checkedAt?: string;
  refreshKey?: number;
  recommendation?: ReactNode;
  reelReview?: (post: OriginalPost, accounts: SocialAccount[]) => ReactNode;
  detail: (account: SocialAccount, id: string, close: () => void) => ReactNode;
};

export default function PostOverview({ accounts, publications, loading, failed, refresh, notice, checkedAt, refreshKey, detail, recommendation, reelReview }: Props) {
  const { navigation, updateNavigation } = useMarketingNavigation();
  const [stories, setStories] = useState(false);
  const [search, setSearch] = useState("");
  const [popular, setPopular] = useState(false);
  const [limit, setLimit] = useState(12);
  const posts = useMemo(() => originalPosts(publications ?? []), [publications]);
  const selected = posts.find(p => p.rows.some(r => r.id === navigation.socialPost));
  const active = selected?.rows.find(r => r.id === navigation.socialPost);
  const account = accounts?.find(a => a.id === active?.account_id);
  const open = (id: string) => {
    updateNavigation({ socialPost: id });
    window.scrollTo(0, 0);
  };
  const close = () => updateNavigation({ socialPost: "" });
  const sourceDates = selected?.rows.flatMap(row => row.source_as_of ? [Date.parse(row.source_as_of)] : []) ?? [];
  const warning = failed && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
    Couldn’t load the latest report. <button type="button" className="underline" onClick={refresh}>Try again</button>
  </p>;
  if (selected && active && accounts && account) return <section className="space-y-5">
    <button type="button" onClick={close} className="text-sm font-semibold text-blue-700">← All posts</button>
    {warning}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-2xl font-bold tracking-tight wrap-anywhere">{selected.title}</h2>
      <span className="text-lg font-semibold">{selected.views == null ? "Views unavailable" :
        views(selected.views) + (selected.partial ? " known views" : " total views")}</span>
    </div>
    <div className="space-y-1 text-sm text-slate-600">
      {sourceDates.length > 0 && <p>Provider timestamps · {sync.formatRange(Math.min(...sourceDates), Math.max(...sourceDates))} Dubai</p>}
      {selected.inferred && <p>Some copies were matched using publication metadata. Select a post to check the original.</p>}
    </div>
    {selected.format === "video" && reelReview?.(selected, accounts)}
    <AccountRows post={selected} accounts={accounts} open={open} active={active.id} />
    {detail(account, active.id, close)}
  </section>;

  const now = checkedAt ? Date.parse(checkedAt) : 0;
  const attention = accounts?.filter(a => syncLabel(a,now) !== "Synced") ?? [];
  const updates = accounts?.flatMap(a => a.last_success_at ? [Date.parse(a.last_success_at)] : []) ?? [];
  const term = search.trim().toLowerCase();
  const filtered = posts.filter(p => (p.format === "story") === stories &&
    (!term || p.title.toLowerCase().includes(term) || p.rows.some(r => r.caption?.toLowerCase().includes(term))));
  if (popular) filtered.sort((a,b) => (b.views ?? -1) - (a.views ?? -1));
  const completeRoster = accounts?.length === 7 && new Set(accounts.map(a => a.id)).size === 7 &&
    accounts.every(a => Object.hasOwn(platformNames, a.platform)) &&
    publications?.every(row => accounts.some(a => a.id === row.account_id && a.platform === row.platform));
  return <section className="space-y-5 py-2">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Organic Social</h2>
        <p className="mt-1 text-sm text-slate-500">{accounts && accounts.length + " accounts"}
          {!!updates.length && " · Latest import " + sync.format(Math.max(...updates)) + " Dubai"}
        </p>
        {accounts && <details className="mt-1 text-sm text-slate-600">
          <summary className="cursor-pointer">{accounts.length - attention.length} of {accounts.length} synced · Account status</summary>
          <ul className="mt-2 space-y-1">{accounts.map(a =>
            <li key={a.id}><button type="button" className="text-left hover:underline"
              onClick={() => updateNavigation({socialTab:"overview",socialAccount:a.id,socialPost:""})}>
              {a.name} · {a.platform} · {syncLabel(a,now)} · {a.last_success_at ? sync.format(Date.parse(a.last_success_at))+" Dubai" : "No successful import"}
            </button></li>)}</ul>
        </details>}
        {attention.length > 0 && <button type="button" className="mt-1 text-sm font-medium text-amber-800 hover:underline"
          onClick={() => updateNavigation({ socialTab: "overview", socialAccount: attention[0].id, socialPost: "" })}>
          {attention.length === 1 ? syncLabel(attention[0],now) + " · " + attention[0].name : "Sync issues · " + attention.length + " accounts"} →
        </button>}
      </div>
      <div className="flex gap-2">
        <button type="button" className={control} onClick={refresh} disabled={loading} aria-label="Refresh organic reports" title="Refresh reports and check for a due Zernio import">
          <svg aria-hidden="true" className={loading ? "animate-spin" : ""} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 4v6h-6M20.5 10a9 9 0 1 0 0 5"/></svg>
        </button>
        <button type="button" className="rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
          onClick={() => updateNavigation({ socialTab: "overview", socialPost: "" })}>Account analytics →</button>
      </div>
    </div>
    {!stories && recommendation}
    {warning}
    {notice && !failed && <p role="status" className="text-sm text-slate-600">{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex rounded-xl bg-slate-200/70 p-1">
        {["Posts", "Stories"].map((name, i) => <button type="button" key={name} onClick={() => {setStories(!!i); setLimit(12);}}
          aria-pressed={stories === !!i} className="rounded-lg px-4 py-1.5 text-sm font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-slate-950 aria-pressed:shadow-xs">{name}</button>)}
      </div>
      <div className="flex w-full gap-2 sm:w-auto">
        <input type="search" value={search} placeholder="Search posts" aria-label="Search posts" onChange={e => {setSearch(e.target.value); setLimit(12);}}
          className={control + " min-w-0 flex-1 sm:w-64"}/>
        <select aria-label="Sort posts" value={popular ? "views" : "newest"} className={control}
          onChange={e => {setPopular(e.target.value === "views"); setLimit(12);}}>
          <option value="newest">Newest first</option><option value="views">Most views</option>
        </select>
      </div>
    </div>
    {!publications || !accounts ? !failed && <p role="status">Loading posts…</p> :
      !completeRoster ? <p role="alert">The seven-account catalogue is incomplete. Refresh the stored reports to try again.</p> :
      !filtered.length ?
      <p className="py-12 text-center text-slate-600">No {stories ? "stories" : "posts"} found.</p> : <>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.slice(0, limit).map(post => <Card post={post} accounts={accounts} key={post.id + ":" + refreshKey} open={open} />)}
      </div>
      {filtered.length > limit && <div className="text-center"><button type="button" className={control} onClick={() => setLimit(n => n + 12)}>Show more {stories ? "stories" : "posts"}</button></div>}
    </>}
  </section>;
}
