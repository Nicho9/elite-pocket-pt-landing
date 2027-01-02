import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { Resend } from "resend";
import { readObject } from "@/lib/newsletterDelivery/service";
import { HttpError } from "./server";
import { type Counts, projectCounts, ratings } from "./intake";

export const contact = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).toLowerCase(),
  consent: z.literal(true),
}).strict();
const answer = z.string().trim().min(1).max(600);
const rating = z.number().int().min(1).max(10);
export const questionnaire = contact.extend({
  age: z.number().int().min(18).max(120),
  appearance: rating,
  performance: rating,
  trainingPriority: rating,
  nutritionPriority: rating,
  trainingKnowledge: rating,
  nutritionKnowledge: rating,
  commitment: rating,
  experience: answer,
  health: z.string().trim().max(600).optional(),
  motivation: answer,
  investment: z.literal(true),
  newsletterConsent: z.boolean().default(false),
});
function application(data: z.infer<typeof questionnaire>) {
  const { name, email, age, investment, consent, experience, health, motivation } = data;
  const groups: Record<typeof ratings[number][3], Record<string, number>> = {
    goals: {}, routine: {}, expectations: {},
  };
  for (const [key, , , group] of ratings) groups[group][key] = data[key];
  return { name, email, answers: {
    questionnaire: 2, age, investment, consent, ...groups,
    newsletterConsent: data.newsletterConsent,
    challenges: experience, health: health || null, reason: motivation,
  } };
}
export const unavailable = "VIP coaching is temporarily unavailable.";
export function origin() {
  // Applications, invitations, review and checkout share the same production host.
  if (process.env.VERCEL_ENV === "production") return "https://www.elitepocketpt.com";
  const url = new URL(process.env.NEXT_PUBLIC_SITE_URL!);
  if (url.protocol !== "https:" && url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw Error();
  }
  return url.origin;
}
export function sign(input: string) {
  const key = process.env.WEBSITE_INTAKE_HASH_SECRET;
  if (!key || key.length < 32) throw Error();
  return createHmac("sha256", key).update(input).digest("base64url");
}
// The isolated Free project's CLI masks the modern secret. Only this project's
// separate legacy service credential can be used in sandbox. PostgREST verifies
// the signature. These checks stop a misconfigured server sending another key.
function stagingCredential(key: string | undefined, ref: string | undefined) {
  if (!key || ref !== "xihextvkmyznsunuyquy" || process.env.COMMERCIAL_MODE !== "sandbox" ||
      process.env.VERCEL_ENV === "production" || !/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return false;
  try {
    const claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString());
    return claims.ref === ref && claims.iss === "supabase" && claims.role === "service_role" &&
      Number.isSafeInteger(claims.exp) && claims.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}
export async function rpc<T = Record<string, string>>(
  op: "availability" | "application" | "wait" | "list" | "review" | "decline" | "pause" | "open"
    | "approve" | "revoke" | "roster" | "challenge_setup" | "challenge_ready" | "challenge_prepare" | "challenge_status"
    | "challenge_bind" | "challenge_settle" | "challenge_claim" | "challenge_sent" | "challenge_purchases"
    | "vip_mail_approve" | "vip_mail_status" | "vip_mail_claim" | "vip_mail_finish" | "vip_mail_receipt"
    | "vip_reservation" | "vip_prepare" | "vip_link" | "vip_sent"
    | "member_hold" | "eligible" | "prepare" | "order" | "bind" | "settle" | "fulfil" | "remove",
  p: Record<string, unknown> = {},
): Promise<T> {
  const ref = process.env.WEBSITE_INTAKE_REF;
  const key = process.env.WEBSITE_INTAKE_SECRET;
  const legacy = stagingCredential(key, ref);
  if (!ref || !/^[a-z]{20}$/.test(ref) || ref === "bbxhhjyvzwkddazcioqr" ||
    !key || (!legacy && !/^sb_secret_[A-Za-z0-9_-]{20,}$/.test(key)) ||
    [process.env.SB_SERVICE_ROLE_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY].includes(key) ||
    [process.env.SB_URL, process.env.NEXT_PUBLIC_SUPABASE_URL].some(url => url?.includes(ref))) {
    throw Error("Commercial intake is not configured");
  }
  const challenge = op.startsWith("challenge_");
  const guestVip = op.startsWith("vip_");
  if ((guestVip || challenge) && ref !== "xihextvkmyznsunuyquy") throw Error("Unexpected commercial project");
  const fn = op.startsWith("vip_mail_") ? "website_vip_approval_mail" : guestVip ? "website_vip_guest" : challenge ? "website_transformation_intake" : "website_vip_intake";
  const response = await fetch("https://" + ref + ".supabase.co/rest/v1/rpc/" + fn, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
    headers: { apikey: key, "Content-Type": "application/json", ...(legacy ? { Authorization: "Bearer " + key } : {}) },
    body: JSON.stringify({ op, p: (guestVip || challenge) ? {...p, live:process.env.COMMERCIAL_MODE === "production"} : p, target: ref }),
  });
  if (!response.ok) throw Error("vip_unavailable");
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("vip_unavailable");
  if (data.error) {
    const vipCheckout = op === "vip_reservation" || op === "vip_prepare";
    if (vipCheckout && data.error === "ineligible") {
      throw new HttpError(409, "This invitation no longer has an active reservation. Use your latest link or contact Coach Mike.");
    }
    // The same rejection covers a wrong account and a withdrawn or superseded
    // reservation. Never reveal the applicant's address or look up other cases.
    if ((op === "eligible" || op === "prepare") && data.error === "ineligible") {
      throw new HttpError(409, "This account doesn’t match an active reservation for this invitation. Sign in with the email you used to apply for VIP Coaching. If you’re already using it, ask Coach Mike to check your reservation.");
    }
    if (vipCheckout && data.error === "closed") {
      throw new HttpError(409, "VIP checkout is paused. Contact Coach Mike before your reservation expires.");
    }
    if (vipCheckout && data.error === "deadline") {
      throw new HttpError(409, "Less than 31 minutes remain. It’s too late to open a new checkout. Ask Coach Mike for a new invitation.");
    }
    const reasons: Record<string, string> = {
      date: "Choose a start date within the available booking window.",
      closed: challenge ? "Registration is closed." : "Applications are closed.",
      review: "Refresh the queue and verify the roster and individual review before approving.",
      full: "All places are taken or reserved.",
      pending: "Reconcile the open Stripe Checkout before releasing this place.",
      duplicate: challenge ? "We couldn’t start another checkout. Return to the original tab or contact Coach Mike before paying again." :
        "An order already exists. Check your payment status with Coach Mike.",
      overlap: "Your existing membership or checkout needs individual review by Coach Mike.",
      ineligible: challenge ? "Open the original checkout tab or contact Coach Mike." :
        "We couldn’t find this order. Reopen the original payment confirmation or contact Coach Mike.",
      deadline: "Too little time remains to open a secure Stripe session.",
      retry: "Payment details changed. Refresh and try again.",
      limited: "Please try again later.",
    };
    throw new HttpError(
      data.error === "limited" ? 429 : 409,
      reasons[data.error] || "This action is no longer available.",
    );
  }
  return data;
}
export function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
export async function handle(task: () => Promise<unknown>, fallback = unavailable) {
  try {
    return reply(await task());
  } catch (err) {
    if (err instanceof HttpError) return reply({ error: err.message }, err.status);
    if (err instanceof z.ZodError) return reply({ error: "Check the details and required choices." }, 400);
    return reply({ state: "unavailable", error: fallback }, 503);
  }
}
export async function body(r: Request, expectedOrigin = origin()) {
  if (
    r.headers.get("origin") !== expectedOrigin ||
    r.headers.get("content-type")?.split(";")[0] !== "application/json"
  ) throw new HttpError(403, "Please use the website form.");
  try {
    return await readObject(r, 20000);
  } catch {
    throw new HttpError(400, "Invalid submission.");
  }
}
export async function availability() {
  const result = projectCounts(await rpc<Counts>("availability"));
  if (!result) throw Error();
  return result;
}
export async function submit(r: Request, wait = false) {
  const site = origin();
  const raw = await body(r, site);
  const { name, email, answers } = wait
    ? { ...contact.parse(raw), answers: { consent: true } }
    : application(questionnaire.parse(raw));
  const bucket = sign(
    "intake:" + (r.headers.get("x-vercel-forwarded-for") || r.headers.get("x-real-ip") || "local"),
  );
  const result = await rpc<{received: boolean; created?: boolean; id?: string}>(wait ? "wait" : "application", {
    name, email, bucket, answers, version: "vip-1",
  });
  if (result.received !== true) throw Error("intake unavailable");
  if (!wait && result.created === true && result.id && process.env.COMMERCIAL_MODE === "production") {
    try {
      const { recordMeasurement } = await import("@/lib/marketing/metaConversions");
      await recordMeasurement(r, "vip", result.id);
    } catch { console.error("measurement_vip_unavailable"); }
    if (process.env.WEBSITE_BEHAVIOUR_ENABLED === "true") {
      try {
        const { observeReceipt } = await import("@/lib/marketing/behaviourServer");
        observeReceipt(r, "vip", result.id);
      } catch { /* Optional observation only. */ }
    }
  }
  if (!wait && result.created === true && raw.newsletterConsent === true &&
      process.env.COMMERCIAL_MODE === "production") {
    try {
      const response = await fetch(site + "/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          referralSource: "landing_newsletter_signup",
          newsletterConsent: true,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await response.json();
      if (!(response.ok && data.success === true) &&
          data.code !== "duplicate_email") {
        console.error("vip_newsletter_registration_failed");
      }
    } catch {
      console.error("vip_newsletter_registration_failed");
    }
  }

  if (!wait && result.created === true && process.env.RESEND_API_KEY) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const { error } = await resend.emails.send({
        from: "Elite Pocket PT <hello@elitepocketpt.com>",
        to: "mike@elitepocketpt.com",
        subject: "New VIP Coaching application",
        text: [
          "A VIP Coaching application has been received.",
          "",
          "Name: " + name,
          "Email: " + email,
          "",
          "Review the application:",
          "https://www.elitepocketpt.com/admin/vip-clients/applications",
        ].join("\n"),
      });
      if (error) console.error("vip_notification_failed");
    } catch {
      console.error("vip_notification_failed");
    }
  }

  return { received: true };
}
