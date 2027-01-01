import "server-only";
import { Resend } from "resend";
import { classifyProvider } from "@/lib/newsletterDelivery/worker";
import { renderDiaryEmail } from "./diaryEmail";
import { renderReportEmail } from "./reportEmail";
import { origin, rpc, token } from "./server";
import type { Report } from "./diary";

type Job = {
  id: string;
  kind: "access" | "confirmation" | "report";
  email: string;
  claim: string;
  attempts: number;
  report: Report;
  created: number;
};
function message(job: Job) {
  const site = origin();
  let subject: string, body: string;
  if (job.kind === "access") {
    const secret = token("link", job.id, job.created + 1800000);
    // Identical subjects grouped single-use links in the same inbox thread.
    // Keep the time stable on delivery retries and independent of the secret.
    const issued = new Date(job.created).toISOString().slice(0, 19).replace("T", " ");
    subject = "Your private 48-hour diary link · " + issued + " UTC";
    body = renderDiaryEmail(site, secret);
  } else if (job.kind === "confirmation") {
    subject = "We’ve received your two-day diary";
    body = renderDiaryEmail(site);
  } else {
    subject = "Your 48-hour nutrition and exercise report";
    body = renderReportEmail(job.report, site);
  }
  return {
    from: "Elite Pocket PT <hello@elitepocketpt.com>",
    to: job.email,
    subject,
    tags: [{ name: "analysis48_id", value: job.id }, { name: "analysis48_kind", value: job.kind }],
    html: body,
  };
}
export async function deliver(mail?: string) {
  if (!process.env.RESEND_API_KEY || process.env.ANALYSIS48_MAIL_ENABLED?.trim() !== "true") throw Error();
  const job = await rpc<Job>("claim", { mail });
  if (!job.id) return false;
  const payload = message(job);
  let outcome;
  try {
    const options = {
      idempotencyKey: "assessment48/" + job.id,
      signal: AbortSignal.timeout(10000),
    };
    outcome = classifyProvider(
      await new Resend(process.env.RESEND_API_KEY).emails.send(payload, options),
      job.attempts,
    );
  } catch {
    outcome = { outcome: "retry", retry_seconds: 60 };
  }
  const result = await rpc("settle", {
    mail: job.id,
    claim: job.claim,
    provider: outcome.provider_id,
    seconds: outcome.retry_seconds,
    outcome: outcome.outcome,
  });
  return result.saved === true && outcome.outcome === "accepted";
}
