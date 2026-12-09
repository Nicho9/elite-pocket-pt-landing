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
      routeName: "marketing-newsletter-analytics",
    });

    if ("error" in admin) {
      return admin.error ?? reply(
        { error: "Administrator verification unavailable" },
        503
      );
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
