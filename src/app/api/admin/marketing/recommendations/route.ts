import { createClient } from "@supabase/supabase-js";
import { requireNewsletterAdmin } from "../../newsletter/auth";
import { reviewInput } from "../../../../../lib/marketing-director/validation.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Six records (including look-ahead) stay below Vercel's response limit even
// when every saved evidence snapshot reaches its 512 KiB application limit.
const pageSize = 5;
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization, Cookie" } });
}
async function authorized(request: Request) {
  const admin = await requireNewsletterAdmin(request, { routeName: "marketing-director-recommendations", requireServiceRole: false });
  if ("error" in admin) return { error: reply({ error: "Administrator access required" }, admin.error?.status ?? 503) };
  // Retain the verified user's JWT; database functions independently check auth.uid() + admin role.
  return { client: createClient(admin.supabaseUrl, process.env.SB_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: request.headers.get("authorization")! } },
  }) };
}
export async function GET(request: Request) {
  try {
    const auth = await authorized(request); if ("error" in auth) return auth.error;
    const p = new URL(request.url).searchParams;
    if (p.size === 1 && p.get("view") === "today-reel") {
      // Keep ordinary inbox reads and reviews independent of the Reel view.
      const [{ dubaiDate }, { todaysReel }] = await Promise.all([
        import("../../../../../lib/marketing/organic"),
        import("../../../../../lib/marketing/reelReview"),
      ]);
      const day = dubaiDate(new Date());
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
      let before: string | null = null, beforeId: string | null = null;
      // Same verified user and bounded newest-first look-ahead as the admin inbox.
      for (let page = 0; page < 10; page++) {
        const result = await auth.client.rpc("marketing_director_recommendations_v2", {
          p_status: null, p_priority: null, p_before: before, p_before_id: beforeId, p_limit: pageSize,
        }).abortSignal(signal);
        if (result.error || result.data?.schema_version !== 2 || !Array.isArray(result.data.items))
          return reply({ error: "Recommendations unavailable" }, result.error?.code === "42501" ? 403 : 503);
        const items = result.data.items.slice(0, pageSize);
        const brief = todaysReel(items, day);
        const last: { created_at: string; id: string } = items.at(-1);
        if (brief !== undefined || result.data.items.length <= pageSize || dubaiDate(last.created_at) < day)
          return reply({ day, brief: brief ?? null });
        before = last.created_at;
        beforeId = last.id;
      }
      return reply({ error: "Recommendation search incomplete" }, 503);
    }
    if ([...p.keys()].some(k => !["status", "priority", "before", "before_id"].includes(k)) || [...p.keys()].some(k => p.getAll(k).length !== 1)) return reply({ error: "Invalid filter" }, 400);
    const priority = p.get("priority");
    const status = p.get("status"), before = p.get("before"), beforeId = p.get("before_id");
    if ((priority && !["Low", "Medium", "High"].includes(priority)) || (status && !["New", "Reviewed", "Accepted", "Dismissed"].includes(status)) || !!before !== !!beforeId ||
      (before && !Number.isFinite(Date.parse(before))) || (beforeId && !/^[a-f0-9-]{36}$/i.test(beforeId))) return reply({ error: "Invalid filter" }, 400);
    const { data, error } = await auth.client.rpc("marketing_director_recommendations_v2", {
      p_status: status || null, p_priority: priority || null, p_before: before, p_before_id: beforeId, p_limit: pageSize,
    }).abortSignal(AbortSignal.any([request.signal, AbortSignal.timeout(10000)]));
    if (error || data?.schema_version !== 2 || !Array.isArray(data.items)) return reply({ error: "Recommendations unavailable" }, error?.code === "42501" ? 403 : 503);
    const items = data.items.slice(0, pageSize), last = items.at(-1);
    return reply({ schema_version: 2, totals: data.totals, items, next: data.items.length > pageSize ? { before: last.created_at, before_id: last.id } : null });
  } catch { return reply({ error: "Recommendations unavailable" }, 503); }
}
export async function PATCH(request: Request) {
  try {
    const auth = await authorized(request); if ("error" in auth) return auth.error;
    if (request.headers.get("origin") !== new URL(request.url).origin) return reply({ error: "Invalid origin" }, 403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({ error: "JSON required" }, 415);
    if (Number(request.headers.get("content-length")) > 2048) return reply({ error: "Request too large" }, 413);
    const reader = request.body?.getReader(); let raw = "";
    if (reader) { const decoder = new TextDecoder(); for (;;) { const part = await reader.read(); if (part.done) break;
      raw += decoder.decode(part.value, { stream: true }); if (Buffer.byteLength(raw) > 2048) { await reader.cancel(); return reply({ error: "Request too large" }, 413); } } }
    let parsed; try { parsed = reviewInput.safeParse(JSON.parse(raw)); } catch { return reply({ error: "Invalid review" }, 400); }
    if (!parsed.success) return reply({ error: "Invalid review" }, 400);
    const input = parsed.data;
    const { data, error } = await auth.client.rpc("marketing_director_review_v1", {
      p_id: input.id, p_status: input.status, p_expected_version: input.expected_version, p_request_id: input.request_id,
    }).abortSignal(AbortSignal.any([request.signal, AbortSignal.timeout(10000)]));
    if (error) return reply({ error: error.code === "40001" ? "This recommendation changed. Refresh before reviewing." : "Review could not be saved" },
      error.code === "40001" ? 409 : error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 503);
    return reply(data);
  } catch { return reply({ error: "Review could not be saved" }, 503); }
}
