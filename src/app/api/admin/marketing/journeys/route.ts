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
      routeName: "marketing-customer-journeys",
    });

    if ("error" in admin) {
      return reply(
        { error: "Administrator access required" },
        admin.error?.status ?? 503
      );
    }

    const { data, error } = await createMarketingClient()
      .rpc("marketing_customer_journeys_v1")
      .abortSignal(AbortSignal.any([
        request.signal,
        AbortSignal.timeout(15000),
      ]));

    if (
      error ||
      data?.schema_version !== 1 ||
      !Array.isArray(data.customers)
    ) {
      return reply(
        { error: "Customer journeys unavailable" },
        503
      );
    }

    return reply(data);
  } catch {
    return reply(
      { error: "Customer journeys unavailable" },
      503
    );
  }
}
