import { createClient } from "@supabase/supabase-js";
import { hasPostWorkoutWebinarSession, POST_WORKOUT_WEBINAR_SLUG } from "./postWorkoutWebinarSession";

export function postWorkoutJson(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function createPostWorkoutServerClient() {
  const url = process.env.SB_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SB_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function loadPublishedPostWorkoutWebinar() {
  const client = createPostWorkoutServerClient();
  if (!client) return { response: postWorkoutJson({ error: "Webinar service is temporarily unavailable." }, 503) };
  const { data, error } = await client.from("vip_webinars")
    .select("id,slug,title,short_description,full_description,thumbnail_url,duration_minutes,access_tier,is_published")
    .eq("slug", POST_WORKOUT_WEBINAR_SLUG).eq("is_published", true).eq("access_tier", "free").maybeSingle();
  if (error) return { response: postWorkoutJson({ error: "Webinar service is temporarily unavailable." }, 503) };
  // Never bypass publication, including in development and for administrators.
  if (!data || data.slug !== POST_WORKOUT_WEBINAR_SLUG || data.is_published !== true || data.access_tier !== "free") {
    return { response: postWorkoutJson({ error: "This webinar is not currently available." }, 404) };
  }
  return { client, webinar: data };
}

export async function requirePostWorkoutRegistration(request: Request, member?: { id?: string }): Promise<Response | null> {
  if (hasPostWorkoutWebinarSession(request)) return null;
  const authorization = request.headers.get("authorization") || "";
  if (!authorization) return postWorkoutJson({ error: "Please register for free webinar access." }, 403);
  const bearer = /^Bearer ([^\s]+)$/i.exec(authorization)?.[1];
  if (!bearer) return postWorkoutJson({ error: "Your account session could not be verified. Please sign in again." }, 401);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SB_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SB_ANON_KEY;
  if (!url || !key) return postWorkoutJson({ error: "Account access could not be checked. Please try again." }, 503);
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${bearer}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(bearer);
  if (error || !data.user) return postWorkoutJson({ error: "Your account session could not be verified. Please sign in again." }, 401);

  // Only independently verified, server-configured Auth UUIDs qualify. Never
  // infer this list from public.User.role or client-provided metadata.
  const administratorIds = (process.env.POST_WORKOUT_WEBINAR_ADMIN_IDS || "").split(",")
    .map((id) => id.trim().toLowerCase())
    .filter((id) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id));
  if (administratorIds.includes(data.user.id.toLowerCase())) return null;

  // Existing read-only view over protected Subscription rows. It already
  // includes active/trialing subscriptions with an unexpired period. Do not
  // call app verification RPCs/functions: those may persist billing changes.
  const { data: entitlement, error: entitlementError } = await client
    .from("v_user_has_active_subscription").select("has_access").eq("user_id", data.user.id).maybeSingle();
  if (entitlementError) return postWorkoutJson({ error: "Account access could not be checked. Please try again." }, 503);
  if (entitlement?.has_access === true && member) member.id = data.user.id;
  return entitlement?.has_access === true ? null
    : postWorkoutJson({ error: "Please register for free webinar access." }, 403);
}
