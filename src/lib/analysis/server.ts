import "server-only";
import type { NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { json, serviceClient } from "@/lib/newsletterDelivery/service";
import { z } from "zod";

export class Problem extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
export function failure(e: unknown) {
  if (e instanceof Problem) return json({ error: e.message }, e.status);
  if (e instanceof z.ZodError) {
    return json(
      { error: "Check " + (e.issues[0].path.join(" ") || "your details") + " and try again." },
      400,
    );
  }
  return json({ error: "The diary is temporarily unavailable. Please try again." }, 503);
}
export function origin() {
  // Use the same fixed origin for form validation and signed email destinations.
  const site = new URL(process.env.VERCEL_ENV === "production"
    ? "https://www.elitepocketpt.com"
    : process.env.NEXT_PUBLIC_SITE_URL || "");
  const db = new URL(process.env.SB_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "");
  const loopback = site.hostname === "127.0.0.1" && db.hostname === "127.0.0.1" && !process.env.VERCEL;
  if (
    process.env.ANALYSIS48_ENABLED?.trim() !== "true" ||
    (!loopback && (site.protocol !== "https:" || db.origin !== "https://bbxhhjyvzwkddazcioqr.supabase.co"))
  ) {
    console.warn(process.env.ANALYSIS48_ENABLED?.trim() === "true"
      ? "analysis48_origin_rejected" : "analysis48_disabled");
    throw Error();
  }
  return site.origin;
}
export function sign(value: string) {
  const key = process.env.ANALYSIS48_SECRET;
  if (!key || key.length < 43) throw Error();
  return createHmac("sha256", key).update("eppt48/v1/" + value).digest("base64url");
}
export function verify(value: string, purpose: "link" | "diary" | "device") {
  const parts = value.split(".");
  const [id, end] = parts;
  const proof = parts.pop();
  // Old links, sessions and device grants had no signed browser identifier.
  const tagged = purpose !== "link" && parts.length === 3 &&
    /^(legacy|[a-f0-9-]{36})(~[a-f0-9-]{36})?$/.test(parts[2]);
  if (
    (parts.length !== 2 && !tagged) || !z.uuid().safeParse(id).success || !/^\d{13}$/.test(end) ||
    Number(end) < Date.now() ||
    !proof || !/^[\w-]{43}$/.test(proof) ||
    !timingSafeEqual(Buffer.from(proof), Buffer.from(sign(purpose + "/" + parts.join("."))))
  ) {
    if (purpose === "link") {
      throw new Problem("This link is invalid or expired. Open your newest unused diary email. Links last 30 minutes.", 401);
    }
    throw new Problem("This session has expired. Select Resume My Diary.", 401);
  }
  return id;
}
export function token(purpose: "link" | "diary" | "device", id: string, end: number, tag?: string) {
  const body = id + "." + end + (tag ? "." + tag : "");
  return body + "." + sign(purpose + "/" + body);
}
export async function rpc<T = Record<string, unknown>>(
  op: string,
  p: Record<string, unknown> = {},
): Promise<T> {
  origin();
  const { data, error } = await serviceClient().rpc("website_analysis_v1", { op, p }).abortSignal(
    AbortSignal.timeout(8000),
  );
  if (error || !data) throw Error();
  if (data.error === "expired") {
    if (op === "redeem") {
      throw new Problem("This single-use link is no longer available. Open the newest unused message in your inbox, or resume below on a remembered browser.", 401);
    }
    throw new Problem("This diary session is no longer available. Select Resume My Diary.", 401);
  }
  if (data.error === "limit") {
    throw new Problem("Analysis limit reached. You can still enter items manually.", 429);
  }
  if (data.error) {
    throw new Problem("Your diary changed. Refresh to see the latest version before continuing.", 409);
  }
  return data;
}

export const sessionCookie = "eppt_analysis48";
export const deviceCookie = "eppt_analysis48_device";

// Only sessions can read or write. The device grant can only be exchanged
// with the original email or explicitly forgotten.
export function credential(r: NextRequest, purpose: "diary" | "device") {
  const cookies = r.cookies.getAll(purpose === "diary" ? sessionCookie : deviceCookie);
  if (cookies.length !== 1) return null;
  const raw = cookies[0].value;
  try {
    const id = verify(raw, purpose);
    const parts = raw.split(".");
    const browser = parts.length === 4 ? parts[2].split("~")[0] : "legacy";
    return { id, browser, session: purpose === "diary" ? sign("session-key/" + raw) : null };
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return null;
  }
}

export async function authorization(
  grant: NonNullable<ReturnType<typeof credential>>,
  action: "check" | "exit" | "forget" = "check",
  email: string | null = null,
) {
  origin();
  const { data, error } = await serviceClient().rpc("website_analysis_authorization_v1", {
    p_id: grant.id,
    p_email: email,
    p_device: sign("device-key/" + grant.id + "/" + grant.browser),
    p_session: grant.session,
    p_action: action,
  }).abortSignal(AbortSignal.timeout(6000));
  if (error) throw Error();
  return Number.isSafeInteger(data) && data > Date.now() ? Number(data) : 0;
}

export async function owner(r: NextRequest) {
  const grant = credential(r, "diary");
  const deadline = grant && await authorization(grant);
  if (!grant || !deadline) throw new Problem("Use your email to open your diary.", 401);
  return { ...grant, deadline };
}
