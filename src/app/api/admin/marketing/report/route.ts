import { requireNewsletterAdmin } from "../../newsletter/auth";
import { createMarketingClient } from "../../../../../lib/marketing/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
