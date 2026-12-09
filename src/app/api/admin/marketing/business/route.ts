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
      routeName: "marketing-business-dashboard",
    });

    if ("error" in admin) {
      return admin.error ?? reply(
        { error: "Administrator verification unavailable" },
        503
      );
    }

    const client = createMarketingClient();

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
