"use client";
import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabaseClient";

export async function requestReport<T>(url: string, signal?: AbortSignal, body?: unknown): Promise<T> {
  const { data: { session } } = await createBrowserSupabaseClient().auth.getSession();
  if (!session) throw Error("Sign in again.");
  const response = await fetch(url, {
    cache: "no-store",
    signal,
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw Error(
      response.status === 409
        ? "Duplicate evidence or newer revision. Refresh and review."
        : response.status === 400
        ? "Check the dates, amount, currency and reference."
        : "Report unavailable. Check access and database configuration.",
    );
  }
  return response.json();
}
export function useReport<T>(url: string | null) {
  const [revision, retry] = useState(0);
  const [result, set] = useState<{ key: string; data?: T; error?: string }>();
  const key = url + "#" + revision;
  useEffect(() => {
    if (!url) return;
    const control = new AbortController();
    requestReport<T>(url, AbortSignal.any([control.signal, AbortSignal.timeout(25000)]))
      .then((data) => {
        if (!control.signal.aborted) set({ key, data });
      })
      .catch((e) => {
        if (!control.signal.aborted) set({ key, error: e.message });
      });
    return () => control.abort();
  }, [url, key]);
  return { ...(result?.key === key ? result : {}), retry: () => retry((v) => v + 1) };
}
