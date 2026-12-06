import { serviceClient } from "@/lib/newsletterDelivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const headers = {
  "Cache-Control": "no-store",
  "Content-Type": "text/html; charset=utf-8",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

function page(title: string, content: string, status = 200) {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Elite Pocket PT</title>
</head>
<body style="margin:0;background:#f5f7fb;font-family:Arial,sans-serif;color:#111827;">
<main style="max-width:480px;margin:60px auto;padding:32px;background:white;border-left:12px solid #0B1F4D;border-right:12px solid #0B1F4D;">
<p style="color:#1157D8;font-weight:bold;">ELITE POCKET PT</p>
<h1>${title}</h1>
${content}
</main>
</body>
</html>`,
    { status, headers }
  );
}

type Context = {
  params: Promise<{ token: string }>;
};

export async function GET(
  request: Request,
  context: Context
) {
  const { token } = await context.params;

  if (!uuid.test(token)) {
    return page("Invalid link", "<p>This link is invalid.</p>", 404);
  }

  try {
    const { data, error } = await serviceClient().rpc(
      "customer_communications_track_v1",
      {
        p_action: "unsubscribe_validate",
        p_token: token,
        p_link_id: null,
      }
    );

    if (error) throw new Error("validation_failed");

    if (data?.status !== "valid") {
      return page("Invalid link", "<p>This link is invalid.</p>", 404);
    }

    return page(
      "Unsubscribe",
      `<p>You can unsubscribe from automated Elite Pocket PT customer communications.</p>
<form method="POST">
<input type="hidden" name="List-Unsubscribe" value="One-Click">
<button type="submit" style="background:#1157D8;color:white;border:0;padding:14px 24px;border-radius:6px;font-weight:bold;cursor:pointer;">
Confirm unsubscribe
</button>
</form>`
    );
  } catch {
    return page(
      "Temporarily unavailable",
      "<p>Please try again later.</p>",
      503
    );
  }
}

export async function POST(
  request: Request,
  context: Context
) {
  const { token } = await context.params;

  if (!uuid.test(token)) {
    return page("Invalid link", "<p>This link is invalid.</p>", 404);
  }

  try {
    const contentType = request.headers.get("content-type") || "";

    if (!contentType.startsWith("application/x-www-form-urlencoded") &&
        !contentType.startsWith("multipart/form-data")) {
      return page("Invalid request", "<p>Please use the unsubscribe link.</p>", 400);
    }

    const reader = request.body?.getReader();
    if (!reader) return page("Invalid request", "<p>Missing request.</p>", 400);

    let size = 0;
    const chunks: Uint8Array[] = [];

    try {
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        size += result.value.length;

        if (size > 8192) {
          await reader.cancel();
          return page("Invalid request", "<p>Request too large.</p>", 413);
        }

        chunks.push(result.value);
      }
    } finally {
      reader.releaseLock();
    }

    const form = await new Response(
      Buffer.concat(chunks),
      { headers: { "Content-Type": contentType } }
    ).formData();

    if (form.get("List-Unsubscribe") !== "One-Click") {
      return page("Invalid request", "<p>Confirmation is required.</p>", 400);
    }

    const { data, error } = await serviceClient().rpc(
      "customer_communications_track_v1",
      {
        p_action: "unsubscribe",
        p_token: token,
        p_link_id: null,
      }
    );

    if (error) throw new Error("unsubscribe_failed");

    if (data?.status !== "unsubscribed") {
      return page("Invalid link", "<p>This link is invalid.</p>", 404);
    }

    return page(
      "Successfully unsubscribed",
      "<p>You have been unsubscribed from automated Elite Pocket PT customer communications.</p>"
    );
  } catch {
    return page(
      "Temporarily unavailable",
      "<p>Please try again later.</p>",
      503
    );
  }
}
