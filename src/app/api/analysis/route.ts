import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { json, readObject } from "@/lib/newsletterDelivery/service";
import { getMarketingRequestIdentity } from "@/lib/marketing/requestIdentity";
import { verifyMarketingSessionToken } from "@/lib/marketing/session";
import {
  MARKETING_CONSENT_COOKIE,
  MARKETING_SESSION_COOKIE,
  parseMarketingConsent,
} from "@/lib/marketing/consent";
import {
  type Diary,
  entrySchema,
  localDate,
  profileSchema,
  reviewReady,
  summary,
} from "@/lib/analysis/diary";
import { personalise } from "@/lib/analysis/coaching";
import { buildReport } from "@/lib/analysis/report";
import { aiCap, analyze } from "@/lib/analysis/analyze";
import { transcribe } from "@/lib/analysis/transcribe";
import { deliver } from "@/lib/analysis/mail";
import {
  authorization, credential, deviceCookie, failure, origin, owner, Problem,
  rpc, sessionCookie, sign, token, verify,
} from "@/lib/analysis/server";

import { bindKey, challenge, challengeCookie, deviceProof } from "@/lib/analysis/deviceProof";

export const maxDuration = 60;
function cookieOptions() {
  return {
    path: "/api/analysis",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: origin().startsWith("https:"),
  };
}
function remember(response: NextResponse, id: string, browser: string, deadline: number) {
  response.cookies.set(deviceCookie, token("device", id, deadline, browser), {
    ...cookieOptions(), expires: new Date(deadline),
  });
}
function setSession(id: string, browser: string, deadline: number, resumed = false, certificate?: string) {
  const response = NextResponse.json(resumed ? { ok: true, resumed: true } : { ok: true, certificate },
    { headers: { "Cache-Control": "private, no-store" } });
  const end = Math.min(Date.now() + 7 * 86400000, deadline);
  // Rotate the session even when the diary expires in under seven days.
  response.cookies.set(sessionCookie, token("diary", id, end, browser + "~" + crypto.randomUUID()), {
    ...cookieOptions(), expires: new Date(end),
  });
  remember(response, id, browser, deadline);
  response.cookies.set(challengeCookie, "", { ...cookieOptions(), maxAge: 0 });
  return response;
}
async function leave(r: NextRequest, forget: boolean, scope: unknown, proof: unknown) {
  const active = credential(r, "diary");
  const device = credential(r, "device");
  const bound = forget && proof ? deviceProof(r, proof, "forget") : null;
  if (forget && proof && !bound && !active && !device) {
    throw new Problem("Couldn’t verify this browser. Please try again.", 409);
  }
  const grant = active ?? (forget ? device ?? bound : null);
  if (grant && scope && scope !== sign("scope/" + grant.id)) {
    throw new Problem("Your signed-in diary changed. Please reopen it.", 409);
  }
  if (bound && grant && (grant.id !== bound.id || grant.browser !== bound.browser)) {
    throw new Problem("Your signed-in diary changed. Please reopen it.", 409);
  }
  const deadline = grant ? await authorization(grant, forget ? "forget" : "exit") : 0;
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  response.cookies.set(sessionCookie, "", { ...cookieOptions(), maxAge: 0 });
  if (forget) {
    response.cookies.set(challengeCookie, "", { ...cookieOptions(), maxAge: 0 });
    response.cookies.set(deviceCookie, "", { ...cookieOptions(), maxAge: 0 });
  } else if (active && deadline && !device) {
    // A customer with a valid session from before device grants were introduced.
    remember(response, active.id, active.browser, deadline);
  }
  return response;
}
function state(id: string, d: Diary) {
  return json({
    ...d,
    scope: sign("scope/" + id),
    mail: undefined,
    report_mail: undefined,
    report_ai: undefined,
    ai: !!aiCap(),
  });
}
// A still-valid session from the session-only release can land here before
// opening /diary again. Upgrade it on that first same-origin visit too.
function withDevice(r: NextRequest, response: Response, session: Awaited<ReturnType<typeof owner>>) {
  if (r.headers.get("sec-fetch-site") !== "same-origin" || r.cookies.has(deviceCookie)) return response;
  const upgraded = new NextResponse(response.body, { headers: response.headers });
  remember(upgraded, session.id, session.browser, session.deadline);
  return upgraded;
}
export async function GET(r: NextRequest) {
  try {
    if (r.nextUrl.searchParams.has("session")) {
      const session = credential(r, "diary");
      if (session) {
        const deadline = await authorization(session);
        if (deadline) return withDevice(r, json({ active: true }), { ...session, deadline });
      }
      const device = credential(r, "device");
      return json(device && await authorization(device)
        ? { active: false, remembered: true } : { active: false });
    }
    const session = await owner(r);
    return withDevice(r, state(session.id, await rpc<Diary>("read", { id: session.id })), session);
  } catch (e) {
    return failure(e);
  }
}
async function dispatch(mail: string) {
  // The database claim survives interruptions. The worker retries the same ID.
  try {
    await deliver(mail);
  } catch {
    console.warn("analysis48_delivery_pending");
  }
}
export async function POST(r: NextRequest) {
  try {
    const site = origin();
    if (
      r.headers.get("origin") !== site || r.headers.get("sec-fetch-site") === "cross-site" ||
      !r.headers.get("content-type")?.startsWith("application/json")
    ) throw new Problem("Please use the EPPT website.", 403);
    const op = r.nextUrl.searchParams.get("action");
    // Old pages used "logout" for both Sign out and Forget. Do not guess
    // which was clicked, revoke a grant, or falsely report it forgotten.
    if (op === "logout") {
      throw new Problem("This page has changed. Reload it and choose Exit Diary or Forget This Device.", 409);
    }
    if (op === "challenge") {
      const { nonce, digest } = challenge();
      const response = NextResponse.json({ challenge: digest }, { headers: { "Cache-Control": "private, no-store" } });
      response.cookies.set(challengeCookie, nonce, { ...cookieOptions(), sameSite: "strict", maxAge: 120 });
      return response;
    }
    const leaving = op === "exit" || op === "forget";
    const id = op === "access" || op === "redeem" || leaving ? "" : (await owner(r)).id;
    const body = await readObject(r, op === "analyze" || op === "transcribe" ? 3000000 : 32000).catch(() => {
      throw new Problem("Invalid request or file too large.");
    });
    if (leaving) return await leave(r, op === "forget", body.scope, body.proof);
    // A different diary may have been opened in a second tab on the same device.
    if (id && body.scope !== sign("scope/" + id)) {
      throw new Problem("Your signed-in diary changed. Please reopen it.", 409);
    }
    if (op === "access") {
      const email = z.email().max(254).parse(String(body.email ?? "").trim().toLowerCase());
      if (body.consent !== true) throw new Problem("Please confirm you requested this email.");
      if (body.resume === true) {
        const session = credential(r, "diary");
        const device = credential(r, "device");
        // A signed but already exited session must not mask a valid device.
        for (const grant of [device, session]) {
          if (!grant) continue;
          const expiry = await authorization(grant, "check", email);
          if (expiry) {
            console.info(grant === device ? "analysis48_resume_device" : "analysis48_resume_session");
            return setSession(grant.id, grant.browser, expiry, true);
          }
        }
        const bound = deviceProof(r, body.proof, "access", email);
        if (bound) {
          // Consume this one-use proof as a short-lived session in the existing
          // revocation ledger. This checks email, device and retention together.
          const expiry = await authorization(bound, "exit", email);
          if (expiry) {
            console.info("analysis48_resume_bound_key");
            return setSession(bound.id, bound.browser, Math.min(expiry, bound.deadline), true);
          }
        } else if (body.proof) {
          throw new Problem("Couldn’t verify this browser. Please retry or request a private link.", 409);
        }
        // Fixed outcome labels only. Never log an email, cookie, link or diary ID.
        console.info(device || session ? "analysis48_resume_unmatched" : "analysis48_resume_unverified");
      }
      if (process.env.ANALYSIS48_MAIL_ENABLED?.trim() !== "true" || !process.env.RESEND_API_KEY) throw Error();
      const ip = getMarketingRequestIdentity(r) ?? (site.startsWith("http://127.0.0.1:") ? "local" : null);
      if (!ip) throw Error();
      const result = await rpc<{ mail?: string }>("access", { email, bucket: sign("ip/" + ip) });
      if (result.mail) await dispatch(result.mail);
      return json({ ok: true });
    }
    if (op === "redeem") {
      const link = verify(z.string().max(160).parse(body.token), "link");
      const result = await rpc<{ id: string }>("redeem", { link });
      const browser = crypto.randomUUID();
      const deadline = await authorization({ id: result.id, browser, session: null });
      if (!deadline) throw new Problem("Request a fresh link to open your diary.", 401);
      const certificate = bindKey(result.id, browser, deadline, body.publicKey);
      return setSession(result.id, browser, deadline, false, certificate);
    }
    if (op === "transcribe") return json(await transcribe(id, body.audio));
    if (op === "analyze") return json(await analyze(id, body));
    const revision = z.number().int().nonnegative().parse(body.revision);
    if (op === "register") {
      const fields = profileSchema.parse(body.profile);
      const profile = { ...fields, start: localDate(fields.zone) };
      const allowed = process.env.MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED === "true" &&
        parseMarketingConsent(r.cookies.get(MARKETING_CONSENT_COOKIE)?.value) === "accepted";
      let session = null;
      if (allowed) {
        try {
          session = verifyMarketingSessionToken(r.cookies.get(MARKETING_SESSION_COOKIE)?.value);
        } catch { /* Missing campaign configuration must not interrupt registration. */ }
      }
      return state(id, await rpc<Diary>("register", { id, revision, profile, session }));
    }
    const diary = await rpc<Diary>("read", { id });
    if (!diary.profile || diary.submitted || diary.revision !== revision) {
      throw new Problem("Refresh to see your latest diary.", 409);
    }
    const { profile, entries, complete } = diary;
    if (op === "submit") {
      if (body.confirm !== true || !reviewReady(diary)) {
        throw new Problem("Finish both days before submitting.");
      }
      const report = buildReport(profile, entries);
      const result = await rpc<Diary & { mail: string; report_mail: string; report_ai: boolean }>("submit", {
        cap: aiCap(),
        id,
        revision,
        report,
      });
      // The successful submit is the only caller allowed to generate the report.
      // Confirmation starts immediately. An interrupted request leaves the saved
      // factual review available to the existing retry worker.
      const confirmation = dispatch(result.mail);
      if (result.report_ai) {
        const coached = await personalise(profile, entries, report).catch(() => {
          console.warn("analysis48_report_fallback");
          return report;
        });
        try {
          const saved = await rpc<{ report: typeof report }>("finish_report", {
            id,
            mail: result.report_mail,
            report: coached,
          });
          result.report = saved.report;
        } catch {
          console.warn("analysis48_report_pending");
        }
      }
      await confirmation;
      after(() => dispatch(result.report_mail));
      return state(id, result);
    }
    const day = z.union([z.literal(0), z.literal(1)]).parse(body.day);
    if (op === "save") {
      const entry = entrySchema.parse(body.entry);
      const i = entries.findIndex((e) => e.id === entry.id);
      if (entry.day !== day || i >= 0 && (entries[i].day !== day || entries[i].kind !== entry.kind)) {
        throw new Problem("Invalid entry.");
      }
      if (i < 0) entries.push(entry);
      else entries[i] = entry;
      complete[day] = false;
    } else if (op === "delete") {
      const i = entries.findIndex((e) => e.id === body.entryId && e.day === day);
      if (i < 0) throw new Problem("Entry not found.");
      entries.splice(i, 1);
      complete[day] = false;
    } else if (op === "complete") {
      if (!summary(entries, day).food.length) {
        throw new Problem("Record your meals before finishing this day.");
      }
      complete[day] = z.boolean().parse(body.done);
    } else throw new Problem("Unknown action.");
    if (entries.length > 80 || Buffer.byteLength(JSON.stringify(entries)) > 170000) {
      throw new Problem("Your diary is full. Shorten a workout or combine meal items.");
    }
    return state(id, await rpc<Diary>("save", { id, revision, entries, complete }));
  } catch (e) {
    return failure(e);
  }
}
