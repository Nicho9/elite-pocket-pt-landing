import type { SupabaseClient } from "@supabase/supabase-js";

export async function coachingRequest<T>(client: SupabaseClient, path = "", init: RequestInit = {}): Promise<T> {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session) throw new Error("Your session has expired. Sign in again.");
  const response = await fetch(`/api/admin/vip-clients${path}`, {
    // Keep deployment authentication alongside the application's bearer authentication.
    ...init, cache: "no-store", credentials: "same-origin",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Personal coaching is temporarily unavailable.");
  return payload as T;
}
