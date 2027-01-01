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
  const [id, end, proof, extra] = value.split(".");
  if (
    extra !== undefined || !z.uuid().safeParse(id).success || !/^\d{13}$/.test(end) ||
    Number(end) < Date.now() ||
    !/^[\w-]{43}$/.test(proof || "") ||
    !timingSafeEqual(Buffer.from(proof), Buffer.from(sign(purpose + "/" + id + "." + end)))
  ) {
    throw new Problem("This link or session has expired. Request a new email to resume.", 401);
  }
  return id;
}
export function token(purpose: "link" | "diary" | "device", id: string, end: number) {
  const body = id + "." + end;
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
  if (data.error === "expired") throw new Problem("Request a new access email to resume your diary.", 401);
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

export function owner(r: NextRequest) {
  const values = r.cookies.getAll(sessionCookie);
  if (values.length !== 1) throw new Problem("Use your email to open your diary.", 401);
  return verify(values[0].value, "diary");
}

// A device credential can only be exchanged through the resume form.
// It never authenticates reads, voice sessions or changes by itself.
export function returningDevice(r: NextRequest) {
  try {
    return owner(r);
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
  }
  const devices = r.cookies.getAll(deviceCookie);
  if (devices.length !== 1) return null;
  try {
    return verify(devices[0].value, "device");
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return null;
  }
}

export async function deviceExpiry(id: string, email: string | null) {
  origin();
  const { data, error } = await serviceClient().rpc("website_analysis_device_v1", {
    p_id: id, p_email: email,
  }).abortSignal(AbortSignal.timeout(6000));
  if (error) throw Error();
  return Number.isSafeInteger(data) && data > Date.now() ? Number(data) : 0;
}
