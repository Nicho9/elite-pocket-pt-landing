import { requireNewsletterAdmin } from "../../newsletter/auth";
import { readTrafficReport } from "../../../../../lib/marketing/trafficReport";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, { routeName: "marketing-website-traffic" });
    if ("error" in admin) return Response.json({ error: "Administrator access required" }, {
      status: admin.error?.status ?? 503, headers: { "Cache-Control": "private, no-store", Vary: "Authorization, Cookie" },
    });
    const token = process.env.VERCEL_ANALYTICS_TOKEN;
    if (!token) return Response.json({ error: "Website analytics not configured" }, { status: 503,
      headers: { "Cache-Control": "private, no-store", Vary: "Authorization, Cookie" } });
    return readTrafficReport(request, token);
  } catch { return Response.json({ error: "Website analytics unavailable" }, { status: 503,
    headers: { "Cache-Control": "private, no-store", Vary: "Authorization, Cookie" } }); }
}
