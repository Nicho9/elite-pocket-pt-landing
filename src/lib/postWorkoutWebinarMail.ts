import "server-only";
import { Resend } from "resend";
import { buildNewsletterEmailHtml } from "./newsletterHtml";
import { serviceClient } from "./newsletterDelivery/service";
import { NEWSLETTER_ORIGIN } from "./newsletterDelivery/tracking";
import { classifyProvider } from "./newsletterDelivery/worker";
import { POST_WORKOUT_WEBINAR_SLUG, webinarAccessLink } from "./postWorkoutWebinarSession";

type Claim = { email: string; mail_id: string; lease: string; key: string; issued: number; attempt: number };

export function accessMessage(row: Claim) {
  const link = NEWSLETTER_ORIGIN + "/vip-webinars/" + POST_WORKOUT_WEBINAR_SLUG + "/access#" +
    webinarAccessLink(row.key, row.issued);
  const title = "The Post-Workout Nutrition Blueprint";
  return {
    from: "Elite Pocket PT <hello@elitepocketpt.com>",
    to: row.email,
    subject: "Your access to " + title,
    text: title + "\nOpen your webinar within 30 days. Keep this link private.\n" + link,
    html: buildNewsletterEmailHtml({
      title, previewText: "Your personal webinar link is ready.",
      bodyHtml: '<p>Start the webinar or return to your last completed lesson.</p>' +
        '<p><a style="display:inline-block;background:#1157d8;color:#fff;padding:14px 22px;border-radius:8px;font-weight:bold" href="' +
        link + '">Open my webinar</a></p><p>Your personal link expires after 30 days. Please keep it private.</p>',
      footerHtml: "<p>You received this access link because this address was registered for the Elite Pocket PT webinar. If that wasn’t you, please ignore this email.</p>",
    }),
    tags: [{ name: "eppt_webinar_access", value: row.mail_id }],
  };
}

export async function webinarMailRpc(op: string, p: Record<string, unknown>) {
  const { data, error } = await serviceClient().rpc("post_workout_mail_v1", { op, p })
    .abortSignal(AbortSignal.timeout(3500));
  if (error || !data) throw new Error("webinar_delivery_database");
  return data;
}

export async function deliverWebinarAccess(id?: string) {
  if (process.env.NEWSLETTER_DELIVERY_ENABLED !== "true" || !process.env.RESEND_API_KEY ||
      !process.env.POST_WORKOUT_WEBINAR_SESSION_SECRET || (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production")) return;
  try {
    const row: Claim = await webinarMailRpc("claim", { id });
    if (!row.mail_id) return;
    let outcome;
    try {
      const message = accessMessage(row);
      const provider = new Resend(process.env.RESEND_API_KEY);
      const options = {
        idempotencyKey: "webinar-access/" + row.mail_id, signal: AbortSignal.timeout(7000),
      };
      outcome = classifyProvider(await provider.emails.send(message, options), row.attempt);
    } catch {
      outcome = { outcome: "retry", error_code: "uncertain_transport", retry_seconds: 60 };
    }
    await webinarMailRpc("settle", { mail_id: row.mail_id, lease: row.lease, ...outcome });
  } catch {
    // The next scheduled tick reclaims an expired lease with exactly the same key.
    console.warn("Webinar access delivery deferred");
  }
}
