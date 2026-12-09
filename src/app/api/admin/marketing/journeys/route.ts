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

export async function POST(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, {
      routeName: "marketing-acquisition-correction",
    });

    if ("error" in admin) {
      return reply(
        { error: "Administrator access required" },
        admin.error?.status ?? 503
      );
    }

    const raw = await request.text();
    if (raw.length > 4096) {
      return reply({ error: "Request too large" }, 413);
    }

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply({ error: "Invalid request" }, 400);
    }

    if (
      !body ||
      typeof body.userId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.userId) ||
      typeof body.source !== "string" ||
      body.source.length > 100 ||
      typeof body.reason !== "string" ||
      body.reason.trim().length < 1 ||
      body.reason.trim().length > 500
    ) {
      return reply({ error: "Invalid acquisition correction" }, 400);
    }

    const { data, error } = await createMarketingClient()
      .rpc("marketing_correct_acquisition_v1", {
        p_user_id: body.userId,
        p_admin_id: admin.adminUserId,
        p_source: body.source,
        p_reason: body.reason.trim(),
      });

    if (error || data?.status !== "saved") {
      return reply(
        { error: "Acquisition correction could not be saved" },
        400
      );
    }

    return reply(data, 201);
  } catch {
    return reply(
      { error: "Acquisition correction unavailable" },
      503
    );
  }
}
