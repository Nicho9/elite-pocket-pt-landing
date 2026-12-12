import { requireNewsletterAdmin } from "../../newsletter/auth";
import { createMarketingClient } from "../../../../../lib/marketing/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const date = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization, Cookie" } });
}
export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, { routeName: "marketing-organic-report" });
    if ("error" in admin) return admin.error ?? reply({ error: "Administrator verification unavailable" }, 503);
    const q = new URL(request.url).searchParams;
    const section = q.get("section") ?? "accounts";
    const account = q.get("account"), publication = q.get("publication"), from = q.get("from"), to = q.get("to");
    if (!["accounts", "account", "content", "detail", "history"].includes(section) ||
      (section !== "accounts" && (!account || !uuid.test(account))) ||
      (publication !== null && !uuid.test(publication)) || (section === "detail" && !publication) ||
      ((from === null) !== (to === null)) || (from !== null && to !== null && (!date(from) || !date(to) || from > to))) {
      return reply({ error: "Invalid organic report selection" }, 400);
    }
    const { data, error } = await createMarketingClient().rpc("marketing_organic_report_v1", {
      p_section: section, p_account: account, p_publication: publication, p_from: from, p_to: to,
    }).abortSignal(AbortSignal.any([request.signal, AbortSignal.timeout(10000)]));
    if (error || data?.schema_version !== 1 || typeof data.retrieved_at !== "string") {
      return reply({ error: "Organic reporting is temporarily unavailable", code: "report_unavailable" }, 503);
    }
    return reply(data);
  } catch {
    return reply({ error: "Organic reporting is temporarily unavailable", code: "report_unavailable" }, 503);
  }
}
