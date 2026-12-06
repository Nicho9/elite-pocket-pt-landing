import { createClient } from "@supabase/supabase-js";
import { requireNewsletterAdmin } from "../auth";
import { errorResponse, jsonResponse } from "../responses";
import { readObject } from "@/lib/newsletterDelivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const admin = await requireNewsletterAdmin(request, {
    routeName: "automated-communications",
  });

  if ("error" in admin) return admin.error;

  const client = createClient(
    admin.supabaseUrl,
    admin.serviceRoleKey,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  const [analytics, feedback, communications] = await Promise.all([
    client.rpc("customer_communications_analytics_v1"),
    client.rpc("customer_cancellation_feedback_report_v1"),
    client.rpc("customer_communications_admin_v1", {
      p_action: "list",
      p: {},
    }),
  ]);

  if (
    feedback.error || !feedback.data ||
    communications.error || !communications.data ||
    analytics.error || !analytics.data ||
    !Array.isArray(analytics.data.recipients) ||
    !Array.isArray(communications.data.templates) ||
    !Array.isArray(feedback.data.responses)
  ) {
    return errorResponse("Communications data is unavailable.", 503);
  }

  return jsonResponse({
    success: true,
    feedback: feedback.data,
    communications: communications.data,
    analytics: analytics.data,
  }, 200);
}

export async function POST(request: Request) {
  const admin = await requireNewsletterAdmin(request, {
    routeName: "automated-communications-save",
  });

  if ("error" in admin) return admin.error;

  let body;

  try {
    body = await readObject(request, 150000);
  } catch {
    return errorResponse("Invalid request.", 400);
  }

  if (
    body.action !== "save" ||
    typeof body.template_key !== "string" ||
    !["paid_welcome", "registered_unpaid", "paid_cancellation"]
      .includes(body.template_key) ||
    typeof body.subject !== "string" ||
    typeof body.preview_text !== "string" ||
    typeof body.html_body !== "string" ||
    !Number.isSafeInteger(body.expected_version)
  ) {
    return errorResponse("Invalid template data.", 400);
  }

  const client = createClient(
    admin.supabaseUrl,
    admin.serviceRoleKey,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  const { data, error } = await client.rpc(
    "customer_communications_admin_v1",
    {
      p_action: "save",
      p: {
        template_key: body.template_key,
        expected_version: body.expected_version,
        subject: body.subject,
        preview_text: body.preview_text,
        html_body: body.html_body,
        actor: "administrator",
      },
    }
  );

  if (error || !data) {
    const knownErrors: Record<string, string> = {
      template_version_conflict: "This template has changed. Refresh before saving.",
      disable_template_before_editing: "Disable the automation before editing.",
      invalid_template_content: "Invalid email content.",
      approved_header_required: "The approved email header is required.",
      first_name_required: "The first name placeholder is required.",
      survey_link_required: "The cancellation survey link is required.",
    };

    const message = Object.keys(knownErrors).find(
      key => error?.message.includes(key)
    );

    return errorResponse(
      message ? knownErrors[message] : "Unable to save template.",
      message ? 409 : 503
    );
  }

  return jsonResponse({ success: true, result: data }, 200);
}
