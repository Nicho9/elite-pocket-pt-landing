import { createClient } from "@supabase/supabase-js";
import { requireNewsletterAdmin } from "../../newsletter/auth";
import { loadCommercialReport } from "../../../../../lib/subscriptionCommercialReportAdapter";

export const dynamic = "force-dynamic";

function privateResponse(response: Response) {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Authorization, Cookie");
  return response;
}

export async function GET(request: Request) {
  try {
    // Reuse the established getUser + current User.role check; browser role claims are not trusted.
    const admin = await requireNewsletterAdmin(request, {
      routeName: "subscription-commercial-report",
      serviceConfigError: "Verified payment reporting is unavailable.",
    });
    if ("error" in admin) return privateResponse(admin.error ?? Response.json(
      { error: "Administrator verification is unavailable." }, { status: 503 },
    ));
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]);
    const client = createClient(admin.supabaseUrl, admin.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal }) },
    });
    const report = await loadCommercialReport(async (after, limit) => {
      signal.throwIfAborted();
      const { data, error } = await client.rpc("commercial_subscription_report_v1", {
        p_environment: "Production", p_after: after, p_limit: limit,
      }, { get: true }).abortSignal(signal);
      if (error) throw new Error("Commercial report read failed");
      return data;
    });
    return privateResponse(Response.json(report));
  } catch {
    // No customer/provider payloads, credentials or raw upstream errors in logs or responses.
    return privateResponse(Response.json({ error: "Verified payment reporting is unavailable." }, { status: 503 }));
  }
}
