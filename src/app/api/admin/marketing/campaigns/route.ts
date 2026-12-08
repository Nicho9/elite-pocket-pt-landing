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

export async function POST(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, {
      routeName: "marketing-campaign-create",
    });

    if ("error" in admin) {
      return admin.error ?? reply(
        { error: "Administrator verification unavailable" },
        503
      );
    }

    const reader = request.body?.getReader();
    if (!reader) return reply({ error: "Invalid request" }, 400);

    const chunks: Uint8Array[] = [];
    let size = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return reply({ error: "Request too large" }, 413);
      }

      chunks.push(value);
    }

    let body;

    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return reply({ error: "Invalid request" }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return reply({ error: "Invalid campaign" }, 400);
    }

    if (
      typeof body.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.requestId)
    ) {
      return reply({ error: "Invalid request identifier" }, 400);
    }

    const fields = [
      "name", "platform", "destination",
      "source", "medium", "campaign"
    ];

    if (
      !fields.every(key =>
        typeof body[key] === "string" &&
        body[key].trim().length > 0 &&
        body[key].length <= 500
      )
    ) {
      return reply({ error: "Invalid campaign details" }, 400);
    }

    const client = createMarketingClient();

    const { data, error } = await client.rpc(
      "marketing_create_campaign_v2",
      {
        p_request_id: body.requestId,
        p_name: body.name,
        p_platform: body.platform,
        p_destination: body.destination,
        p_source: body.source,
        p_medium: body.medium,
        p_campaign: body.campaign,
      }
    );

    if (error) {
      return reply({ error: "Campaign creation unsuccessful" }, 400);
    }

    return reply(data, 201);
  } catch {
    return reply({ error: "Marketing service unavailable" }, 503);
  }
}


export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, {
      routeName: "marketing-campaign-history",
    });

    if ("error" in admin) {
      return admin.error ?? reply(
        { error: "Administrator verification unavailable" },
        503
      );
    }

    const url = new URL(request.url);
    const offset = Number(url.searchParams.get("offset") ?? "0");

    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
      return reply({ error: "Invalid pagination" }, 400);
    }

    const client = createMarketingClient();

    const { data, error } = await client.rpc(
      "marketing_list_campaigns_v1",
      {
        p_limit: 100,
        p_offset: offset,
      }
    );

    if (
      error ||
      data?.schema_version !== 1 ||
      !Array.isArray(data.campaigns)
    ) {
      return reply({ error: "Campaign history unavailable" }, 503);
    }

    return reply(data);
  } catch {
    return reply({ error: "Marketing service unavailable" }, 503);
  }
}
