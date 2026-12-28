import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireNewsletterAdmin } from "@/app/api/admin/newsletter/auth";

export function answer(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Authorization" },
  });
}
export async function adminDb(request: Request) {
  const auth = await requireNewsletterAdmin(request, { routeName: "admin-reports" });
  if ("error" in auth) {
    return { denied: answer({ error: "Administrator required" }, auth.error?.status || 503) };
  }
  return {
    actor: auth.adminUserId,
    db: createClient(auth.supabaseUrl, auth.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}
// This client has no write operations and never accepts a browser-provided target.
export async function intake(scope: "members" | "vip" | "finance", detail: boolean) {
  const ref = process.env.WEBSITE_INTAKE_REF, key = process.env.WEBSITE_INTAKE_SECRET;
  if (
    ref !== "xihextvkmyznsunuyquy" || !key?.startsWith("sb_secret_") ||
    [process.env.SB_SERVICE_ROLE_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY].includes(key) ||
    process.env.COMMERCIAL_MODE !== "production"
  ) return null;
  const r = await fetch("https://" + ref + ".supabase.co/rest/v1/rpc/admin_intake_report_v1", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ scope, detail }),
  });
  if (!r.ok) return null;
  const list = await r.json();
  return Array.isArray(list) ? list : null;
}
