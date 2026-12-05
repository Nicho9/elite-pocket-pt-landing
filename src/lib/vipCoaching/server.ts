import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pageSize = 20;
type Action = "list" | "search" | "add" | "get" | "remove" | "access";
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
}

export async function authorize(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw new HttpError(401, "Sign in to continue.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SB_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SB_SERVICE_ROLE_KEY;
  const ids = (process.env.VIP_COACHING_ADMIN_IDS || "").split(",").map((id) => id.trim().toLowerCase());
  if (!url || !key || !ids.length || ids.some((id) => !uuid.test(id))) {
    throw new HttpError(503, "Personal coaching administration is not configured.");
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  // Validate with Supabase Auth, never trust decoded JWT claims or a submitted ID.
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Your session has expired. Sign in again.");
  if (!ids.includes(data.user.id.toLowerCase())) throw new HttpError(403, "Administrator access required.");
  const admin = await db.rpc("is_admin", { p_uid: data.user.id });
  if (admin.error) throw new HttpError(503, "Administrator access could not be verified.");
  if (admin.data !== true) throw new HttpError(403, "Administrator access required.");
  return { db, actorId: data.user.id };
}

export function checkId(id: unknown): asserts id is string {
  if (typeof id !== "string" || !uuid.test(id)) throw new HttpError(400, "A valid user ID is required.");
}

function checkDatabase(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === "23503") throw new HttpError(404, "That user no longer exists.");
  throw new HttpError(503, "Personal coaching is temporarily unavailable. Please try again.");
}

export async function getClient(db: SupabaseClient, id: string) {
  const { data, error } = await db.rpc("vip_coaching_list_clients_v1", { p_user_id: id, p_limit: 1, p_offset: 0 });
  checkDatabase(error);
  if (!Array.isArray(data) || !data.length) throw new HttpError(404, "This user is not designated for personal coaching.");
  return data[0];
}

export async function handleVipCoaching(request: Request, action: Action, userId?: string) {
  try {
    const { db, actorId } = await authorize(request);
    if (action === "access") return json({ actorId });
    if (action === "add" || action === "remove") {
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, "Request origin is not allowed.");
    }
    if (action === "get" || action === "remove") {
      checkId(userId);
      if (action === "get") return json({ client: await getClient(db, userId) });
      const { error } = await db.from("vip_coaching_clients").delete().eq("user_id", userId);
      checkDatabase(error);
      return json({ removed: true });
    }
    if (action === "add") {
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
        throw new HttpError(415, "Send a JSON request.");
      }
      const text = await request.text();
      if (text.length > 4096) throw new HttpError(413, "Request is too large.");
      let body: unknown;
      try { body = JSON.parse(text); } catch { throw new HttpError(400, "Invalid JSON request."); }
      const id = body && typeof body === "object" && "userId" in body ? body.userId : null;
      checkId(id);
      const { error } = await db.from("vip_coaching_clients").upsert(
        { user_id: id, designated_by: actorId }, { onConflict: "user_id", ignoreDuplicates: true },
      );
      checkDatabase(error);
      return json({ client: await getClient(db, id) });
    }
    const params = new URL(request.url).searchParams;
    const rawPage = params.get("page") || "1";
    if (!/^[1-9]\d{0,4}$/.test(rawPage)) throw new HttpError(400, "Invalid page number.");
    const page = Number(rawPage);
    const query = (params.get("q") || "").trim();
    if (action === "search" && (query.length < 2 || query.length > 100)) {
      throw new HttpError(400, "Enter between 2 and 100 characters to search.");
    }
    const { data, error } = await db.rpc(
      action === "search" ? "vip_coaching_search_users_v1" : "vip_coaching_list_clients_v1",
      { ...(action === "search" ? { p_query: query } : {}), p_limit: pageSize + 1, p_offset: (page - 1) * pageSize },
    );
    checkDatabase(error);
    if (!Array.isArray(data)) throw new HttpError(503, "Personal coaching returned an invalid response.");
    return json({ items: data.slice(0, pageSize), page, hasMore: data.length > pageSize });
  } catch (error) {
    return error instanceof HttpError ? json({ error: error.message }, error.status)
      : json({ error: "Personal coaching is temporarily unavailable. Please try again." }, 503);
  }
}
