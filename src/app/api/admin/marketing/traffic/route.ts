import { requireNewsletterAdmin } from "../../newsletter/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROJECT = "prj_Y9UdFtSmJKFiN6VuMYdbqQjZdQiA";
const TEAM = "team_ruPT81i4pm2nDAsn37ocnRvT";

const FILTER = "requestPath in ('/','/newsletter','/consultations','/vip-webinars','/vip-webinars/post-workout-nutrition','/vip-webinars/post-workout-nutrition/register','/elite-band','/how-to','/elite-8-week-transformation')";

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Vary": "Authorization, Cookie",
    },
  });
}

export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, {
      routeName: "marketing-website-traffic",
    });

    if ("error" in admin) {
      return reply({ error: "Administrator access required" },
        admin.error?.status ?? 503);
    }

    const token = process.env.VERCEL_ANALYTICS_TOKEN;

    if (!token) {
      return reply({ error: "Website analytics not configured" }, 503);
    }

    const period = new URL(request.url).searchParams.get("period") || "30";

    if (!["7", "14", "30"].includes(period)) {
      return reply({ error: "Unsupported reporting period" }, 400);
    }

    const until = new Date();
    const since = new Date(until);
    since.setUTCDate(since.getUTCDate() - Number(period));
    since.setUTCHours(0, 0, 0, 0);

    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(15000),
    ]);

    async function query(
      endpoint: "count" | "aggregate",
      by?: string,
      limit = 100,
      lifetime = false
    ) {
      const url = new URL(
        `https://api.vercel.com/v1/query/web-analytics/visits/${endpoint}`
      );

      url.searchParams.set("teamId", TEAM);
      url.searchParams.set("projectId", PROJECT);
      url.searchParams.set("filter", FILTER);

      if (!lifetime) {
        url.searchParams.set("since", since.toISOString());
        url.searchParams.set("until", until.toISOString());
      }

      if (by) {
        url.searchParams.set("by", by);
        url.searchParams.set("limit", String(limit));
      }

      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal,
      });

      if (!response.ok) {
        throw new Error("Analytics request failed");
      }

      const result = await response.json();

      if (result.version !== 1 || result.data == null) {
        throw new Error("Invalid analytics response");
      }

      return result;
    }

    const results = await Promise.allSettled([
      query("count"),
      query("aggregate", "day", 31),
      query("aggregate", "referrerHostname"),
      query("aggregate", "requestPath"),
      query("aggregate", "utmSource"),
      query("count", undefined, 100, true),
    ]);

    const read = (index: number) => {
      const result = results[index];
      return result.status === "fulfilled" ? result.value : null;
    };

    if (results.every(result => result.status === "rejected")) {
      return reply({ error: "Website analytics unavailable" }, 503);
    }

    return reply({
      schema_version: 1,
      as_of: new Date().toISOString(),
      period_days: Number(period),
      totals: read(0),
      daily: read(1),
      referrals: read(2),
      pages: read(3),
      campaigns: read(4),
      lifetime: read(5),
      engagement_duration: null,
    });
  } catch {
    return reply({ error: "Website analytics unavailable" }, 503);
  }
}
