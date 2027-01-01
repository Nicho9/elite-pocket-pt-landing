import "server-only";
import { randomUUID } from "node:crypto";
import { createMarketingClient } from "./server";
import { registrationMarketingSession } from "./recordRegistration";
import { isTrustedMarketingOrigin } from "./requestSecurity";

export const measurementEnabled = () =>
  process.env.VERCEL_ENV === "production" &&
  process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED === "true" &&
  !!process.env.META_CAPI_ACCESS_TOKEN;

export async function delivery<T>(op: string, p: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await createMarketingClient()
    .rpc("website_meta_delivery_v1", { op, p })
    .abortSignal(AbortSignal.timeout(["vip","checkout","grant"].includes(op) ? 1500 : 6000));
  if (error) throw Error("measurement_store_unavailable");
  return data as T;
}

// Keep arbitrary UA text, device names, extensions and in-app URL fragments out.
export function browserFamily(header: string) {
  const version = header.match(/\b(Edg|Firefox|FxiOS|CriOS|Chrome)\/(\d{1,3})\b/);
  if (version) return version[1] + "/" + version[2];
  const inApp = header.match(/\b(FBAV|Instagram)[/ ](\d{1,3})\b/);
  if (inApp) return inApp[1] + "/" + inApp[2];
  const safari = header.match(/\bVersion\/(\d{1,3})\b.*\bSafari\//);
  return safari ? "Safari/" + safari[1] : null;
}

export async function grantMeasurement(request: Request, session: string) {
  const agent = browserFamily(request.headers.get("user-agent") || "");
  if (!agent || !measurementEnabled() || request.headers.get("sec-gpc") === "1") return;
  await delivery("grant", { session, agent });
}

// The source transaction has already succeeded. This sidecar cannot fail a customer action.
// A lost database response can be retried with the exact same unique business key.
export async function recordMeasurement(
  request: Request, op: "vip" | "checkout", ref: string,
  subscription?: { member: string; price: string }
) {
  if (!measurementEnabled() || !isTrustedMarketingOrigin(request) || request.headers.get("sec-gpc") === "1") return;
  const session = registrationMarketingSession(request);
  if (!session) return;
  const args = { session, ref, ...subscription };
  try { await delivery(op, args); }
  catch { await delivery(op, args); }
}

export type Claim = {
  id: string; name: string; time: number; cents: number | null; agent: string; fbc: string;
};
const events = new Set(["Lead","CompleteRegistration","SubmitApplication","Subscribe","Purchase"]);

// Deliberate reconstruction, never forward a request, page URL, form, account or Stripe object.
export function conversionBody(c: Claim) {
  if (!events.has(c.name) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(c.id) ||
      !Number.isSafeInteger(c.time) || c.time <= 0 || c.time > Date.now()/1000 ||
      !/^fb\.1\.\d{13}\.(Iw|PA|AZ|Y2|Zx)[a-zA-Z0-9_-]{38,198}$/.test(c.fbc) ||
      !/^(Edg|Firefox|FxiOS|CriOS|Chrome|Safari|FBAV|Instagram)\/[0-9]{1,3}$/.test(c.agent) ||
      (c.name === "Purchase" ? !Number.isSafeInteger(c.cents) || !c.cents || c.cents <= 0 : c.cents !== null)) {
    throw Error("invalid_measurement");
  }
  return { data: [{
    event_name: c.name, event_time: c.time, event_id: c.id,
    action_source: "website", event_source_url: "https://www.elitepocketpt.com/",
    user_data: { fbc: c.fbc, client_user_agent: c.agent },
    ...(c.name === "Purchase" && c.cents ? { custom_data: { value: c.cents / 100, currency: "USD" } } : {}),
  }] };
}

export async function dispatch(c: Claim): Promise<"accepted" | "retry" | "review"> {
  return send(c);
}

// One-shot check while live collection is disabled. No incoming request fields,
// database conversion data, real click identifiers or customer records.
export async function testDelivery(code: string) {
  if (!/^TEST[0-9]{3,12}$/.test(code)) throw Error("invalid_test");
  return Promise.all([...events].map(async name => {
    const c = { id: randomUUID(), name, time: Math.floor(Date.now()/1000),
      cents: name === "Purchase" ? 9950 : null, agent: "Chrome/130",
      fbc: "fb.1." + Date.now() + ".Iw" + "X".repeat(45) };
    return { name, id: c.id, result: await send(c, code) };
  }));
}

async function send(c: Claim, code?: string): Promise<"accepted" | "retry" | "review"> {
  const key = process.env.META_CAPI_ACCESS_TOKEN;
  if (!key || !measurementEnabled()) return "retry";
  try {
    const payload = conversionBody(c);
    const body = code ? {
      test_event_code: code,
      data: [{ ...payload.data[0], user_data: {
        client_ip_address: "192.0.2.1", client_user_agent: "EPPT-Synthetic/1.0"
      } }],
    } : payload;
    const response = await fetch("https://graph.facebook.com/v27.0/1306023974661301/events", {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(6000), body: JSON.stringify(body),
    });
    const ack = await response.json();
    if (response.ok && ack?.events_received === 1) return "accepted";
    // Retry only an explicit rejection. Do not replay timeouts, empty or ambiguous acknowledgements.
    if (!response.ok && ack?.error && !ack.events_received &&
        (response.status === 429 || ack.error.is_transient === true)) return "retry";
  } catch { /* No response bodies, URLs, provider errors or secrets in logs. */ }
  return "review";
}
