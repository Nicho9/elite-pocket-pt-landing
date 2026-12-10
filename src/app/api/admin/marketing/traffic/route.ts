import { requireNewsletterAdmin } from "../../newsletter/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROJECT = "prj_Y9UdFtSmJKFiN6VuMYdbqQjZdQiA";
const TEAM = "team_ruPT81i4pm2nDAsn37ocnRvT";

const FILTER = "requestPath in ('/','/newsletter','/consultations','/vip-webinars','/vip-webinars/post-workout-nutrition','/vip-webinars/post-workout-nutrition/register','/elite-band','/how-to','/elite-8-week-transformation')";

class AnalyticsError extends Error {
  constructor(readonly reason: "unavailable" | "plan_required" | "period_unavailable") {
    super(reason);
  }
}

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
    // Counts exclude the current UTC day. Use that same completed-day window
    // for every selected-period breakdown rather than mixing partial days.
    until.setUTCHours(0, 0, 0, 0);
    const since = new Date(until);
    since.setUTCDate(since.getUTCDate() - Number(period));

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
        // Vercel aggregation includes the UTC day/hour containing `until`.
        // The last millisecond of the previous day yields the same exclusive
        // end boundary as count for both daily and dimension breakdowns.
        url.searchParams.set("until", new Date(
          until.getTime() - (endpoint === "aggregate" ? 1 : 0)
        ).toISOString());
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
        throw new AnalyticsError(response.status === 402 ? "plan_required" : "unavailable");
      }

      const result = await response.json();

      if (result.version !== 1 || result.data == null ||
        !Number.isFinite(Date.parse(result.query?.since)) ||
        !Number.isFinite(Date.parse(result.query?.until))) {
        throw new AnalyticsError("unavailable");
      }

      // Never label a provider-clamped or differently rounded result as the
      // selected period. Other independently successful sections remain usable.
      if (!lifetime && (Date.parse(result.query.since) !== since.getTime() ||
        Date.parse(result.query.until) !== until.getTime())) {
        throw new AnalyticsError("period_unavailable");
      }
      if (by === "day" && (!Array.isArray(result.data) || result.data.some(
        (row: { timestamp?: string }) => !row.timestamp ||
          !Number.isFinite(Date.parse(row.timestamp)) ||
          Date.parse(row.timestamp) < since.getTime() ||
          Date.parse(row.timestamp) >= until.getTime()
      ))) {
        throw new AnalyticsError("period_unavailable");
      }

      return result;
    }

    const results = await Promise.allSettled([
      query("count"),
      query("aggregate", "day", Number(period)),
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
      reporting_period: { since: since.toISOString(), until: until.toISOString(), bucket_timezone: "UTC" },
      section_errors: Object.fromEntries(
        ["totals", "daily", "referrals", "pages", "campaigns", "lifetime"].flatMap((name, index) => {
          const result = results[index];
          return result.status === "rejected"
            ? [[name, result.reason instanceof AnalyticsError ? result.reason.reason : "unavailable"]]
            : [];
        })
      ),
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
