import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const POST_WORKOUT_WEBINAR_SLUG = "post-workout-nutrition";
export const POST_WORKOUT_WEBINAR_COOKIE = "elite_post_workout_webinar_access";
export const POST_WORKOUT_WEBINAR_MAX_AGE = 60 * 60 * 24 * 30;

type RegistrationSession = {
  v: 1;
  slug: typeof POST_WORKOUT_WEBINAR_SLUG;
  consent: "website-newsletter-v1";
  iat: number;
  exp: number;
  nonce: string;
};

function signingKey() {
  // Deliberately independent of the introductory webinar and app signup secrets.
  const secret = process.env.POST_WORKOUT_WEBINAR_SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) return null;
  return createHmac("sha256", secret).update("elite-pocket-pt/post-workout-webinar/v1").digest();
}

export function createPostWorkoutWebinarSession(): string | null {
  const key = signingKey();
  if (!key) return null;
  const now = Math.floor(Date.now() / 1000);
  const payload: RegistrationSession = {
    v: 1, slug: POST_WORKOUT_WEBINAR_SLUG, consent: "website-newsletter-v1",
    iat: now, exp: now + POST_WORKOUT_WEBINAR_MAX_AGE,
    nonce: randomBytes(16).toString("hex"),
  };
  // No contact details or app privileges are stored in this bearer cookie.
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${createHmac("sha256", key).update(encoded).digest("base64url")}`;
}

export function hasPostWorkoutWebinarSession(request: Request): boolean {
  const key = signingKey();
  if (!key) return false;
  const matches = (request.headers.get("cookie") || "").split(";").map((part) => part.trim())
    .filter((part) => part.startsWith(`${POST_WORKOUT_WEBINAR_COOKIE}=`));
  if (matches.length !== 1) return false;
  const token = matches[0].slice(POST_WORKOUT_WEBINAR_COOKIE.length + 1);
  if (token.length > 1024) return false;
  const [encoded, signature, extra] = token.split(".");
  if (extra !== undefined || !encoded || !/^[A-Za-z0-9_-]+$/.test(encoded) ||
      !signature || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
  const expected = createHmac("sha256", key).update(encoded).digest("base64url");
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<RegistrationSession> | null;
    const now = Math.floor(Date.now() / 1000);
    return !!payload && payload.v === 1 && payload.slug === POST_WORKOUT_WEBINAR_SLUG &&
      payload.consent === "website-newsletter-v1" && typeof payload.nonce === "string" &&
      /^[a-f0-9]{32}$/.test(payload.nonce) &&
      typeof payload.iat === "number" && Number.isInteger(payload.iat) && payload.iat <= now &&
      typeof payload.exp === "number" && Number.isInteger(payload.exp) && payload.exp > now &&
      payload.exp > payload.iat && payload.exp - payload.iat === POST_WORKOUT_WEBINAR_MAX_AGE;
  } catch {
    return false;
  }
}

export function postWorkoutRegistrationResponse(token: string) {
  return Response.json({ success: true }, {
    headers: {
      "Cache-Control": "private, no-store",
      "Set-Cookie": `${POST_WORKOUT_WEBINAR_COOKIE}=${token}; Path=/; Max-Age=${POST_WORKOUT_WEBINAR_MAX_AGE}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    },
  });
}
