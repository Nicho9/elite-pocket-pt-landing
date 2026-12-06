import { serviceClient } from "@/lib/newsletterDelivery/service";
import { eligibleDestination } from "@/lib/newsletterDelivery/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64"
);

const headers = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(
  request: Request,
  context: {
    params: Promise<{
      token: string;
      action: string[];
    }>;
  }
) {
  const { token, action } = await context.params;

  const isOpen = action.length === 1 && action[0] === "o";

  const isClick =
    action.length === 2 &&
    action[0] === "c" &&
    /^[a-f0-9]{64}$/.test(action[1]);

  if (!uuid.test(token) || (!isOpen && !isClick)) {
    return new Response(null, { status: 404, headers });
  }

  try {
    const { data, error } = await serviceClient().rpc(
      "customer_communications_track_v1",
      {
        p_action: isOpen ? "open" : "click",
        p_token: token,
        p_link_id: isClick ? action[1] : null,
      }
    );

    if (error) throw new Error("tracking_failed");

    if (isOpen) {
      return new Response(pixel, {
        headers: {
          ...headers,
          "Content-Type": "image/png",
        },
      });
    }

    if (
      data?.status !== "recorded" ||
      !data.destination ||
      !eligibleDestination(data.destination)
    ) {
      return new Response(null, { status: 404, headers });
    }

    return new Response(null, {
      status: 302,
      headers: {
        ...headers,
        Location: data.destination,
      },
    });
  } catch {
    console.error("customer_communication_tracking_failed");
    return new Response(null, { status: 503, headers });
  }
}
