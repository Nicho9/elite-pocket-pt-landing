import "server-only";
import { createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";
import type { NextRequest } from "next/server";
import { sign } from "./server";

export const challengeCookie = "eppt_analysis48_challenge";

export function challenge() {
  const nonce = Date.now() + "." + randomBytes(32).toString("base64url");
  return { nonce, digest: sign("challenge/" + nonce) };
}

function publicKey(value: unknown) {
  if (typeof value !== "string" || !/^[\w-]{122}$/.test(value)) return null;
  try {
    const key = createPublicKey({ format: "der", type: "spki", key: Buffer.from(value, "base64url") });
    return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1" ? key : null;
  } catch {
    return null;
  }
}

// Issued only on single-use link redemption. This certificate is public:
// neither it nor a copy of the public key authenticates any request.
export function bindKey(id: string, browser: string, deadline: number, key: unknown) {
  if (!publicKey(key)) return undefined;
  const cert = [id, browser, deadline, key].join(".");
  return cert + "." + sign("binding/" + cert);
}

export function deviceProof(r: NextRequest, input: unknown, action: "access" | "forget", email = "") {
  if (!input || typeof input !== "object") return null;
  const { certificate, signature } = input as Record<string, unknown>;
  if (typeof certificate !== "string" || certificate.length > 300 ||
      typeof signature !== "string" || !/^[\w-]{86}$/.test(signature)) return null;
  const [id, browser, until, encoded, mac, extra] = certificate.split(".");
  if (extra !== undefined || !/^[\w-]{43}$/.test(mac ?? "") ||
      !/^\d{13}$/.test(until) || Number(until) <= Date.now()) return null;
  const signed = sign("binding/" + [id, browser, until, encoded].join("."));
  if (!timingSafeEqual(Buffer.from(signed), Buffer.from(mac))) return null;

  const nonce = r.cookies.get(challengeCookie)?.value;
  if (!nonce || !/^\d{13}\.[\w-]{43}$/.test(nonce)) return null;
  const age = Date.now() - Number(nonce.split(".")[0]);
  if (age < -5000 || age > 120000) return null;
  const key = publicKey(encoded);
  const payload = JSON.stringify(["eppt48/v1", action, email, certificate, sign("challenge/" + nonce)]);
  if (!key || !verify("sha256", Buffer.from(payload), { key, dsaEncoding: "ieee-p1363" },
    Buffer.from(signature, "base64url"))) return null;
  return { id, browser, deadline: Number(until), session: sign("spent-proof/" + nonce) };
}
