import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import * as crypto from "node:crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const jsx = require("react/jsx-runtime");
const slug = "post-workout-nutrition";
const introSlug = "an-introduction-to-performance-nutrition";
const userId = "11111111-1111-4111-8111-111111111111";
const envDefaults = {
  NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://db.example.test",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-anon", SB_SERVICE_ROLE_KEY: "fixture-server",
  RESEND_API_KEY: "fixture-mail", WEBSITE_SIGNUP_SECRET: "fixture-existing-secret-for-intro-only",
  POST_WORKOUT_WEBINAR_SESSION_SECRET: "fixture-independent-post-workout-secret-32-bytes",
};
const body = { name: " Example Visitor ", email: " VISITOR@EXAMPLE.TEST ", referralSource: "landing_newsletter_signup", webinarSlug: slug, newsletterConsent: true };
const plain = (value) => JSON.parse(JSON.stringify(value));

// Real application modules, explicit test doubles, no .env or live clients.
function load(path, imports, env, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    fileName: path,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const loadedModule = { exports: {} };
  vm.runInNewContext(outputText, {
    module: loadedModule, exports: loadedModule.exports, Request, Response, URL, Buffer,
    process: { env }, console: { error() {}, warn() {} },
    fetch() { assert.fail("Unexpected network access"); },
    require(name) { assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`); return imports[name]; },
    ...globals,
  }, { filename: path });
  return loadedModule.exports;
}

function harness(options = {}) {
  const env = { ...envDefaults, ...options.env };
  const session = load("src/lib/postWorkoutWebinarSession.ts", { "node:crypto": crypto }, env);
  const legacySession = load("src/lib/freeWebinarRegistrationSession.ts", { "node:crypto": crypto }, env);
  const records = (options.records || []).map((row) => ({ ...row }));
  const deliveries = [];
  const contacts = (options.contacts || []).map((row) => ({ ...row }));
  const attribution = [], tasks = [];
  const queries = [], inserts = [], emails = [], authCalls = [];
  let waitingLookups = 0;
  let releaseLookups;
  const barrier = new Promise((resolve) => { releaseLookups = resolve; });
  const webinar = { id: "webinar-fixture", slug, title: "The Post-Workout Nutrition Blueprint", access_tier: options.tier ?? "free", is_published: options.published ?? true };
  const sections = [{ id: "section-fixture", webinar_id: webinar.id }];
  const sdk = { createClient(url, key, configuration) {
    assert.equal(url, env.NEXT_PUBLIC_SUPABASE_URL);
    const server = key === env.SB_SERVICE_ROLE_KEY;
    assert.ok(server || key === env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    return {
      async rpc(fn, { p }) {
        assert.equal(server, true);
        assert.equal(fn, "post_workout_register_v1");
        assert.equal(p.consent, true);
        assert.match(p.key, /^[0-9a-f]{32}$/);
        queries.push({ table: fn, email: p.email });
        if (options.lookupError || options.insertError) return { data: null, error: {} };
        if (options.concurrent && waitingLookups < 2) {
          if (++waitingLookups === 2) releaseLookups();
          await barrier;
        }
        const found = records.find(record => record.email.toLowerCase() === p.email);
        if (!found) {
          const entry = { name: p.name, email: p.email, referral_source: "landing_newsletter_signup" };
          inserts.push(entry);
          records.push({ id: "new-fixture", ...entry });
        }
        return { data: { id: found?.id || "new-fixture", queued: !found }, error: null };
      },
      auth: { async getUser(token) {
        authCalls.push(token);
        assert.equal(configuration.auth.autoRefreshToken, false);
        return { data: { user: token === "valid-token" ? { id: userId, user_metadata: { role: "admin" } } : null }, error: token === "valid-token" ? null : { message: "invalid token" } };
      } },
      from(table) {
        if (table === "email_list_signup") {
          assert.equal(server, true);
          return { insert(row) {
            return { select(columns) {
              assert.equal(columns, "id");
              return { async single() {
                if (options.insertError) return { data: null, error: options.insertError };
                if (contacts.some((r) => r.email.trim().toLowerCase() === row.email)) {
                  return { data: null, error: { code: "23505" } };
                }
                contacts.push(plain(row));
                return { data: { id: "newsletter-id" }, error: null };
              } };
            } };
          } };
        }
        assert.ok(["newsletter_audience_v1", "vip_webinars", "landing_waitlist", "v_user_has_active_subscription", "vip_webinar_sections", "vip_webinar_section_content", "vip_webinar_quiz_questions"].includes(table), `Forbidden table: ${table}`);
        const filters = [];
        let selected;
        const query = {
          select(value) { selected = value; return query; },
          eq(key, value) { filters.push([key, value]); return query; },
          in(key, value) { filters.push([key, value]); return query; },
          ilike(key, value) { filters.push([key, value]); return query; },
          limit(value) { assert.equal(value, 1); return query; },
          maybeSingle() { return read(); },
          then(resolve, reject) { return read().then(resolve, reject); },
          async insert(row) {
            assert.equal(table, "landing_waitlist");
            assert.equal(server, row.referral_source === "landing_newsletter_signup");
            if (server) assert.equal(contacts.length, 1, "attribution must follow subscription");
            inserts.push(plain(row));
            if (options.insertError) return { error: options.insertError };
            if (records.some((record) => record.email === row.email)) return { error: { code: "23505" } };
            records.push({ id: "new-fixture", ...plain(row) });
            return { error: null };
          },
        };
        async function read() {
          queries.push({ table, selected, filters: plain(filters), server });
          if (table === "vip_webinars") {
            assert.equal(server, true);
            assert.deepEqual(plain(filters), [["slug", slug], ["is_published", true], ["access_tier", "free"]]);
            return { data: webinar.is_published && webinar.access_tier === "free" ? webinar : null, error: options.publicationError ? {} : null };
          }
          if (table === "newsletter_audience_v1") {
            assert.equal(server, true);
            assert.equal(selected, "newsletter_row_count");
            assert.equal(filters[0][0], "email");
            const count = contacts.filter((r) => r.email.trim().toLowerCase() === filters[0][1]).length;
            return { data: { newsletter_row_count: count }, error: options.lookupError ? {} : null };
          }
          if (table === "landing_waitlist") {
            assert.equal(server, true);
            assert.equal(selected, "id");
            if (options.lookupError) return { data: null, error: {} };
            const email = filters[0][1].replace(/\\([\\%_])/g, "$1");
            const found = records.find((record) => record.email.toLowerCase() === email.toLowerCase());
            if (options.concurrent && !found && waitingLookups < 2) {
              waitingLookups++;
              if (waitingLookups === 2) releaseLookups();
              await barrier;
            }
            return { data: found ? { id: found.id } : null, error: null };
          }
          if (table === "v_user_has_active_subscription") {
            assert.equal(server, false);
            assert.equal(configuration.global.headers.Authorization, "Bearer valid-token");
            assert.deepEqual(plain(filters), [["user_id", userId]]);
            return { data: { has_access: options.subscriber === true }, error: options.entitlementError ? {} : null };
          }
          assert.equal(server, true);
          if (options.contentError) return { data: null, error: {} };
          if (table === "vip_webinar_sections") {
            assert.deepEqual(plain(filters), [["webinar_id", webinar.id]]);
            return { data: options.empty ? [] : sections, error: null };
          }
          assert.deepEqual(plain(filters), [["section_id", ["section-fixture"]]]);
          return { data: [{ id: "content-fixture", section_id: "section-fixture" }], error: null };
        }
        return query;
      },
    };
  } };
  const access = load("src/lib/postWorkoutWebinarAccess.ts", { "@supabase/supabase-js": sdk, "./postWorkoutWebinarSession": session }, env);
  class FakeResend {
    emails = { async send(message) { emails.push(message); return { error: options.mailError ? {} : null }; } };
  }
  const service = load("src/lib/newsletterDelivery/service.ts", {
    "@supabase/supabase-js": sdk, "node:crypto": crypto,
  }, env);
  const waitlist = load("src/app/api/waitlist/route.ts", {
    "../../../lib/newsletterDelivery/service": service,
    "node:crypto": crypto,
    "../../../lib/postWorkoutWebinarMail": { async deliverWebinarAccess(id) { deliveries.push(id); } },
    "next/server": { after(task) { tasks.push(task()); } },
    "../../../lib/marketing/recordRegistration": {
      recordMarketingRegistration(_request, ...args) { attribution.push(args); },
      registrationMarketingSession() { return null; },
    },
    "@supabase/supabase-js": sdk, resend: { Resend: FakeResend },
    "../../../lib/postWorkoutWebinarAccess": access, "../../../lib/postWorkoutWebinarSession": session,
  }, env);
  const content = load("src/app/api/post-workout-webinar/route.ts", { "../../../lib/postWorkoutWebinarAccess": access }, env);
  return { env, session, legacySession, records, queries, inserts, emails, deliveries, authCalls, sdk, FakeResend, contacts, attribution, tasks,
    submit(value = body, headers = {}) {
      return waitlist.POST(new Request("https://website.example.test/api/waitlist", {
        method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(value),
      }));
    },
    get(headers = {}) { return content.GET(new Request("https://website.example.test/api/post-workout-webinar", { headers })); },
    cookie() { return `${session.POST_WORKOUT_WEBINAR_COOKIE}=${session.createPostWorkoutWebinarSession()}`; },
  };
}

test("new registration reuses waitlist normalization, allowed source and INSERT; issues a private cookie", async () => {
  const h = harness();
  const response = await h.submit();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
  assert.deepEqual(h.inserts, [{ name: "Example Visitor", email: "visitor@example.test", referral_source: "landing_newsletter_signup" }]);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);
  assert.doesNotMatch(cookie, /Domain=|elite_free_webinar_access/);
  assert.equal(h.session.hasPostWorkoutWebinarSession(new Request("https://website.example.test", { headers: { cookie } })), true);
  const payload = JSON.parse(Buffer.from(cookie.split("=")[1].split(".")[0], "base64url"));
  assert.equal(payload.slug, slug);
  assert.doesNotMatch(JSON.stringify(payload), /visitor|Example|email|role/);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.equal(h.emails.length, 0);
});

for (const status of ["active", "unsubscribed"]) {
  test(`existing ${status} contact receives access without updates or consent changes`, async () => {
    // Existing waitlist provenance is independent of the dedicated registration.
    const existing = { id: "existing", email: "VISITOR@example.test", name: "Original name", referral_source: "Friend", existingNewsletterStatus: status };
    const h = harness({ records: [existing] });
    const response = await h.submit();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true });
    assert.deepEqual(h.records, [existing]);
    assert.equal(h.inserts.length, 0);
    assert.equal(h.emails.length, 0);
  });
}

test("repeated and racing submissions return identical success without duplicate records", async () => {
  const h = harness({ concurrent: true });
  const responses = await Promise.all([h.submit(), h.submit()]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true });
    assert.ok(response.headers.get("set-cookie"));
  }
  assert.equal(h.records.length, 1);
  assert.equal(h.inserts.length, 1, "Serialized registration creates a single waitlist row");
  assert.deepEqual(h.deliveries, ["new-fixture"]);
  assert.equal((await h.submit()).status, 200);
  assert.equal(h.inserts.length, 1);
});

for (const override of [{ name: "" }, { name: "x".repeat(161) }, { email: "bad" }, { email: `${"x".repeat(320)}@example.test` }, { newsletterConsent: false }, { newsletterConsent: "true" }, { newsletterConsent: undefined }, { webinarSlug: introSlug }, { referralSource: "unapproved-source" }]) {
  test(`rejects invalid webinar signup ${JSON.stringify(override).slice(0, 85)}`, async () => {
    const h = harness();
    const response = await h.submit({ ...body, ...override });
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(h.inserts.length, 0);
  });
}

test("identity matching uses literal equality including SQL pattern characters", async () => {
  const h = harness({ records: [{ id: "other", email: "somebody@example.test" }] });
  assert.equal((await h.submit({ ...body, email: "v_is%itor@example.test" })).status, 200);
  assert.equal(h.queries.find(q => q.table === "post_workout_register_v1").email, "v_is%itor@example.test");
  assert.equal(h.records.length, 2);
});

for (const headers of [{ origin: "https://untrusted.example.test" }, { "sec-fetch-site": "cross-site" }]) {
  test(`rejects cross-site registration ${JSON.stringify(headers)}`, async () => {
    const h = harness();
    assert.equal((await h.submit(body, headers)).status, 403);
    assert.equal(h.inserts.length, 0);
  });
}

for (const options of [{ lookupError: true }, { insertError: { code: "XX000" } }, { insertError: { code: "23505" } }, { env: { POST_WORKOUT_WEBINAR_SESSION_SECRET: "short" } }, { publicationError: true }]) {
  test(`database/configuration failure never grants access ${JSON.stringify(options)}`, async () => {
    const h = harness(options);
    const response = await h.submit();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("set-cookie"), null);
  });
}

for (const environment of ["development", "production"]) {
  test(`missing dedicated signing secret reproduces the registration 503; configuration restores signed access in ${environment}`, async () => {
    const h = harness({ env: { NODE_ENV: environment, POST_WORKOUT_WEBINAR_SESSION_SECRET: undefined } });
    // Other website/app secrets are present, but must never become a fallback.
    assert.ok(h.env.WEBSITE_SIGNUP_SECRET);
    assert.equal(h.session.createPostWorkoutWebinarSession(), null);
    const unavailable = await h.submit();
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { success: false, error: "Webinar registration is temporarily unavailable." });
    assert.equal(unavailable.headers.get("set-cookie"), null);
    assert.ok(h.queries.every((query) => query.table === "vip_webinars"));
    assert.equal(h.inserts.length, 0);
    assert.equal(h.emails.length, 0);
    assert.equal(h.authCalls.length, 0);

    // Supply the required independent key; do not relax the application checks.
    h.env.POST_WORKOUT_WEBINAR_SESSION_SECRET = crypto.randomBytes(32).toString("hex");
    const registered = await h.submit();
    assert.equal(registered.status, 200);
    assert.deepEqual(await registered.json(), { success: true });
    const cookie = registered.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly; SameSite=Lax/);
    assert.equal(cookie.includes("; Secure"), environment === "production");
    const verifier = load("src/lib/postWorkoutWebinarSession.ts", { "node:crypto": crypto }, { ...h.env });
    assert.equal(verifier.hasPostWorkoutWebinarSession(new Request("https://website.example.test", { headers: { cookie } })), true);
    assert.equal((await h.get({ cookie })).status, 200);
    assert.equal(h.records.length, 1);
    assert.equal(h.emails.length, 0);
  });
}

const signup = { email: " Reader+One@Example.TEST ", referralSource: "landing_newsletter_signup", newsletterConsent: true };
test("email alone joins the admin mailing list without a webinar secret, Resend or a waitlist dependency", async () => {
  const h = harness({ env: { POST_WORKOUT_WEBINAR_SESSION_SECRET: undefined, RESEND_API_KEY: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined } });
  const response = await h.submit(signup);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
  assert.equal(response.headers.get("set-cookie"), null);
  assert.deepEqual(h.contacts, [{
    email: "reader+one@example.test", name: null, is_active: true, source: "landing_page", created_by: "website_newsletter",
  }]);
  assert.deepEqual([h.inserts,h.emails,h.deliveries,h.authCalls], [[],[],[],[]]);
});

for (const environment of ["development", "production"]) {
  test(`unpublished webinar denies registration and all access in ${environment}`, async () => {
    const h = harness({ published: false, subscriber: true, env: { NODE_ENV: environment, POST_WORKOUT_WEBINAR_ADMIN_IDS: userId } });
    assert.equal((await h.submit()).status, 404);
    for (const headers of [{}, { cookie: h.cookie() }, { authorization: "Bearer valid-token" }]) assert.equal((await h.get(headers)).status, 404);
    assert.equal(h.inserts.length, 0);
    assert.equal(h.authCalls.length, 0);
    assert.ok(h.queries.every((q) => q.table === "vip_webinars"));
  });
}

test("paid-tier or missing webinar never becomes a free registration path", async () => {
  const h = harness({ tier: "vip" });
  assert.equal((await h.submit()).status, 404);
  assert.equal((await h.get({ cookie: h.cookie() })).status, 404);
});

test("unregistered guests and unpaid authenticated visitors cannot fetch child content", async () => {
  const h = harness();
  assert.equal((await h.get()).status, 403);
  assert.equal((await h.get({ authorization: "Bearer valid-token" })).status, 403);
  assert.equal((await h.get({ authorization: "Bearer forged-token" })).status, 401);
  assert.equal((await h.get({ authorization: "Basic ignored" })).status, 401);
  assert.ok(h.queries.every((q) => ["vip_webinars", "v_user_has_active_subscription"].includes(q.table)));
});

for (const signedIn of [false, true]) {
  test(`registered ${signedIn ? "unpaid account" : "guest"} can fetch only the target webinar`, async () => {
    const h = harness();
    const registered = await h.submit();
    const response = await h.get({ cookie: registered.headers.get("set-cookie"), ...(signedIn ? { authorization: "Bearer valid-token" } : {}) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).webinar.slug, slug);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
    assert.equal(h.queries.filter((q) => q.table === "vip_webinar_sections").length, 1);
  });
}

test("subscriber access uses verified Auth UUID and the existing protected subscription view", async () => {
  const h = harness({ subscriber: true });
  assert.equal((await h.get({ authorization: "Bearer valid-token" })).status, 200);
  assert.deepEqual(h.authCalls, ["valid-token"]);
  assert.equal(h.inserts.length, 0);
});

test("only configured verified administrators bypass registration; metadata and invalid tokens do not", async () => {
  const h = harness({ env: { POST_WORKOUT_WEBINAR_ADMIN_IDS: userId } });
  assert.equal((await h.get({ authorization: "Bearer valid-token" })).status, 200);
  assert.equal((await h.get({ authorization: "Bearer forged-token" })).status, 401);
  assert.ok(h.queries.every((q) => q.table !== "v_user_has_active_subscription"));
  const unapproved = harness();
  assert.equal((await unapproved.get({ authorization: "Bearer valid-token" })).status, 403);
});

test("entitlement and content errors fail closed without guessing unpaid status", async () => {
  assert.equal((await harness({ entitlementError: true }).get({ authorization: "Bearer valid-token" })).status, 503);
  const h = harness({ contentError: true });
  assert.equal((await h.get({ cookie: h.cookie() })).status, 503);
  assert.equal((await harness({ subscriber: true, empty: true }).get({ authorization: "Bearer valid-token" })).status, 200);
});

function signedCookie(h, changes) {
  const token = h.session.createPostWorkoutWebinarSession();
  const payload = { ...JSON.parse(Buffer.from(token.split(".")[0], "base64url")), ...changes };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const key = crypto.createHmac("sha256", h.env.POST_WORKOUT_WEBINAR_SESSION_SECRET).update("elite-pocket-pt/post-workout-webinar/v1").digest();
  return `${h.session.POST_WORKOUT_WEBINAR_COOKIE}=${encoded}.${crypto.createHmac("sha256", key).update(encoded).digest("base64url")}`;
}

test("expired, future, overlong, forged, duplicate and cross-webinar cookies fail closed", async () => {
  const h = harness();
  const now = Math.floor(Date.now() / 1000);
  for (const cookie of [
    signedCookie(h, { iat: now - 2592001, exp: now - 1 }),
    signedCookie(h, { iat: now + 100, exp: now + 2592100 }),
    signedCookie(h, { exp: now + 9999999 }),
    signedCookie(h, { slug: introSlug }),
    signedCookie(h, { v: 2 }), signedCookie(h, { consent: false }),
    `${h.session.POST_WORKOUT_WEBINAR_COOKIE}=forged.signature`,
    `${h.cookie()}; ${h.cookie()}`, `${h.cookie()}extra`,
    `${h.session.POST_WORKOUT_WEBINAR_COOKIE}=${"a".repeat(2000)}`,
  ]) {
    assert.equal((await h.get({ cookie })).status, 403);
  }
  assert.ok(h.queries.every((q) => q.table === "vip_webinars"));
});

test("introductory and post-workout cookies coexist and cannot be exchanged", async () => {
  const h = harness();
  const intro = `${h.legacySession.FREE_WEBINAR_SESSION_COOKIE}=${h.legacySession.createFreeWebinarRegistrationSession({ name: "Intro visitor", email: "intro@example.test", slug: introSlug })}`;
  const cookie = `${intro}; ${h.cookie()}`;
  const request = new Request("https://website.example.test", { headers: { cookie } });
  assert.equal(h.legacySession.readFreeWebinarRegistrationSession(request).slug, introSlug);
  assert.equal(h.session.hasPostWorkoutWebinarSession(request), true);
  assert.equal((await h.get({ cookie: intro })).status, 403);
  assert.equal(h.legacySession.readFreeWebinarRegistrationSession(new Request("https://website.example.test", { headers: { cookie: h.cookie() } })), null);
});

test("concurrent and case-variant retries add one subscriber and one attribution, without early-access mail", async () => {
  const h = harness({ env: { MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED: "true" } });
  const replies = await Promise.all([h.submit(signup), h.submit({ ...signup, email: "reader+one@example.test" })]);
  await Promise.all(h.tasks);
  assert.deepEqual(replies.map((r) => r.status), [200, 200]);
  assert.equal(h.contacts.length, 1);
  assert.equal(h.inserts.length, 1);
  assert.deepEqual(h.attribution, [["new-fixture","newsletter","newsletter"]]);
  assert.deepEqual(h.emails, []);
});

test("VIP opt-in can join even with an old waitlist record, retaining the original lead", async () => {
  const previous = { id: "old", name: "Existing lead", email: "reader+one@example.test" };
  const h = harness({ records:[previous], env:{ MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED:"true" } });
  const r = await h.submit({ ...signup, name:" VIP Reader " });
  await Promise.all(h.tasks);
  assert.equal(r.status, 200);
  assert.equal(h.contacts[0].name, "VIP Reader");
  assert.deepEqual(h.records, [previous]);
  assert.deepEqual(h.attribution, [["old","newsletter","newsletter"]]);
  assert.deepEqual(h.emails, []);
});

test("a fresh signup never overwrites membership, suppression or unsubscribe history", async () => {
  for (const active of [true, false]) {
    const contact = { email: "READER+one@example.test ", is_active: active, source: "app_signup", name:"Original" };
    const h = harness({ contacts:[contact], env:{ MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED:"true" } });
    const reply = await h.submit({ ...signup, name: "Replacement" });
    assert.equal(reply.status, 200);
    assert.deepEqual(await reply.json(), { success:true });
    assert.deepEqual(h.contacts, [contact]);
    assert.deepEqual([h.tasks, h.emails, h.deliveries], [[],[],[]]);
  }
});

test("invalid, unconsented and cross-site signup attempts cannot write or send", async () => {
  const h = harness();
  for (const bad of [{ email:"missing-domain" }, { email:"" }, { newsletterConsent:false }, { newsletterConsent:undefined }]) {
    assert.equal((await h.submit({ ...signup, ...bad })).status, 400);
  }
  assert.equal((await h.submit(signup, { Origin:"https://other.example.test" })).status, 403);
  assert.deepEqual([h.contacts, h.inserts, h.emails], [[],[],[]]);
});

test("a database failure or unidentified unique conflict cannot produce a signup confirmation", async () => {
  for (const options of [{ insertError:{code:"42501"} }, { insertError:{code:"23505"} }, { contacts:[{email:"reader+one@example.test"}], lookupError:true }]) {
    const h = harness(options);
    const reply = await h.submit(signup);
    assert.equal(reply.status, 503);
    assert.equal((await reply.json()).success, false);
    assert.deepEqual([h.emails,h.inserts], [[],[]]);
  }
});

test("genuine waitlist signup still gets the original mail and duplicate handling", async () => {
  const h = harness();
  const request = { name: "Waitlist visitor", email:"visitor@example.test", referralSource:"Other" };
  assert.equal((await h.submit(request)).status, 200);
  assert.equal((await h.submit(request)).status, 409);
  assert.equal(h.emails.length, 1);
  assert.equal(h.emails[0].subject, "You're on the Elite Pocket PT early access list");
  assert.equal(h.contacts.length, 0);
});

test("the public newsletter form submits one email and explicit intent, never claiming waitlist duplicates as success", async () => {
  const state = [], requests = [];
  let cursor = 0;
  const Form = load("src/app/newsletter/NewsletterSignupForm.tsx", {
    react: { useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value) => { state[index] = value; }];
    } }, "react/jsx-runtime": jsx,
  }, envDefaults, {
    async fetch(url, options) {
      requests.push({ url, body: JSON.parse(options.body) });
      return requests.length === 1 ? Response.json({code:"duplicate_email"}, {status:409}) : Response.json({success:true});
    },
  }).default;
  function render() { cursor = 0; return Form(); }
  const inputs = elements(render(), (n) => n.type === "input");
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0].props.type, "email");
  inputs[0].props.onChange({ target: { value: signup.email } });
  await render().props.onSubmit({ preventDefault() {} });
  assert.match(renderToStaticMarkup(render()), /Could not join/);
  assert.deepEqual(requests[0], { url:"/api/waitlist", body:{ ...signup, email:"reader+one@example.test" } });
  await render().props.onSubmit({ preventDefault() {} });
  assert.match(renderToStaticMarkup(render()), /Thanks for signing up/);
});

test("ordinary waitlist mail failure and validation retain existing responses", async () => {
  const h = harness({ mailError: true });
  assert.equal((await h.submit({ name: "Example", email: "visitor@example.test", referralSource: "Other" })).status, 502);
  assert.equal((await h.submit({ name: "" })).status, 400);
  for (const invalid of [null, [], "bad"]) assert.equal((await h.submit(invalid)).status, 400);
});

function formDriver(currentSlug = slug, published = true, environment = "production") {
  const state = [];
  let cursor = 0;
  const effects = [];
  const requests = [], redirects = [], filters = [];
  let effectStarted = false;
  const router = { push(path) { redirects.push(path); } };
  const query = {
    select() { return query; }, eq(key, value) { filters.push([key, value]); return query; },
    async single() { return { data: published ? { title: "Fixture webinar", slug: currentSlug, access_tier: "free" } : null, error: null }; },
  };
  const supabase = { from(table) { assert.equal(table, "vip_webinars"); return query; } };
  const hooks = {
    ...React,
    useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], (value) => { state[index] = value; }]; },
    useMemo(fn) { return fn(); },
    useEffect(fn) { if (!effectStarted) { effectStarted = true; effects.push(fn); } },
  };
  const Page = load("src/app/vip-webinars/[slug]/register/page.tsx", {
    react: hooks, "react/jsx-runtime": jsx,
    "next/link": ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children),
    "next/navigation": { useParams: () => ({ slug: currentSlug }), useRouter: () => router },
    "../../../../lib/supabaseClient": { createBrowserSupabaseClient: () => supabase },
  }, { NODE_ENV: environment }, {
    async fetch(url, options) { requests.push({ url, body: JSON.parse(options.body) }); return Response.json({ success: true }); },
  }).default;
  return {
    requests, redirects, filters,
    render() { cursor = 0; const tree = Page(); effects.splice(0).forEach((effect) => effect()); return tree; },
    async loaded() { this.render(); await new Promise(setImmediate); return this.render(); },
  };
}

function elements(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((child) => elements(child, predicate));
  if (!React.isValidElement(tree)) return [];
  return [...(predicate(tree) ? [tree] : []), ...elements(tree.props.children, predicate)];
}

test("retired signup cannot write even with a complete legacy form", async () => {
  const { POST } = load("src/app/api/webinar-registration/route.ts", {}, {});
  const response = await POST(new Request("https://website.example.test/api/webinar-registration", {
    method: "POST", body: JSON.stringify({ slug: introSlug, name: "QA", email: "qa@example.test", newsletterConsent: true }),
  }));
  assert.equal(response.status, 410);
  assert.equal((await response.json()).success, false);
  for (const closed of [introSlug, "another-free-webinar"]) {
    const tree = await formDriver(closed).loaded();
    assert.equal(elements(tree, (node) => node.type === "form").length, 0);
    assert.match(renderToStaticMarkup(tree), /Registration is not available/);
  }
});

{
  const currentSlug = slug;
  test(`${currentSlug} registration screen submits to its intended endpoint and redirects`, async () => {
    const driver = formDriver(currentSlug);
    let tree = await driver.loaded();
    for (const [name, value] of [["name", "Form Visitor"], ["email", "form@example.test"]]) {
      const input = elements(tree, (node) => node.type === "input" && node.props.name === name)[0];
      assert.ok(elements(tree, (node) => node.type === "label" && node.props.htmlFor === input.props.id).length);
      input.props.onChange({ target: { value } });
    }
    tree = driver.render();
    await elements(tree, (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
    assert.equal(driver.requests.length, 0, "Consent must not be inferred");
    tree = driver.render();
    assert.match(renderToStaticMarkup(tree), /Newsletter consent is required/);
    elements(tree, (node) => node.type === "input" && node.props.type === "checkbox")[0].props.onChange({ target: { checked: true } });
    tree = driver.render();
    await elements(tree, (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
    assert.deepEqual(driver.requests, [{ url: "/api/waitlist", body:
      { name: "Form Visitor", email: "form@example.test", newsletterConsent: true, webinarSlug: slug, referralSource: "landing_newsletter_signup" } }]);
    assert.deepEqual(driver.redirects, [`/vip-webinars/${currentSlug}`]);
  });
}

for (const environment of ["development", "production"]) {
  test(`unpublished registration screen has no form in ${environment}`, async () => {
    const driver = formDriver(slug, false, environment);
    const tree = await driver.loaded();
    assert.equal(elements(tree, (node) => node.type === "form").length, 0);
    assert.match(renderToStaticMarkup(tree), /Registration is not available/);
    assert.ok(driver.filters.some(([key, value]) => key === "is_published" && value === true));
    assert.equal(driver.requests.length, 0);
  });
}

test("introductory access/content APIs retain the legacy cookie and reject a post-workout-only cookie", async () => {
  const h = harness();
  const legacy = h.legacySession;
  const queries = [];
  const sdk = { createClient() { return { from(table) {
    const filters = [];
    const query = {
      select() { return query; }, eq(key, value) { filters.push([key, value]); return query; },
      async single() {
        queries.push({ table, filters });
        assert.equal(table, "vip_webinars");
        assert.deepEqual(plain(filters), [["slug", introSlug], ["is_published", true]]);
        return { data: { id: "intro-webinar", slug: introSlug, is_published: true, access_tier: "free" }, error: null };
      },
      then(resolve) {
        assert.equal(table, "vip_webinar_sections");
        assert.deepEqual(plain(filters), [["webinar_id", "intro-webinar"]]);
        return Promise.resolve({ data: [], error: null }).then(resolve);
      },
    };
    return query;
  } }; } };
  const imports = { "@supabase/supabase-js": sdk, "../../../lib/freeWebinarRegistrationSession": legacy };
  const access = load("src/app/api/free-webinar-access/route.ts", imports, h.env);
  const content = load("src/app/api/free-webinar-content/route.ts", imports, h.env);
  const introCookie = `${legacy.FREE_WEBINAR_SESSION_COOKIE}=${legacy.createFreeWebinarRegistrationSession({ name: "Intro", email: "intro@example.test", slug: introSlug })}`;
  const request = (cookie) => new Request(`https://website.example.test/api/free-webinar-access?slug=${introSlug}`, { headers: { cookie } });
  assert.deepEqual(await (await access.GET(request(introCookie))).json(), { valid: true });
  assert.equal((await content.GET(request(`${introCookie}; ${h.cookie()}`))).status, 200);
  assert.deepEqual(await (await access.GET(request(h.cookie()))).json(), { valid: false });
  assert.equal((await content.GET(request(h.cookie()))).status, 401);
  assert.equal(queries.length, 2);
});

test("PDF assessment still accepts introductory registration but never the new cookie alone", async () => {
  const h = harness();
  const values = (keys, value) => Object.fromEntries(keys.split(" ").map((key) => [key, value]));
  const assessmentResult = {
    inputs: { ...values("sex goal dailyActivity sessionDuration intensity multipleSessions dietType sweatProfile trainingEnvironment", "fixture"), ...values("age heightCm weightKg sessionsPerWeek", 30) },
    calories: { ...values("activityBand goalAdjustmentLabel", "fixture"), ...values("rmr activityScore multiplier estimatedTdee goalAdjustment suggestedCalories", 1) },
    macros: { ...values("carbohydrateInterpretation", "fixture"), ...values("proteinG proteinGPerKg carbohydrateG carbohydrateGPerKg fatG fatGPerKg proteinPerMealMinG proteinPerMealMaxG", 1), carbohydrateWarning: false },
    aminoAcids: values("dailyLeucineMinG dailyLeucineMaxG leucinePerMealMinG leucinePerMealMaxG postWorkoutLeucineG estimatedBcaaMinG estimatedBcaaMaxG", 1),
    referenceTargets: { ...values("fibreG calciumMg ironMg vitaminDMcg vitaminDIu magnesiumMg potassiumMg", 1), plantBasedIronNote: false, veganB12Note: false },
    postWorkout: { ...values("carbohydrateLabel hydrationGuidance", "fixture"), ...values("proteinG leucineG carbohydrateMinGPerKg carbohydrateMaxGPerKg carbohydrateMinG carbohydrateMaxG", 1) },
  };
  const route = load("src/app/api/performance-nutrition-pdf/route.ts", {
    "node:buffer": { Buffer }, "@supabase/supabase-js": h.sdk, resend: { Resend: h.FakeResend },
    "../../../lib/freeWebinarRegistrationSession": h.legacySession,
    "../../../lib/performanceNutritionPdf": { generatePerformanceNutritionPdfBytes: () => new Uint8Array([1, 2, 3]), PDF_FILENAME: "fixture.pdf" },
  }, h.env);
  const introCookie = `${h.legacySession.FREE_WEBINAR_SESSION_COOKIE}=${h.legacySession.createFreeWebinarRegistrationSession({ name: "Intro", email: "intro@example.test", slug: introSlug })}`;
  const request = (cookie) => new Request("https://website.example.test/api/performance-nutrition-pdf", { method: "POST", headers: { cookie }, body: JSON.stringify({ assessmentResult }) });
  assert.equal((await route.POST(request(h.cookie()))).status, 401);
  assert.equal(h.emails.length, 0);
  assert.equal((await route.POST(request(`${introCookie}; ${h.cookie()}`))).status, 200);
  assert.equal(h.emails.length, 1);
  assert.equal(h.emails[0].to, "intro@example.test");
});

test("Blueprint links expire independently, cannot be forged or used as cookies and only unlock this webinar", async () => {
  const h = harness();
  const issued = Math.floor(Date.now()/1000), key = crypto.randomBytes(16).toString("hex");
  const token = h.session.webinarAccessLink(key, issued);
  assert.equal(h.session.verifyWebinarLink(token), key);
  assert.equal(h.session.verifyWebinarLink(token.slice(0,-1)+(token.endsWith("a")?"b":"a")), null);
  assert.equal(h.session.verifyWebinarLink(h.session.webinarAccessLink(key, issued-2592000)), null);
  assert.equal(h.session.verifyWebinarLink(h.session.webinarAccessLink(key, issued+7200)), null);
  assert.equal(h.session.verifyWebinarLink(h.session.createPostWorkoutWebinarSession(key)), null);
  assert.equal((await h.get({cookie:h.session.POST_WORKOUT_WEBINAR_COOKIE+"="+token})).status,403);
  const route = load("src/app/api/post-workout-webinar/access/route.ts", {
    "@/lib/postWorkoutWebinarAccess": load("src/lib/postWorkoutWebinarAccess.ts", {
      "@supabase/supabase-js": h.sdk, "./postWorkoutWebinarSession": h.session,
    }, h.env),
    "@/lib/postWorkoutWebinarSession": h.session,
    "@/lib/newsletterDelivery/service": { readObject: r => r.json() },
  }, h.env);
  const open = (value,origin="https://website.example.test") => route.POST(new Request("https://website.example.test/api/post-workout-webinar/access",{
    method:"POST",headers:{origin},body:JSON.stringify({token:value}),
  }));
  assert.equal((await open(token,"https://other.example.test")).status,403);
  assert.equal((await open("invalid")).status,403);
  const response = await open(token);
  assert.equal(response.status,200);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie,/HttpOnly; SameSite=Lax; Secure/);
  assert.equal((await h.get({cookie})).status,200);
});

test("progress rejects unsigned guests, cross-site saves and ignores submitted identities", async () => {
  const h = harness(), writes = [];
  const access = load("src/lib/postWorkoutWebinarAccess.ts", {
    "@supabase/supabase-js": h.sdk, "./postWorkoutWebinarSession": h.session,
  }, h.env);
  const route = load("src/app/api/post-workout-webinar/progress/route.ts",{
    "@/lib/postWorkoutWebinarAccess": {...access, loadPublishedPostWorkoutWebinar:async()=>({
      client:{rpc:async(fn,{p})=>{writes.push([fn,p]);return {data:{sections:p.sections}}}},
    })},
    "@/lib/postWorkoutWebinarSession": h.session,
    "@/lib/newsletterDelivery/service": { readObject: r => r.json() },
  },h.env);
  const req = (headers,sections=[]) => route.POST(new Request("https://website.example.test/progress",{
    method:"POST",headers,body:JSON.stringify({key:"forged",member:userId,sections}),
  }));
  const cookie=h.cookie();
  assert.equal((await req({})).status,403);
  assert.equal((await req({cookie,origin:"https://other.example.test"})).status,403);
  assert.equal((await req({cookie},["fake"])).status,400);
  assert.equal(writes.length,0);
  assert.equal((await req({cookie})).status,200);
  assert.equal(writes[0][0],"post_workout_progress_v1");
  assert.equal(writes[0][1].member,undefined);
  assert.match(writes[0][1].key,/^[a-f0-9]{32}$/);
});

test("private lead directory denies anonymous and non-admin requests before a service-role read", async () => {
  for(const status of [401,403,200]){
    let reads=0;
    const route=load("src/app/api/admin/webinars/registrations/route.ts",{
      "../../newsletter/auth":{requireNewsletterAdmin:async()=>status===200?{adminUserId:userId}:{error:new Response(null,{status})}},
      "@/lib/newsletterDelivery/service":{
        readObject:r=>r.json(),json:(value,code)=>Response.json(value,{status:code||200}),
        serviceClient:()=>{reads++;return {rpc:(fn,{p})=>{
          assert.equal(fn,"post_workout_report_v2");
          assert.deepEqual(plain(p),{directory:true,search:"Synthetic",offset:25});
          return {abortSignal:async()=>({data:{directory:{rows:[]}}})};
        }}},
      },
    },{}, {AbortSignal});
    const res=await route.POST(new Request("https://website.example.test/api/admin/webinars/registrations",{
      method:"POST",body:JSON.stringify({search:" Synthetic ",offset:25}),
    }));
    assert.equal(res.status,status);assert.equal(reads,status===200?1:0);
  }
});

test("VIP availability advertises the configured checkout mode only when enabled",async()=>{
  for(const [enabled,live,mode] of [[true,true,"live"],[true,false,"sandbox"],[false,true,null]]){
    const route=load("src/app/api/commercial/checkout/route.ts",{
      zod:require("zod"),"@/lib/vipCoaching/intakeServer":{},"@/lib/vipCoaching/server":{},
      "@/lib/commercial/checkout":{},"@/lib/commercial/reconcile":{},
      "@/lib/commercial/stripe":{enabled:offer=>enabled&&offer==="vip",liveMode:()=>live},
    },{});
    assert.deepEqual(await route.GET().json(),{vip:enabled,vipMode:mode,challenge:false});
  }
});
