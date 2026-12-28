import { requireNewsletterAdmin } from "../../newsletter/auth";
import { createMarketingClient } from "../../../../../lib/marketing/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sectionFunctions = {
  webinars: "marketing_webinar_activity_v1",
  consultations: "marketing_consultation_activity_v1",
  payments: "marketing_historical_payments_v1",
} as const;

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Vary": "Authorization, Cookie",
    },
  });
}

export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, {
      routeName: "marketing-business-dashboard",
    });

    if ("error" in admin) {
      return admin.error ?? reply(
        { error: "Administrator verification unavailable" },
        503
      );
    }

    const section = new URL(request.url).searchParams.get("section");
    if (section !== null && !Object.hasOwn(sectionFunctions, section)) {
      return reply({ error: "Unknown business report section" }, 400);
    }

    const client = createMarketingClient();
    if (section !== null) {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
      const { data, error } = await client
        .rpc(sectionFunctions[section as keyof typeof sectionFunctions])
        .abortSignal(signal);
      if (!error && data?.schema_version === 1 && typeof data.as_of === "string" &&
        (section === "webinars" ? Array.isArray(data.webinars) :
          section === "payments" ? Array.isArray(data.currencies) : Number.isSafeInteger(data.clients))) {
        if (section === "webinars" && data.webinars.some((w: { slug: string }) => w.slug === "post-workout-nutrition")) {
          try {
            const extra = await client.rpc("post_workout_report_v1", { p: {} }).abortSignal(signal);
            if (!extra.error && extra.data?.registration_coverage === "post_workout_register") {
              const { recorded_registrations, identifiable_registrants, registered_participants, registered_completions,
                first_registration_at, last_registration_at, registration_coverage } = extra.data;
              const summary = { recorded_registrations, identifiable_registrants, registered_participants, registered_completions,
                first_registration_at, last_registration_at, registration_coverage };
              data.webinars = data.webinars.map((w: { slug: string }) =>
                w.slug === "post-workout-nutrition" ? { ...w, ...summary } : w);
            }
          } catch { /* Preserve catalogue and account figures independently. */ }
        }
        return reply({ ...data, available: true });
      }
      // Keep the real catalogue visible while proposed activity metrics are unavailable.
      if (section === "webinars") {
        const catalogue = await client.from("vip_webinars")
          .select("id,slug,title,access_tier,is_published").order("title").abortSignal(signal);
        if (!catalogue.error && Array.isArray(catalogue.data)) {
          return reply({ schema_version: 1, available: false, as_of: null, webinars: catalogue.data });
        }
      }
      return reply({ error: "Business section reporting unavailable" }, 503);
    }


    const { data, error } = await client
      .rpc("marketing_business_dashboard_v1")
      .abortSignal(
        AbortSignal.any([
          request.signal,
          AbortSignal.timeout(10000),
        ])
      );

    if (
      error ||
      data?.schema_version !== 1 ||
      !data.accounts ||
      !data.contacts ||
      !data.newsletter ||
      !Array.isArray(data.acquisition_sources) ||
      !Array.isArray(data.channel_performance)
    ) {
      return reply(
        { error: "Business reporting unavailable" },
        503
      );
    }

    return reply(data);
  } catch {
    return reply(
      { error: "Business reporting unavailable" },
      503
    );
  }
}
