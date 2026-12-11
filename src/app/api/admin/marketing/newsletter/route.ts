import { requireNewsletterAdmin } from "../../newsletter/auth";
import { createMarketingClient } from "../../../../../lib/marketing/server";
import { newsletterDestinationReport } from "../../../../../lib/marketing/newsletterPresentation";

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
      routeName: "marketing-newsletter-analytics",
    });

    if ("error" in admin) {
      return admin.error ?? reply(
        { error: "Administrator verification unavailable" },
        503
      );
    }

    const campaign = new URL(request.url).searchParams.get("campaign");
    if (campaign !== null) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaign)) {
        return reply({ error: "Invalid campaign" }, 400);
      }
      const client = createMarketingClient();
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
      const eligible = await client.rpc("marketing_newsletter_campaigns_v1").abortSignal(signal);
      if (eligible.error || !Array.isArray(eligible.data)) return reply({ error: "Newsletter analytics unavailable" }, 503);
      if (!eligible.data.some(row => row.id === campaign)) return reply({ error: "Campaign not available in production reporting" }, 404);
      const { data, error } = await client
        .rpc("newsletter_report_v1", { p_draft: campaign, p_kind: "production", p_offset: 0 })
        .abortSignal(signal);
      if (error || typeof data?.legacy !== "boolean") return reply({ error: "Destination analytics unavailable" }, 503);
      return reply(newsletterDestinationReport(data));
    }

    const { data, error } = await createMarketingClient()
      .rpc("marketing_newsletter_campaigns_v1")
      .abortSignal(AbortSignal.any([
        request.signal,
        AbortSignal.timeout(15000),
      ]));

    if (error || !Array.isArray(data)) {
      return reply(
        { error: "Newsletter analytics unavailable" },
        503
      );
    }

    return reply({ campaigns: data });
  } catch {
    return reply(
      { error: "Newsletter analytics unavailable" },
      503
    );
  }
}
