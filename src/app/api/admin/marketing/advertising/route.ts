import { requireNewsletterAdmin } from "../../newsletter/auth";
import { createMarketingClient } from "../../../../../lib/marketing/server";
import { selection } from "../../../../../lib/marketing/paidAdvertising";
import { buildReport } from "../../../../../lib/marketing/paidReport";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Authorization, Cookie" },
  });
}
export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, { routeName: "marketing-paid-report" });
    if ("error" in admin) return reply({ error: "Administrator access required" }, admin.error?.status ?? 503);
    const q = new URL(request.url).searchParams;
    const s = selection(q);
    if (!s || Array.from(q.keys()).some((key) => !Object.hasOwn(s, key) || q.getAll(key).length !== 1)) {
      return reply({ error: "Invalid advertising selection" }, 400);
    }
    // Only Meta has a reporting adapter. Other tabs describe reporting
    // connections, independent of external accounts and campaign tracking URLs.
    if (s.platform === "apple" || s.platform === "google") {
      if (s.campaign) return reply({ error: "Unsupported selection" }, 400);
      return reply({ version: 1, connectedSources: ["meta"], groups: [] });
    }
    const { data, error } = await createMarketingClient().rpc("marketing_paid_report_v1", {
      p_period: s.period,
      p_from: s.from || null,
      p_to: s.to || null,
      p_campaign: s.campaign || null,
      p_adset: s.adset || null,
      p_ad: s.ad || null,
    }).abortSignal(AbortSignal.any([request.signal, AbortSignal.timeout(10000)]));
    if (error?.code === "54000") return reply({ error: "Select a shorter period" }, 413);
    if (error?.code === "22023") return reply({ error: "Invalid date range" }, 400);
    if (error || data?.version !== 1) throw Error();
    return reply(buildReport([{ ...data, platform: "meta", campaignId: s.campaign }]));
  } catch {
    return reply({ error: "Advertising reporting unavailable" }, 503);
  }
}
