import { requireNewsletterAdmin } from "../../newsletter/auth";
import { createMarketingClient } from "../../../../../lib/marketing/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const date = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
// Reviewed original publication IDs for historical YouTube copies with rewritten
// titles. Each pair was checked against the frames, content and running time.
// Keep the editorial links private and independent of the provider's identifiers.
const reviewedOriginals: Record<string, string> = {
  "d0cf246d-d560-4439-9738-7549e77b4f99": "301155a2-91bf-4a17-8820-edaefdde64c1", // Protein myths
  "228546ce-f6a2-41f5-b939-ea376b588f15": "1ba9fe19-73da-44bb-881e-ebd5efb2577b", // Nutrition timing
  "e2f57376-856f-4b74-b975-bb9c0dae4c09": "e737920e-eebd-4440-8ea1-438a76a17ab9", // Apple pie protein shake
};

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
    if (section === "posts") {
      if ([...q.keys()].some(key => key !== "section") || q.getAll("section").length !== 1) {
        return reply({ error: "Invalid organic report selection" }, 400);
      }
      const { data, error } = await createMarketingClient().rpc("marketing_organic_posts_v1")
        .abortSignal(AbortSignal.any([request.signal, AbortSignal.timeout(10000)]));
      if (error || data?.schema_version !== 1 || !Array.isArray(data.publications) ||
        !Number.isFinite(Date.parse(data.retrieved_at))) {
        return reply({ error: "Organic reporting is temporarily unavailable", code: "report_unavailable" }, 503);
      }
      const publications = data.publications.map((row: { id: string }) => {
        const original = reviewedOriginals[row.id];
        return original ? { ...row, reviewed_original_id: original } : row;
      });
      return reply({ ...data, publications });
    }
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
