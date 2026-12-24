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

// Display categories only. A badge never authorises access to a lesson.
const audience = new Map([
  ["free", "Free"],
  ["app", "App Members"],
  ["transformation", "Transformation Participants"],
  ["vip", "VIP Members"],
]);

function WebinarCard({ webinar, now }: { webinar: WebinarRecord; now: number }) {
  const slug = readString(webinar, ["slug"]);
  const tier = readString(webinar, ["access_tier"]).toLowerCase();
  const free = tier === "free";
  const supported = slug === POST_WORKOUT_SLUG || slug === PERFORMANCE_NUTRITION_WEBINAR_SLUG;
  const locked = webinarIsLocked(webinar, now);
  const releaseAt = readString(webinar, ["scheduled_release_at", "release_at"]);
  const validDate = Number.isFinite(Date.parse(releaseAt));
  const duration = readNumber(webinar, ["duration_minutes", "duration"]);
  const thumbnail = readString(webinar, ["thumbnail_url"]);
  const description = readString(webinar, ["short_description", "description", "summary", "intro", "full_description"]);
  const preview = process.env.NODE_ENV === "development" && slug === PERFORMANCE_NUTRITION_WEBINAR_SLUG;
  // Only the two known free lessons have registration handlers. Other tiers
  // never inherit a registration route, even when their slug looks familiar.
  const actionable = !locked && slug && (free ? supported : tier === "vip");
  const status = locked ? "Upcoming" : supported && free ? "On demand" : "Released";
  const body = (
    <>
      <div className="relative aspect-video shrink-0 overflow-hidden bg-[#E8EEF7]">
        <div className={`h-full bg-cover bg-center transition duration-500 ${locked ? "grayscale brightness-75" : "group-hover:scale-105"}`}
          style={thumbnail ? { backgroundImage: `url("${thumbnail}")` } : undefined} />
          {locked && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <svg aria-label="Locked" className="h-14 w-14 text-white opacity-60 drop-shadow-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="5" y="10" width="14" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" />
              </svg>
            </div>
          )}
      </div>
      <div className="flex flex-1 flex-col items-start p-5 sm:p-7">
        <div className="flex min-h-[32px] flex-wrap items-center gap-2 text-xs font-bold">
          <span className={`rounded-full px-3 py-1 ${free ? "bg-[#e3f7ee] text-[#0a6041]" : "bg-[#101b35] text-white"}`}>{audience.get(tier) ?? "Restricted"}</span>
          <span className="text-[#1157d8]">{status}</span>
          {duration !== null && <span className="text-[#475569]">· {duration} min</span>}
          {preview && <span>Local preview</span>}
        </div>
        <h2 className="mt-4 min-h-[3.75rem] text-2xl font-bold leading-tight tracking-tight text-[#0b1220]">{readString(webinar, ["title", "name"]) || "Webinar"}</h2>
        {description && <p className="mt-3 mb-5 flex-1 leading-relaxed text-[#475569]">{description}</p>}
        {locked ? <p className="mt-auto flex min-h-12 items-center text-sm font-semibold">{validDate ? `Opens ${formatReleaseDate(releaseAt)} · ${formatCountdown(releaseAt, now)}` : "Coming soon"}</p>
          : actionable ? <span className={`mt-auto inline-flex min-h-12 items-center gap-3 rounded-full px-6 font-bold text-white ${free ? "bg-[#1157d8] group-hover:bg-[#0a3999]" : "bg-[#101b35]"}`}>
            {free ? "Register free" : "View VIP webinar"} <span aria-hidden="true">→</span>
          </span> : <p>Access unavailable</p>}
      </div>
    </>
  );
  const card = "group flex h-full min-w-0 flex-col overflow-hidden rounded-[1.75rem] border border-[#E4EAF4] bg-white shadow-[0_24px_70px_rgba(15,23,42,0.12)] ring-1 ring-white/80 transition focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#1157d8]";
  if (!actionable) return <div className={card} aria-disabled="true">{body}</div>;
  const path = `/vip-webinars/${encodeURIComponent(slug)}`;
  return <Link className={card + " hover:-translate-y-1 hover:border-[#1157D8]/45 hover:shadow-[0_28px_80px_rgba(17,87,216,0.18)]"} href={free ? path + "/register" : path}>{body}</Link>;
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

      const webinarQuery = supabase.from("vip_webinars").select(
        "id,slug,title,short_description,full_description,thumbnail_url,duration_minutes,scheduled_release_at,created_at,is_published,access_tier",
      );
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

  return (
    <>
      <PublicHeader active="Webinars" />
      <main className="min-h-screen bg-[#F5F7FB] pt-[72px] text-[#111827]">
        <section className="relative overflow-hidden px-5 py-10 sm:py-12">
          <div className="absolute inset-0 bg-[linear-gradient(135deg,#FFFFFF_0%,#EEF4FF_42%,#F7FAFC_100%)]" />
          <div className="absolute inset-x-0 top-0 h-56 bg-[radial-gradient(circle_at_18%_10%,rgba(17,87,216,0.15),transparent_34%),radial-gradient(circle_at_82%_0%,rgba(20,83,45,0.12),transparent_30%)]" />

          <div className="relative mx-auto w-full max-w-7xl">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,0.96fr)_minmax(340px,0.54fr)] lg:items-end">
              <div>
                <p className="text-sm font-bold uppercase tracking-[0.22em] text-[#1157D8]">
                  Webinars
                </p>
                <h1 className="mt-4 max-w-4xl text-4xl font-bold tracking-tight text-[#0B1220] sm:text-5xl lg:text-6xl">
                  Interactive education sessions for serious progress.
                </h1>
                <p className="mt-5 max-w-3xl text-lg font-medium leading-8 text-[#374151]">
                  Explore training and nutrition with Coach Mike. Register by email for free webinars or sign in with
                  the membership or programme shown on the webinar.
                </p>
              </div>

              <div className="min-w-0 rounded-[1.75rem] border border-white/80 bg-white/80 p-3 sm:p-5 shadow-[0_24px_70px_rgba(15,23,42,0.10)] backdrop-blur">
                <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#1157D8]">
                  Webinar library
                </p>
                <div className="mt-5 grid grid-cols-3 gap-2">
                  <div className="rounded-2xl border border-[#E5E7EB] bg-white px-1 py-3 text-center sm:px-3">
                    <p className="text-2xl font-bold text-[#0B1220]">{sortedWebinars.length}</p>
                    <p className="mt-1 text-[0.62rem] font-bold uppercase tracking-wide sm:text-xs text-[#64748B]">Sessions</p>
                  </div>
                  <div className="rounded-2xl border border-[#E5E7EB] bg-white px-1 py-3 text-center sm:px-3">
                    <p className="text-2xl font-bold text-[#0B1220]">
                      {sortedWebinars.filter((webinar) => webinarIsLocked(webinar, now)).length}
                    </p>
                    <p className="mt-1 text-[0.62rem] font-bold uppercase tracking-wide sm:text-xs text-[#64748B]">Upcoming</p>
                  </div>
                  <div className="rounded-2xl border border-[#E5E7EB] bg-white px-1 py-3 text-center sm:px-3">
                    <p className="text-2xl font-bold text-[#0B1220]">
                      {sortedWebinars.filter((webinar) => !webinarIsLocked(webinar, now)).length}
                    </p>
                    <p className="mt-1 text-[0.62rem] font-bold uppercase tracking-wide sm:text-xs text-[#64748B]">Released</p>
                  </div>
                </div>
              </div>
            </div>

            {isLoading ? <p className="mt-8" role="status">Loading webinars…</p>
              : errorMessage ? <p className="mt-8" role="alert">{errorMessage}</p>
              : sortedWebinars.length === 0 ? <p className="mt-8">No webinars published yet.</p>
              : <div className="mt-10 space-y-14">
  {[
    {
      title: "Free Masterclasses",
      description: "Expert education to help you look better, feel better and perform better.",
      slugs: ["post-workout-nutrition", "an-introduction-to-performance-nutrition", "nutrition-for-longevity", "nutrition-for-golf-performance", "science-of-fat-loss", "functional-longevity"]
    },
    {
      title: "Transformation Workshops",
      description: "Practical education supporting every stage of your transformation.",
      slugs: []
    },
    {
      title: "VIP Webinars",
      description: "In-depth education for registered Elite Pocket PT app users.",
      slugs: ["insulin-resistance-what-it-is-and-what-does-it-affect", "building-muscle-after-35", "sleep-and-recovery", "supplements-science-vs-marketing"]
    }
  ].map(section => {
    const cards = sortedWebinars.filter(webinar =>
      section.slugs.includes(readString(webinar, ["slug"])) ||
      (section.title === "Transformation Workshops" &&
        readString(webinar, ["access_tier"]) === "transformation")
    );
    return (
      <section key={section.title}>
        <h2 className="text-3xl font-bold tracking-tight text-[#0B1220]">{section.title}</h2>
        <p className="mt-2 text-[#475569]">{section.description}</p>
        <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {cards.map(webinar => (
            <WebinarCard key={readString(webinar, ["id", "slug"])} webinar={webinar} now={now} />
          ))}
          {section.title === "Transformation Workshops" && cards.length === 0 &&
            [
              ["Your Transformation Blueprint", "transformation-blueprint-cover.jpg", "Establish your goals, track progress and build consistent habits."],
              ["Nutrition for Body Composition", "transformation-nutrition-cover.jpg", "Understand calorie balance, protein requirements and muscle preservation."],
              ["Training for Your Transformation", "transformation-training-cover.jpg", "Develop strength, improve conditioning and optimise recovery."],
              ["Maintaining Your Results", "transformation-maintaining-results-cover.jpg", "Build sustainable habits and maintain your results beyond the challenge."]
            ].map(([title, filename, description]) => (
              <WebinarCard
                key={filename}
                now={now}
                webinar={{
                  title,
                  short_description: description,
                  thumbnail_url: "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/" + filename,
                  access_tier: "transformation",
                  scheduled_release_at: "infinity"
                }}
              />
            ))
          }
        </div>
      </section>
    );
  })}
</div>}
          </div>
        </section>
      </main>
    </>
  );
}
