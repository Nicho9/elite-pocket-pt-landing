import "server-only";
import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import { MARKETING_SESSION_MAX_AGE } from "./consent";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getSecret(): string {
  const secret = process.env.MARKETING_SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Marketing session signing is not configured.");
  }

  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret())
    .update(`eppt-marketing-v1:${payload}`)
    .digest("hex");
}

export function createMarketingSessionToken(
  sessionId: string
): string {
  if (!UUID_PATTERN.test(sessionId)) {
    throw new Error("Invalid marketing session.");
  }

  const expires =
    Math.floor(Date.now() / 1000) + MARKETING_SESSION_MAX_AGE;

  const payload = `${sessionId}.${expires}`;

  return `${payload}.${sign(payload)}`;
}

export function verifyMarketingSessionToken(
  token: string | undefined
): string | null {
  if (!token || token.length > 150) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [sessionId, expires, signature] = parts;

  if (
    !UUID_PATTERN.test(sessionId) ||
    !/^\d{10}$/.test(expires) ||
    !/^[0-9a-f]{64}$/.test(signature) ||
    Number(expires) <= Math.floor(Date.now() / 1000)
  ) {
    return null;
  }

  const expected = Buffer.from(
    sign(`${sessionId}.${expires}`),
    "hex"
  );

  const supplied = Buffer.from(signature, "hex");

  return timingSafeEqual(expected, supplied)
    ? sessionId
    : null;
}
