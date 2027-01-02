import { NextRequest } from "next/server";
import { z } from "zod";
import { readObject } from "@/lib/newsletterDelivery/service";
import { appendWebsite, behaviourSession } from "@/lib/marketing/behaviourServer";
import { controls, journeys, lessonKinds, pages, sectionNames, videoKinds, webinar, type Page } from "@/lib/marketing/behaviour";
import { channels, publicPages, validMetric } from "@/lib/marketing/dailyCounts";
import { dailyRegion } from "@/lib/marketing/dailyServer";
import { isTrustedMarketingOrigin } from "@/lib/marketing/requestSecurity";
import { allowMarketingRequest } from "@/lib/marketing/rateLimit";
import { createMarketingClient } from "@/lib/marketing/server";

const section = z.enum(sectionNames);
const position = z.number().int().min(0).max(19);
const slot = z.number().int().positive().max(500);
const ago = z.number().int().min(0).max(60000);
const score = z.strictObject({ correct: z.number().int().min(0), total: z.number().int().min(1).max(100) })
  .refine(value => value.correct <= value.total);
const signal = z.discriminatedUnion("kind", [
  z.strictObject({ ago, kind: z.enum(["view","section","exit","pricingEntry"]), section }),
  z.strictObject({ ago, kind: z.literal("depth"), section, depth: z.number().int().min(0).max(100).multipleOf(5) }),
  z.strictObject({ ago, kind: z.literal("start"), section, journey: z.enum(journeys) }),
  z.strictObject({ ago, kind: z.literal("click"), section, control: z.enum(controls), slot,
    x: position.optional(), y: position.optional(), journey: z.enum(journeys).optional() }),
  z.strictObject({ ago, kind: z.enum(videoKinds), section, control: z.enum(controls), slot }),
  z.strictObject({ ago, kind: z.enum(lessonKinds), section: z.enum(["lesson-1","lesson-2","lesson-3",
    "lesson-4","lesson-5","lesson-6","lesson-7"]), score: score.optional() }),
]);
const schema = z.strictObject({
  page: z.enum(Object.keys(pages) as Page[]), device: z.enum(["mobile","desktop"]),
  visit: z.uuid(), seq: z.number().int().min(0).max(1199), touch: z.uuid().nullable(),
  test: z.boolean(), events: z.array(signal).min(1).max(32),
}).refine(batch => batch.events.every((e, i) => {
  if ("score" in e && e.score && e.kind !== "submitted") return false;
  if ((e.kind === "view") !== (batch.seq + i === 0)) return false;
  if (e.kind === "click" && ((e.x == null) !== (e.y == null) ||
      (e.x != null && (batch.page.endsWith("/diary") || e.section === "quiz")))) return false;
  if (e.kind === "pricingEntry" && batch.page !== "/") return false;
  return !(lessonKinds as readonly string[]).includes(e.kind) || batch.page === webinar;
}));

const reply = (status: number) => new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
const numberOrUnknown = z.string().regex(/^(?:[0-9]{1,22}|unknown)$/);
const counters = z.record(z.string().max(100).refine(validMetric), z.number().int().min(1).max(32))
  .refine(items => Object.keys(items).length <= 96);
const daily = z.strictObject({
  page: z.enum(publicPages), device: z.enum(["mobile","desktop"]), source: z.enum(channels),
  campaign: numberOrUnknown, ad: numberOrUnknown, counts: counters, prices: counters,
}).refine(b => Object.keys(b.counts).length > 0 && (b.page === "/" ||
  (!b.counts.pricingEntry && !Object.keys(b.prices).length)));

async function increment(request: NextRequest) {
  const region = dailyRegion(request);
  if (!region || !isTrustedMarketingOrigin(request)) return reply(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply(415);
  const body = daily.safeParse(await readObject(request, 12288).catch(() => null));
  if (!body.success) return reply(400);
  const payload = body.data;
  if (region !== "AE" && [payload.source,payload.campaign,payload.ad].some(v => v !== "unknown")) return reply(403);
  // Shared burst limit. No IP, browser key or other per-person rate-limit subject.
  const bucket = ["daily",region,payload.page,payload.device,Math.floor(Date.now()/5000)].join("/");
  if (!await allowMarketingRequest("touchpoint", bucket)) return reply(429);
  const {data,error} = await createMarketingClient().rpc("marketing_website_count_v1", {payload, region})
    .abortSignal(AbortSignal.timeout(3000));
  return reply(error ? 503 : data === true ? 204 : 403);
}

export async function POST(request: NextRequest) {
  try {
    if (request.headers.get("x-eppt-counts") === "1") return await increment(request);
    // Reject a missing grant before parsing. Narrow it again to the actual page below.
    if (!behaviourSession(request, true)) return reply(403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply(415);
    const body = schema.safeParse(await readObject(request, 8192).catch(() => null));
    if (!body.success) return reply(400);
    const session = behaviourSession(request, body.data.page === webinar);
    if (!session) return reply(403);
    if (!await allowMarketingRequest("touchpoint", "website:" + session)) return reply(429);
    let actor: string | null = null;
    if (request.headers.has("authorization")) {
      const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
      if (!token) return reply(403);
      const auth = await createMarketingClient().auth.getUser(token);
      if (auth.error || !auth.data.user) return reply(403);
      actor = auth.data.user.id;
    }
    const country = request.headers.get("x-vercel-ip-country") || "";
    const region = process.env.VERCEL === "1" && /^[A-Z]{2}$/.test(country) ? country : "ZZ";
    if (body.data.page === webinar && body.data.events.some(e =>
      e.section.startsWith("lesson-") && (
        (lessonKinds as readonly string[]).includes(e.kind) ||
        (videoKinds as readonly string[]).includes(e.kind)))) {
      const { saveWebinarActivity } = await import("@/lib/webinarActivity");
      return reply(await saveWebinarActivity(request, session, body.data, actor, region) ? 204 : 403);
    }
    const recorded = await appendWebsite(session, body.data, actor, region);
    return reply(recorded ? 204 : 403);
  } catch { return reply(503); }
}
