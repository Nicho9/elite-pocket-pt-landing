"use client";
import { useEffect, useState } from "react";
export function useReportSection<T>(
  url: string,
  getToken: () => Promise<string>,
  enabled: boolean,
  revision = 0,
) {
  const [result, setResult] = useState<{ data: T; url: string; retrievedAt: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function load() {
      try {
        const token = await getToken();
        if (controller.signal.aborted) return;
        setLoading(true);
        setFailed(false);
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const body = await response.json();
        if (
          body.schema_version !== 1 || body.data == null || !Number.isFinite(Date.parse(body.retrieved_at))
        ) throw new Error();
        if (!controller.signal.aborted) setResult({ data: body.data, url, retrievedAt: body.retrieved_at });
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [url, getToken, enabled, revision, retry]);
  return {
    data: result?.data ?? null,
    loadedUrl: result?.url,
    retrievedAt: result?.retrievedAt,
    loading,
    failed,
    selectionChanged: !!result && result.url !== url,
    refresh: () => setRetry((v) => v + 1),
  };
}
export function reportFeedback(
  state: { data: unknown; retrievedAt?: string; loading: boolean; failed: boolean },
  name: string,
) {
  const generatedAt = state.data && typeof state.data === "object" && "generated_at" in state.data &&
      typeof state.data.generated_at === "string"
    ? state.data.generated_at
    : null;
  return (
    <div className="mt-3 text-sm text-slate-500">
      {(state.loading || (!state.data && !state.failed)) && (
        <p role="status">
          {state.data ? `Refreshing ${name}. Showing previous results.` : `Loading ${name}…`}
        </p>
      )}
      {state.failed && (
        <p role="alert">
          {state.data
            ? `Refresh unavailable. Showing previous ${name}; it has not been newly verified.`
            : `${name} is temporarily unavailable.`}
        </p>
      )}
      {state.retrievedAt && (
        <p className="mt-2 text-xs">
          Report retrieved {new Date(state.retrievedAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })}
          {" "}
          Dubai time. Retrieval time does not replace source event or synchronisation dates.
        </p>
      )}
      {generatedAt && Number.isFinite(Date.parse(generatedAt)) && (
        <p className="mt-1 text-xs">
          Source report generated {new Date(generatedAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })}
          {" "}
          Dubai time.
        </p>
      )}
    </div>
  );
}
