import { campaignQuery } from "@/lib/marketing/landing";
import { after, NextRequest, NextResponse } from "next/server";
import { createMarketingClient } from "../../../lib/marketing/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;

  if (!UUID.test(code)) {
    return new NextResponse("Link not found", { status: 404 });
  }

  try {
    const client = createMarketingClient();

    const { data, error } = await client.rpc(
      "marketing_resolve_link_v1",
      { p_code: code }
    );

    if (error) throw error;

    const path = data?.destination_path;

    if (
      typeof path !== "string" ||
      path.length > 500 ||
      (path !== "/#pricing" && !/^\/[a-zA-Z0-9/_-]*$/.test(path)) ||
      path.startsWith("//")
    ) {
      return new NextResponse("Link not found", { status: 404 });
    }

    const destination = new URL(path, request.nextUrl.origin);
    destination.searchParams.set("eppt_campaign", code);

    for (const [name, value] of campaignQuery(request.nextUrl.searchParams)) {
      if (name !== "eppt_campaign") destination.searchParams.set(name, value);
    }
    if (path === "/" && request.nextUrl.searchParams.get("section") === "pricing") {
      destination.hash = "pricing";
    }

    const response = NextResponse.redirect(destination, 302);

    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");

    if (process.env.MARKETING_ACQUISITION_ENABLED === "true") {
      after(async () => {
        try {
          const { error } = await client.rpc(
            "marketing_count_campaign_request_v1",
            { p_code: code }
          ).abortSignal(AbortSignal.timeout(2000));

          if (error) throw error;
        } catch {
          console.warn("Aggregate campaign measurement failed");
        }
      });
    }

    return response;
  } catch {
    return new NextResponse(
      "Link temporarily unavailable",
      { status: 503 }
    );
  }
}
