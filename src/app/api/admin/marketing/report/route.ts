import { requireNewsletterAdmin } from "../../newsletter/auth";
import { createMarketingClient } from "../../../../../lib/marketing/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Optional reads of the existing reports let dashboard sections fail/refresh
// independently. The default aggregate response below remains unchanged.
const sections = {
  acquisition: "marketing_acquisition_report_v1",
  funnel: "marketing_acquisition_funnel_v1",
  commercial: "marketing_commercial_report_v1",
  operations: "marketing_operational_health_v1",
  scheduler: "marketing_scheduler_health_v1",
  historical: "marketing_historical_funnel_v1",
} as const;
type Section = keyof typeof sections;

function validSection(section: Section, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  const count = (key: string) => Number.isSafeInteger(data[key]) && Number(data[key]) >= 0;
  if (section === "historical") return ["app_store_clicked", "google_play_clicked", "lead_registration_observations", "app_registered"].every(key => data[key] === undefined || count(key));
  if (data.schema_version !== 1) return false;
  if (section === "funnel") return ["recorded_touchpoints", "observed_sessions", "unique_leads", "newsletter_leads", "webinar_leads", "apple_store_clicks", "google_play_clicks", "likely_app_registrations", "confirmed_paying_customers", "likely_paying_customers", "unattributed_paying_customers"].every(count);
  if (section === "commercial") return ["customer_metrics", "campaign_metrics", "monetary_metrics", "archived_campaign_metrics"].every(key => Array.isArray(data[key])) && data.archived_values_refund_adjusted_after_expiry === false && count("unknown_monetary_values") && count("unknown_refund_status");
  if (section === "scheduler") return Array.isArray(data.jobs);
  if (section === "operations") return typeof data.collection_enabled === "boolean" && typeof data.checked_at === "string";
  return ["campaigns", "sources", "aggregate_campaigns", "archived_campaigns", "archived_sources"].every(key => Array.isArray(data[key])) &&
    ["aggregate_campaign_requests", "archived_recorded_touchpoints", "recorded_touchpoints", "observed_sessions"].every(count) &&
    !!data.status && typeof data.status === "object" && "enabled" in data.status && typeof data.status.enabled === "boolean";
}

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
      routeName: "marketing-acquisition-report",
    });

    if ("error" in admin) {
      return admin.error ?? reply(
        { error: "Administrator verification unavailable" },
        503
      );
    }

    const client = createMarketingClient();

    const params = new URL(request.url).searchParams;
    const from = params.get("from");
    const to = params.get("to");
    const campaign = params.get("campaign");
    const section = params.get("section");
    if (section !== null && !Object.hasOwn(sections, section)) {
      return reply({ error: "Unknown reporting section" }, 400);
    }
    if (section !== null && section !== "funnel" && (from || to || campaign)) {
      return reply({ error: "Date and campaign filters apply only to the tracking funnel" }, 400);
    }

    function validDate(value: string | null) {
      if (!value) return true;
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
      const date = new Date(value + "T00:00:00Z");
      return Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
    }

    if (
      !validDate(from) ||
      !validDate(to) ||
      (from && to && from > to) ||
      (campaign &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaign))
    ) {
      return reply({ error: "Invalid reporting filters" }, 400);
    }

    const start = from
      ? new Date(from + "T00:00:00+04:00").toISOString()
      : null;

    const end = to
      ? new Date(
          new Date(to + "T00:00:00+04:00").getTime() + 86400000
        ).toISOString()
      : null;

    if (section !== null) {
      const selected = section as Section;
      const { data, error } = await client.rpc(sections[selected], selected === "funnel" ? {
        p_from: start, p_to: end, p_campaign_id: campaign || null,
      } : undefined).abortSignal(AbortSignal.any([request.signal, AbortSignal.timeout(5000)]));
      if (error || !validSection(selected, data)) return reply({ error: "Reporting section unavailable" }, 503);
      return reply({
        schema_version: 1, section: selected, retrieved_at: new Date().toISOString(),
        data: selected === "acquisition" ? { ...data, individual_capture_configured: process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED === "true" } : data,
      });
    }

    const funnel = await client.rpc(
      "marketing_acquisition_funnel_v1",
      {
        p_from: start,
        p_to: end,
        p_campaign_id: campaign || null
      }
    ).abortSignal(AbortSignal.timeout(5000));

    const funnelAvailable =
      !funnel.error &&
      funnel.data?.schema_version === 1 &&
      [
        "recorded_touchpoints",
        "observed_sessions",
        "unique_leads",
        "newsletter_leads",
        "webinar_leads",
        "apple_store_clicks",
        "google_play_clicks",
        "likely_app_registrations",
        "confirmed_paying_customers",
        "likely_paying_customers",
        "unattributed_paying_customers"
      ].every(key =>
        Number.isSafeInteger(funnel.data[key]) &&
        funnel.data[key] >= 0
      );


    const { data, error } = await client.rpc(
      "marketing_acquisition_report_v1"
    ).abortSignal(AbortSignal.timeout(5000));

    if (
      error ||
      data?.schema_version !== 1 ||
      !Array.isArray(data.campaigns) ||
      !Array.isArray(data.sources) ||
      !Array.isArray(data.aggregate_campaigns) ||
      !Number.isSafeInteger(data.aggregate_campaign_requests) ||
      data.aggregate_campaign_requests < 0 ||
      !Array.isArray(data.archived_campaigns) ||
      !Array.isArray(data.archived_sources) ||
      !Number.isSafeInteger(data.archived_recorded_touchpoints) ||
      typeof data.status?.enabled !== "boolean" ||
      !Number.isSafeInteger(data.recorded_touchpoints) ||
      !Number.isSafeInteger(data.observed_sessions)
    ) {
      return reply(
        { error: "Acquisition report unavailable" },
        503
      );
    }

    const commercial = await client.rpc(
      "marketing_commercial_report_v1"
    ).abortSignal(AbortSignal.timeout(5000));

    const report = commercial.data;

    const commercialAvailable =
      !commercial.error &&
      report?.schema_version === 1 &&
      Array.isArray(report.customer_metrics) &&
      Array.isArray(report.campaign_metrics) &&
      Array.isArray(report.monetary_metrics) &&
      Array.isArray(report.archived_campaign_metrics) &&
      report.archived_values_refund_adjusted_after_expiry === false &&
      Number.isSafeInteger(report.unknown_monetary_values) &&
      Number.isSafeInteger(report.unknown_refund_status);

    const health = await client.rpc(
      "marketing_operational_health_v1"
    ).abortSignal(AbortSignal.timeout(5000));

    const scheduler = await client.rpc(
      "marketing_scheduler_health_v1"
    ).abortSignal(AbortSignal.timeout(5000));

    const historical = await client.rpc(
      "marketing_historical_funnel_v1"
    ).abortSignal(AbortSignal.timeout(5000));

    return reply({
      ...data,
      historical_funnel: historical.error
        ? null
        : historical.data,
      funnel: funnelAvailable ? funnel.data : null,
      scheduler_health:
        !scheduler.error &&
        scheduler.data?.schema_version === 1 &&
        Array.isArray(scheduler.data.jobs)
          ? scheduler.data
          : null,
      operational_health:
        !health.error && health.data?.schema_version === 1
          ? health.data
          : null,
      commercial_attribution_status:
        commercialAvailable ? "available" : "unavailable",
      commercial: commercialAvailable ? report : null,
    });
  } catch {
    return reply(
      { error: "Marketing service unavailable" },
      503
    );
  }
}
