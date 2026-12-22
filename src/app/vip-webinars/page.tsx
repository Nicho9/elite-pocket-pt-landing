"use client";

import Link from "next/link";
import PublicHeader from "../_components/PublicHeader";
import { useEffect, useMemo, useState } from "react";
import { createBrowserSupabaseClient } from "../../lib/supabaseClient";

type WebinarRecord = Record<string, unknown>;

const POST_WORKOUT_SLUG = "post-workout-nutrition";
const PERFORMANCE_NUTRITION_WEBINAR_SLUG = "an-introduction-to-performance-nutrition";
const WEBINAR_DISPLAY_PRIORITY: Record<string, number> = {
  [POST_WORKOUT_SLUG]: -1,
  [PERFORMANCE_NUTRITION_WEBINAR_SLUG]: 0,
  "insulin-resistance-what-it-is-and-what-does-it-affect": 1,
};

function readString(record: WebinarRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "";
}

function readNumber(record: WebinarRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }

  return null;
}

function formatReleaseDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Coming soon";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatCountdown(value: string, now: number) {
  const releaseAt = new Date(value).getTime();
  const difference = Math.max(releaseAt - now, 0);
  const days = Math.floor(difference / (1000 * 60 * 60 * 24));
  const hours = Math.floor((difference / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((difference / (1000 * 60)) % 60);

  if (days > 0) {
    return `${days}d ${hours}h`;
  }

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return minutes ? `${minutes}m` : "Under a minute";
}

function webinarIsLocked(webinar: WebinarRecord, now: number) {
  const releaseAt = readString(webinar, ["scheduled_release_at", "release_at"]);
  if (!releaseAt) {
    return false;
  }

  const releaseTime = new Date(releaseAt).getTime();
  return !Number.isFinite(releaseTime) || releaseTime > now;
}

function tierOf(webinar: WebinarRecord) {
  return readString(webinar, ["access_tier"]).toLowerCase();
}

function WebinarCard({ webinar, now }: { webinar: WebinarRecord; now: number }) {
  const slug = readString(webinar, ["slug"]);
  const free = tierOf(webinar) === "free";
  const supported = slug === POST_WORKOUT_SLUG || slug === PERFORMANCE_NUTRITION_WEBINAR_SLUG;
  const locked = webinarIsLocked(webinar, now);
  const releaseAt = readString(webinar, ["scheduled_release_at", "release_at"]);
  const validDate = Number.isFinite(Date.parse(releaseAt));
  const duration = readNumber(webinar, ["duration_minutes", "duration"]);
  const thumbnail = readString(webinar, ["thumbnail_url"]);
  const description = readString(webinar, ["short_description", "description", "summary", "intro"])
    .replace(/^A live educational webinar /i, "An educational webinar ");
  const preview = process.env.NODE_ENV === "development" && slug === PERFORMANCE_NUTRITION_WEBINAR_SLUG;
  // Only the two known free lessons have registration handlers. Other tiers
  // never inherit a registration route, even when their slug looks familiar.
  const actionable = !locked && slug && (free ? supported : tierOf(webinar) === "vip");
  const status = locked ? "Upcoming" : supported && free ? "On demand" : "Released";
  const body = (
    <>
      <div className={`aspect-video bg-[#eaf2ff] bg-cover bg-center ${locked ? "opacity-80" : ""}`}
        style={thumbnail ? { backgroundImage: `url("${thumbnail}")` } : undefined} />
      <div className="flex flex-1 flex-col items-start p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className={`rounded-full px-3 py-1 ${free ? "bg-[#e3f7ee] text-[#0a6041]" : "bg-[#101b35] text-white"}`}>{free ? "Free" : "VIP only"}</span>
          <span className="text-[#1157d8]">{status}</span>
          {duration !== null && <span className="text-[#475569]">· {duration} min</span>}
          {preview && <span>Local preview</span>}
        </div>
        <h3 className="mt-4 text-2xl font-bold leading-tight tracking-tight text-[#0b1220]">{readString(webinar, ["title", "name"]) || "Webinar"}</h3>
        {description && <p className="mt-3 mb-5 leading-relaxed text-[#475569]">{description}</p>}
        {locked ? <p className="mt-auto text-sm font-semibold">{validDate ? `Opens ${formatReleaseDate(releaseAt)} · ${formatCountdown(releaseAt, now)}` : "Release date to be confirmed"}</p>
          : actionable ? <span className={`mt-auto inline-flex min-h-12 items-center gap-3 rounded-full px-6 font-bold text-white ${free ? "bg-[#1157d8] group-hover:bg-[#0a3999]" : "bg-[#101b35]"}`}>
            {free ? "Register free" : "View VIP webinar"} <span aria-hidden="true">→</span>
          </span> : <p>Access unavailable</p>}
      </div>
    </>
  );
  const card = "group flex min-w-0 flex-col overflow-hidden rounded-3xl border border-[#dce4ef] bg-white shadow-sm focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#1157d8]";
  if (!actionable) return <div className={card} aria-disabled="true">{body}</div>;
  const path = `/vip-webinars/${encodeURIComponent(slug)}`;
  return <Link className={card} href={free ? path + "/register" : path}>{body}</Link>;
}

export default function VipWebinarsPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [webinars, setWebinars] = useState<WebinarRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadWebinars() {
      setIsLoading(true);
      setErrorMessage("");

      const webinarQuery = supabase.from("vip_webinars").select("*");
      const { data, error } =
        process.env.NODE_ENV === "development"
          ? await webinarQuery.or(`is_published.eq.true,slug.eq.${PERFORMANCE_NUTRITION_WEBINAR_SLUG}`)
          : await webinarQuery.eq("is_published", true);

      if (!isMounted) {
        return;
      }

      if (error) {
        setErrorMessage(error.message);
        setWebinars([]);
      } else {
        setWebinars(Array.isArray(data) ? data : []);
      }

      setIsLoading(false);
    }

    loadWebinars();

    return () => {
      isMounted = false;
    };
  }, [supabase]);

  const sortedWebinars = [...webinars].sort((left, right) => {
    const leftPriority = WEBINAR_DISPLAY_PRIORITY[readString(left, ["slug"])] ?? Number.MAX_SAFE_INTEGER;
    const rightPriority = WEBINAR_DISPLAY_PRIORITY[readString(right, ["slug"])] ?? Number.MAX_SAFE_INTEGER;

    if (leftPriority !== rightPriority) {
      return leftPriority - rightPriority;
    }

    const leftDate = readString(left, ["scheduled_release_at", "release_at", "created_at"]);
    const rightDate = readString(right, ["scheduled_release_at", "release_at", "created_at"]);
    return new Date(leftDate).getTime() - new Date(rightDate).getTime();
  });

  const free = sortedWebinars.filter(item => tierOf(item) === "free");
  const restricted = sortedWebinars.filter(item => tierOf(item) !== "free");
  const renderCard = (webinar: WebinarRecord) => (
    <WebinarCard key={readString(webinar, ["id", "webinar_id", "slug"])} webinar={webinar} now={now} />
  );

  return (
    <>
      <PublicHeader active="VIP Webinars" />
      <main className="min-h-screen bg-[#f5f7fb] px-5 pt-32 pb-20 text-[#101b35]">
        <div className="mx-auto max-w-6xl">
          <header className="max-w-4xl">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#1157d8]">Learn with Coach Mike</p>
            <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-6xl">Free Educational Webinars</h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[#475569]">
              Explore practical lessons in training and nutrition at your own pace. Register free to get started. No paid membership is required for these lessons.
            </p>
          </header>
          {isLoading ? <p className="mt-8" role="status">Loading webinars…</p>
            : errorMessage ? <p className="mt-8" role="alert">{errorMessage}</p>
            : <>
              <section aria-labelledby="free-lessons" className="mt-9">
                <h2 id="free-lessons" className="sr-only">Free lessons</h2>
                <div className="grid gap-6 md:grid-cols-2">{free.map(renderCard)}</div>
                {!free.length && <p>No free sessions are published currently.</p>}
              </section>
              {restricted.length > 0 && <section aria-labelledby="vip-library" className="mt-14 border-t border-[#ccd7e8] pt-10">
                <h2 id="vip-library" className="text-3xl font-bold tracking-tight">VIP-only library</h2>
                <p className="mt-2 mb-6 text-[#475569]">Sign in with an eligible VIP account to access these sessions.</p>
                <div className="grid gap-6 md:grid-cols-2">{restricted.map(renderCard)}</div>
              </section>}
            </>}
        </div>
      </main>
    </>
  );
}
