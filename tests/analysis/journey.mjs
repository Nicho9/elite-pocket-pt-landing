// Offline by default. --preview --owner-mail allows only verified owner diary mail.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import http from "node:http";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { Pool } from "pg";
import sharp from "sharp";
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ||
    path.join(
      process.env.HOME,
      ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright",
    ),
);
const preview = process.argv.includes("--preview");
const ownerMail = process.argv.includes("--owner-mail");
const ownerAI = process.argv.includes("--owner-ai");
if (ownerAI && (!ownerMail || !/^sk-[\w-]{28,}$/.test(process.env.OPENAI_API_KEY ?? ""))) {
  throw Error("Real recognition requires the owner-only preview and an authorised local key.");
}
const ownerHash = ownerMail ? process.env.ANALYSIS48_OWNER_SHA256 : "";
if (ownerMail && (!preview || !/^[a-f0-9]{64}$/.test(ownerHash ?? "") ||
  !/^re_[\w-]{16,}$/.test(process.env.RESEND_API_KEY ?? ""))) {
  throw Error("Owner mail requires a local preview, confirmed recipient and website Resend configuration.");
}
const localServiceKey = ownerMail ? randomBytes(32).toString("hex") : "service-fixture";
const pgBin = process.env.PGBIN || "/opt/homebrew/opt/postgresql@17/bin";
const dir = fs.mkdtempSync("/private/tmp/analysis48-"), out = "/private/tmp/analysis48-test";
fs.mkdirSync(out, { recursive: true });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (s) => new Promise((resolve) => s.listen(0, "127.0.0.1", () => resolve(s.address().port)));
const sqlFile = (name) => fs.readFileSync(name, "utf8");
const bin = (name, ...args) =>
  execFileSync(path.join(pgBin, name), args, { stdio: ["ignore", "pipe", "inherit"] });
let db, app, api, browser, started = false;
async function run() {
  bin("initdb", "-U", "fixture", "-D", dir + "/pg", "--no-locale", "-E", "UTF8", "-A", "trust");
  bin(
    "pg_ctl",
    "-D",
    dir + "/pg",
    "-l",
    dir + "/postgres.log",
    "-o",
    "-k " + dir + " -h '' -p 55213",
    "-w",
    "start",
  );
  started = true;
  db = new Pool({ host: dir, port: 55213, user: "fixture", database: "postgres", password: "fixture" });
  await db.query(sqlFile("tests/analysis/fixture.sql"));
  await db.query(sqlFile("docs/sql/48-hour-analysis.proposed.sql"));
  await db.query(sqlFile("supabase/migrations/20270101021208_analysis_device_access.sql"));
  await db.query(sqlFile("supabase/migrations/20270101023157_analysis_diary_device_revocation.sql"));
  const query = async (q, params) => (await db.query(q, params)).rows;
  await db.query(sqlFile("docs/sql/48-hour-analysis-worker.proposed.sql"));
  const [job] = await query("select command from cron.jobs where schedule='*/5 * * * *'");
  assert.deepEqual(await query(job.command), []);
  const rpc = async (op, p = {}) => (await query("select public.website_analysis_v1($1,$2) v", [op, p]))[0].v;
  for (const role of ["anon", "authenticated"]) {
    assert.equal((await query("select has_function_privilege($1,'public.website_analysis_device_v1(uuid,text)','execute') ok", [role]))[0].ok, false);
    assert.equal((await query("select has_function_privilege($1,'public.website_analysis_authorization_v1(uuid,text,text,text,text)','execute') ok", [role]))[0].ok, false);
    const [row] = await query(
      "select has_function_privilege($1,'public.website_analysis_v1(text,jsonb)','execute') fn,has_schema_privilege($1,'analysis48','usage') schema",
      [role],
    );
    assert.deepEqual(row, { fn: false, schema: false });
  }
  const emails = [], failures = [];
  let failNext = false;
  const catalogue = ownerMail ? JSON.parse(fs.readFileSync("owner-food.json","utf8")) : [{
    id: randomUUID(),
    food_name: "Rolled oats",
    common_name: "Oats",
    calories: 380,
    protein_g: 12,
    carbs_g: 64,
    fats_g: 8,
    fiber_g: 10,
    default_portion_label: "50 g",
    default_portion_grams: 50,
  }];
  api = http.createServer(async (req, res) => {
    if (preview) {
      if (req.headers.host !== "127.0.0.1:" + api.address().port) {
        res.writeHead(403);
        return res.end();
      }
      if (ownerMail && req.headers.apikey !== localServiceKey) {
        res.writeHead(403);
        return res.end();
      }
      if (!ownerMail && req.method === "GET" && req.url === "/inbox") {
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        });
        return res.end(
          '<!doctype html><title>EPPT test inbox</title><meta name="viewport" content="width=device-width,initial-scale=1"><main style="max-width:680px;margin:40px auto;font:16px system-ui"><h1>Local test inbox</h1><p>Use owner@example.test on the <a href="' +
            base +
            '/48-hour-analysis">preview</a>. Refresh after requesting a link or submitting. All email and AI output is simulated.</p><a href="/inbox">Refresh inbox</a>' +
            emails.slice().reverse().map((m) => "<hr><h2>" + m.subject + "</h2>" + m.html).join("") +
            "</main>",
        );
      }
      // This listener also stands in for the database. Reject browser RPCs.
      if (req.headers.origin || req.headers["sec-fetch-site"]) {
        res.writeHead(403);
        return res.end();
      }
    }
    const send = (v, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(v));
    };
    try {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {}, url = req.url.split("?")[0];
      if (url === "/rest/v1/rpc/website_analysis_authorization_v1") {
        const [row] = await query("select public.website_analysis_authorization_v1($1,$2,$3,$4,$5) as expiry",
          [body.p_id, body.p_email, body.p_device, body.p_session, body.p_action]);
        return send(row.expiry ? Number(row.expiry) : null);
      }
      if (url === "/rest/v1/rpc/website_analysis_device_v1") {
        const [row] = await query("select public.website_analysis_device_v1($1,$2) as expiry", [body.p_id, body.p_email]);
        return send(row.expiry ? Number(row.expiry) : null);
      }
      if (url === "/rest/v1/rpc/website_analysis_v1") {
        if (ownerMail && body.op === "access" && (typeof body.p?.email !== "string" ||
          createHash("sha256").update(body.p.email).digest("hex") !== ownerHash)) {
          return send({}, 403); // Never create a diary or queue mail for a different address.
        }
        return send(await rpc(body.op, body.p));
      }
      if (url === "/rest/v1/eppt_food_catalog") return send(catalogue);
      if (url === "/auth/v1/user") {
        return send({ id: "00000000-0000-4000-8000-000000000001", email: "staff@example.test" });
      }
      if (url === "/rest/v1/User") {
        return send({ role: req.headers.authorization === "Bearer admin" ? "admin" : "user" });
      }
      if (!ownerMail && url === "/emails") {
        assert.ok(body.to.endsWith("@example.test"));
        assert.ok(req.headers["idempotency-key"].startsWith("assessment48/"));
        if (failNext) {
          failNext = false;
          return send({ name: "rate_limit_exceeded", message: "retry" }, 429);
        }
        const id = randomUUID();
        emails.push({ ...body, id });
        return send({ id });
      }
      failures.push(url);
      send({}, 404);
    } catch (e) {
      console.error(ownerMail ? "Owner preview request failed" : e.message);
      failures.push("api");
      send({}, 500);
    }
  });
  const endpoint = "http://127.0.0.1:" + await listen(api);
  const temp = http.createServer(), port = await listen(temp);
  await new Promise((r) => temp.close(r));
  const base = "http://127.0.0.1:" + port;
  const key = ownerMail ? randomBytes(32).toString("hex") : "synthetic-session-" + "a".repeat(44),
    worker = ownerMail ? randomBytes(32).toString("hex") : "worker-" + "b".repeat(44),
    webhook = ownerMail ? randomBytes(32) : Buffer.from("fixture-webhook-signing-key-for-test");
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_SITE_URL: base,
    SB_URL: endpoint,
    SB_ANON_KEY: "anon-fixture",
    SB_SERVICE_ROLE_KEY: localServiceKey,
    ...(ownerMail
      ? { RESEND_API_KEY: process.env.RESEND_API_KEY, ANALYSIS48_OWNER_SHA256: ownerHash }
      : { RESEND_API_KEY: "test-fixture", RESEND_BASE_URL: endpoint }),
    OPENAI_API_KEY: ownerAI ? process.env.OPENAI_API_KEY : ownerMail ? "" : "mock-fixture",
    ANALYSIS48_SECRET: key,
    ANALYSIS48_ENABLED: "true",
    ANALYSIS48_MAIL_ENABLED: "true",
    ANALYSIS48_AI_CAP: ownerMail ? (ownerAI ? "17" : "0") : "120",
    ANALYSIS_TEST_BAD_DRAFT: preview ? "0" : "1",
    ANALYSIS48_WEBHOOK_SECRET: "whsec_" + webhook.toString("base64"),
    ANALYSIS48_WORKER_SECRET: worker,
    MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED: "true",
    MARKETING_SESSION_SECRET: key,
  };
  app = spawn(process.execPath, [
    "--require",
    path.resolve("tests/analysis/offline.cjs"),
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ], { env, stdio: "inherit" });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(base + "/48-hour-analysis")).ok) break;
    } catch {}
    await pause(100);
  }
  if (preview) {
    assert.ok((await fetch(base + "/48-hour-analysis")).ok);
    assert.equal((await fetch(endpoint + "/inbox")).status, ownerMail ? 403 : 200);
    console.log("Local preview " + base + "/48-hour-analysis" +
      (ownerMail ? "\nOwner-only mail enabled" : "\nLocal inbox " + endpoint + "/inbox"));
    // The local fixture has no cron daemon. Reuse the analysis worker for pending retries.
    const timer = ownerMail && setInterval(async () => {
      try {
        const res = await fetch(base + "/api/analysis/worker", {
          method: "POST", headers: { authorization: "Bearer " + worker },
        });
        if (!res.ok) throw Error();
      } catch { console.warn("Owner preview retry check unavailable"); }
    }, 300000);
    await new Promise((resolve) => {
      process.once("SIGINT", resolve);
      process.once("SIGTERM", resolve);
      app.once("exit", resolve);
    });
    if (timer) clearInterval(timer);
    return;
  }
  const scopes = new Map();
  const post = (action, body = {}, cookie = "", origin = base) =>
    fetch(base + "/api/analysis?action=" + action, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json" },
      body: JSON.stringify({ scope: scopes.get(cookie), ...body }),
    });
  assert.equal((await post("analyze")).status, 401);
  assert.equal((await post("access", {}, "", "https://other.invalid")).status, 403);
  assert.equal((await fetch(base + "/api/analysis/worker", { method: "POST" })).status, 401);
  assert.equal((await fetch(base + "/api/admin/marketing/analysis")).status, 401);
  assert.equal(
    (await fetch(base + "/api/admin/marketing/analysis", { headers: { Authorization: "Bearer member" } }))
      .status,
    403,
  );
  console.log("PASS schema, private RPC, guest and admin guards");
  browser = await chromium.launch({
    headless: true,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    executablePath: process.env.CHROME_EXECUTABLE ||
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, timezoneId: "Asia/Dubai" });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => failures.push(e.message));
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname.includes("/api/vip-coaching/") || u.pathname.includes("/api/transformation/")) {
      return route.fulfill({ status: 503, body: "{}" });
    }
    return route.continue();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const field = (name) => page.locator('[name="' + name + '"]');
  const fill = (label, text) => page.getByLabel(label, { exact: true }).fill(String(text));
  const text = (label) => page.getByText(label, { exact: true }).first().waitFor();
  const pic = async (name) => {
    await page.screenshot({ path: out + "/" + name + ".jpg", fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
  };
  try {
    await page.goto(base + "/");
    const promo = page.locator("#free-analysis");
    const start = promo.getByRole("link", { name: "Start my free analysis" });
    assert.equal(await start.getAttribute("href"), "/48-hour-analysis");
    for (const width of [1360, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await promo.scrollIntoViewIfNeeded();
      await promo.locator("img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
      await promo.screenshot({ path: out + "/homepage-" + width + ".jpg" });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
    }
    await start.click();
    await page.waitForURL(base + "/48-hour-analysis");
    await page.setViewportSize({ width: 1360, height: 900 });
    console.log("PASS homepage promotion, desktop and mobile, direct assessment link");
    await pic("landing");
    await page.setViewportSize({ width: 390, height: 850 });
    await pic("mobile");
    await click("Resume My Diary");
    assert.equal(await page.locator("form input[type=email]").count(), 1);
    assert.equal(await page.getByText(/Continue Your Diary/).count(), 0);
    await page.locator("button[aria-pressed]").filter({ hasText: "Start Your Free Analysis" }).click();
    await field("email").fill("Diary@example.test");
    await button("Start Your Free Analysis").last().click();
    await text("Check your inbox");
    assert.equal(emails.length, 1);
    const retry = await post("access", { email: " DIARY@example.test ", consent: true });
    assert.deepEqual(await retry.json(), { ok: true });
    assert.equal(emails.length, 1);
    assert.equal((await query("select count(*) n from analysis48.diary"))[0].n, "1");
    assert.match(emails[0].subject, /^Your private 48-hour diary link · [0-9-]+ [0-9:]+ UTC$/);
    await page.getByText(/six per address in 24 hours/).waitFor();
    const accessHtml = emails[0].html;
    const url = accessHtml.match(/href="([^"]+)"/)[1];
    assert.equal(accessHtml.match(/href="/g).length, 1);
    assert.equal(accessHtml.match(/#access=/g).length, 1);
    assert.ok(accessHtml.includes(base + "/elite-pocket-pt-email-logo.png"));
    assert.match(accessHtml, /works once and expires in 30 minutes/);
    assert.doesNotMatch(accessHtml, /diary@example\.test|<script|<form|<svg/i);
    assert.ok(url.startsWith(base + "/48-hour-analysis/diary#access="));
    const access = url.split("#access=")[1];
    assert.equal((await post("redeem", { token: access + "x" })).status, 401);
    const [unverified] = await query("select id from analysis48.diary");
    assert.equal((await rpc("read", { id: unverified.id })).error, "expired");
    const adminAnalysis = (query, token = "admin") => fetch(base + "/api/admin/marketing/analysis" + query, {
      headers: { Authorization: "Bearer " + token },
    });
    assert.equal((await adminAnalysis("?id=" + unverified.id)).status, 404);
    assert.deepEqual((await (await adminAnalysis("?page=1")).json()).data.rows, []);
    assert.equal((await adminAnalysis("?page=0")).status, 400);
    assert.equal((await adminAnalysis("?id=invalid")).status, 400);
    await page.goto(url);
    await click("Open my diary");
    await text("Let's personalise your assessment");
    assert.equal((await post("redeem", { token: access })).status, 401);
    const sessionUrl = base + "/api/analysis?session=1";
    assert.deepEqual(await (await fetch(sessionUrl)).json(), { active: false });
    assert.deepEqual(await (await page.request.get(sessionUrl)).json(), { active: true });
    const cookie = (await page.context().cookies()).find((c) => c.name === "eppt_analysis48");
    assert.ok(cookie.httpOnly && cookie.sameSite === "Lax");
    const device = (await page.context().cookies()).find(c => c.name === "eppt_analysis48_device");
    assert.ok(device?.httpOnly && device.sameSite === "Lax" && device.expires > cookie.expires);
    const grant = device.name + "=" + device.value;
    const resume = { resume: true, email: " Diary@EXAMPLE.test ", consent: true };
    assert.equal((await fetch(base + "/api/analysis", {headers:{cookie:grant}})).status, 401);
    assert.equal((await post("transcribe", {}, grant)).status, 401);
    assert.deepEqual(await (await post("access", resume, grant + "x")).json(), { ok: true });
    const expired = device.value.split(".")[0]+"."+(Date.now()-5000);
    const proof = createHmac("sha256", key).update("eppt48/v1/device/"+expired).digest("base64url");
    assert.deepEqual(await (await post("access", resume, device.name+"="+expired+"."+proof)).json(), { ok: true });
    // Pre-release credentials used three fields. They must survive an upgrade.
    const legacyBody = device.value.split(".").slice(0,2).join(".");
    const legacyProof = createHmac("sha256", key).update("eppt48/v1/device/"+legacyBody).digest("base64url");
    const legacy = device.name+"="+legacyBody+"."+legacyProof;
    assert.deepEqual(await (await post("access", resume, legacy)).json(), {ok:true,resumed:true});
    // The iPhone's last successful sign-in before the upgrade issued only
    // a seven-day session. A same-origin landing visit can upgrade it.
    const oldSessionBody = cookie.value.split(".").slice(0, 2).join(".");
    const oldSessionProof = createHmac("sha256", key).update("eppt48/v1/diary/" + oldSessionBody).digest("base64url");
    const oldSession = cookie.name + "=" + oldSessionBody + "." + oldSessionProof;
    const landing = await fetch(sessionUrl, {headers:{cookie:oldSession, "sec-fetch-site":"same-origin"}});
    assert.deepEqual(await landing.json(), {active:true});
    const savedGrant = landing.headers.get("set-cookie").split(";")[0];
    assert.ok(savedGrant.startsWith(device.name + "="));
    assert.equal(savedGrant.split(".")[1], device.value.split(".")[1]);
    assert.deepEqual(await (await post("access", resume, savedGrant)).json(), { ok:true, resumed:true });
    const oldPage = await post("logout", {}, oldSession + "; " + savedGrant);
    assert.equal(oldPage.status, 409);
    assert.equal(oldPage.headers.get("set-cookie"), null);
    assert.equal((await post("exit", {}, oldSession + "; " + savedGrant)).status, 200);
    assert.deepEqual(await (await post("access", resume, oldSession + "; " + savedGrant)).json(), {ok:true,resumed:true});
    assert.deepEqual(await (await post("access", resume, oldSession)).json(), {ok:true});
    assert.equal((await post("forget", {}, legacy)).status, 200);
    assert.deepEqual(await (await post("access", resume, savedGrant)).json(), {ok:true});
    console.log("PASS session-only landing upgrade, stale logout blocked, exit and explicit forget separated");
    assert.deepEqual(await (await post("access", resume, legacy)).json(), {ok:true});
    const auth = cookie.name + "=" + cookie.value;
    scopes.set(
      auth,
      (await (await fetch(base + "/api/analysis", { headers: { cookie: auth } })).json()).scope,
    );
    for (const credential of [auth, grant]) {
      const renewed = await post("access", resume, credential);
      assert.deepEqual(await renewed.json(), { ok: true, resumed: true });
      assert.ok(renewed.headers.get("set-cookie").includes("eppt_analysis48_device="));
    }
    assert.equal(emails.length, 1);
    console.log("PASS active and device-only credential exchange, expiry, tampering and session separation");
    const session = "00000000-0000-4000-8000-000000000009." + Math.floor(Date.now() / 1000 + 3600);
    await page.context().addCookies([{
      name: "eppt_marketing_session",
      url: base,
      value: session + "." + createHmac("sha256", key).update("eppt-marketing-v1:" + session).digest("hex"),
    }]);
    for (
      const [k, v] of Object.entries({
        name: "Avery Test",
        weightKg: "74",
        age: "38",
        heightCm: "175",
      })
    ) await field(k).fill(v);
    for (
      const [k, v] of Object.entries({
        goal: "muscle-gain",
        sex: "female",
        dailyActivity: "lightly_active",
        sessionsPerWeek: "3",
      })
    ) await page.locator(`input[name="${k}"][value="${v}"]`).check();
    for (const k of ["consent", "newsletter"]) await field(k).check();
    await field("age").fill("17");
    await click("Start my 48-hour diary");
    await page.getByText(/Enter an age from 18/).waitFor();
    await field("age").fill("38");
    await click("Start my 48-hour diary");
    await text("Avery’s diary");
    const [{profile: original}] = await query("select profile from analysis48.diary");
    assert.equal(original.start,new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Dubai"}).format(new Date()));
    assert.ok(!("dietType" in original || "intensity" in original || "sessionDuration" in original || "measure" in original));
    await page.getByRole("button", {name:/Day 2/}).click();
    await text("Day 2 diary");
    await text("Complete both days now using your recent nutrition and training, or log your meals and workouts as you go.");
    await button("Log Food").waitFor();
    assert.equal((await post("complete", { revision: 1, day: 1, done: true }, auth)).status, 400);
    assert.equal((await post("complete", { revision: 1, day: 2, done: true }, auth)).status, 400);
    await pic("day2-immediate-mobile");
    await page.getByRole("button", {name:/Day 1/}).click();
    await text("Day 1 diary");
    assert.equal((await query('select count(*) n from public."User"'))[0].n, "0");
    assert.deepEqual(await query("select name,is_active from public.email_list_signup"), [{
      name: "Original",
      is_active: false,
    }]);
    assert.equal(
      (await query("select * from marketing_attribution.registrations"))[0].session,
      session.split(".")[0],
    );
    assert.equal((await post("submit", { revision: 1, confirm: true }, auth)).status, 400);
    await click("Log Food");
    await page.getByRole("button",{name:/Search Food/}).click();
    await fill("Find a food", "oats");
    await click("Search");
    await page.getByText("Rolled oats").click();
    await page.getByRole("button",{name:/Rolled oats/}).click();
    await click("Increase quantity");
    assert.equal(await page.getByLabel("Weight (g)").inputValue(),"62.5");
    await fill("Weight (g)", "100");
    assert.equal(await page.getByLabel("Calories (kcal)").inputValue(), "380");
    await pic("review");
    await click("Log Food");
    await text("380");
    await click("Edit");
    await page.getByRole("button",{name:/Rolled oats/}).click();
    await fill("Weight (g)", "75");
    await click("Log Food");
    await text("285");
    assert.equal((await post("complete", { revision: 1, day: 0, done: true }, auth)).status, 409);
    await page.reload();
    await text("285");
    // Simulate a later day with the short session missing. Keep only the valid device grant.
    await query("update analysis48.diary set created=now()-interval '1 day' where id=$1", [unverified.id]);
    const returning = await browser.newPage({ viewport: { width: 390, height: 850 } });
    await returning.route("**/*", r => new URL(r.request().url()).origin === base ? r.continue() : r.abort());
    await returning.context().addCookies([device]);
    await returning.goto(base + "/48-hour-analysis");
    await returning.getByRole("button", {name:"Resume My Diary",pressed:true}).waitFor();
    await returning.getByLabel("Email address").fill("DIARY@example.test");
    await returning.getByRole("button", {name:"Resume My Diary"}).last().click();
    await returning.getByText("285", {exact:true}).first().waitFor();
    assert.equal(emails.length, 1);
    assert.equal((await query("select count(*) n from marketing_attribution.registrations"))[0].n, "1");
    const beforeExit = await returning.context().cookies();
    const signedIn = beforeExit.find(c => c.name === cookie.name);
    const copy = signedIn.name + "=" + signedIn.value;
    const originalEntries = (await (await returning.request.get(base+"/api/analysis")).json()).entries;
    await returning.getByRole("button", {name:"Exit Diary"}).click();
    await returning.waitForURL(base+"/48-hour-analysis");
    await returning.getByRole("button",{name:"Resume My Diary",pressed:true}).waitFor();
    const afterExit = await returning.context().cookies();
    assert.ok(!afterExit.some(c => c.name === cookie.name));
    assert.deepEqual(afterExit.find(c => c.name === device.name), beforeExit.find(c => c.name === device.name));
    assert.equal((await returning.request.get(base + "/api/analysis")).status(), 401);
    assert.equal((await fetch(base + "/api/analysis", {headers:{cookie:copy}})).status, 401);
    assert.equal(await returning.getByText("Continue Your Diary").count(), 0);
    await returning.getByLabel("Email address").fill("diary@example.test");
    await returning.getByRole("button", {name:"Resume My Diary"}).last().click();
    await returning.getByText("285", {exact:true}).first().waitFor();
    assert.deepEqual((await (await returning.request.get(base+"/api/analysis")).json()).entries, originalEntries);
    assert.equal(emails.length, 1);
    console.log("PASS Exit Diary drops and revokes session, preserves device, resume opens exact entries without mail");
    await returning.close();
    await query("update analysis48.diary set created=now()-interval '8 days' where id=$1", [unverified.id]);
    const late = await post("access", resume, grant);
    assert.deepEqual(await late.json(), { ok: true, resumed: true });
    const expiryHeader = late.headers.getSetCookie().find(x => x.startsWith(device.name + "="));
    const maxAge = (Date.parse(expiryHeader.match(/Expires=([^;]+)/i)[1]) - Date.now()) / 1000;
    assert.ok(maxAge <= 22*86400 && maxAge > 21*86400);
    assert.equal(emails.length, 1);
    console.log("PASS isolated next-day return and day-eight resume never extend retention");
    console.log("PASS device-only resume with saved food, no email and one registration");
    console.log(
      "PASS email, link replay, consent, suppression, date and version checks, portion scaling, edit and resume",
    );
    await click("Log Food");
    await page.getByRole("button",{name:/Tell Me Your Meal/}).click();
    const audio = Buffer.alloc(32000, 20).toString("base64");
    assert.equal((await post("transcribe", { audio })).status, 401);
    assert.equal((await post("transcribe", { audio }, auth, "https://other.invalid")).status, 403);
    assert.equal((await post("transcribe", { audio, scope: "wrong" }, auth)).status, 409);
    for (const invalid of ["bad", Buffer.alloc(32000).toString("base64"), "A".repeat(2560004)]) {
      assert.equal((await post("transcribe", { audio: invalid }, auth)).status, 400);
    }
    const draft = page.getByLabel("Describe your meal");
    await fill("Describe your meal", "breakfast");
    await page.evaluate(() => {
      window.realSocket = window.WebSocket;
      window.WebSocket = class {
        constructor(){ setTimeout(()=>this.onopen(), 0); }
        send(frame){
          if(typeof frame === "string" && frame !== "stop") this.onmessage({data:'{"ready":true}'});
          else if (frame === "stop") this.onmessage({data:'{"final":"two eggs"}'});
          else if(!this.sent) { this.sent=true;this.onmessage({data:'{"partial":"two"}'}); }
        }
        close(){}
      };
    });
    await click("Start Listening");
    await page.waitForFunction(()=>document.querySelector("textarea").value==="breakfast two");
    assert.ok(await button("Analyze Meal").isDisabled());
    await click("Stop Listening");
    assert.equal(await draft.inputValue(), "breakfast two eggs");
    await click("Start Listening");
    await page.waitForFunction(()=>document.querySelector("textarea").value==="breakfast two eggs two");
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide")));
    assert.equal(await draft.inputValue(),"breakfast two eggs");
    await page.evaluate(()=>{window.WebSocket=undefined;});
    await fill("Describe your meal", "breakfast");
    console.log("PASS progressive draft while listening, final replacement and rollback on repeated recording interruption");
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", "NotAllowedError"));
    });
    await click("Start Listening");
    await page.getByText(/Microphone access was blocked/).waitFor();
    assert.equal(await draft.inputValue(), "breakfast");
    await page.evaluate(() => { delete navigator.mediaDevices.getUserMedia; });
    const transcription = "**/api/analysis?action=transcribe";
    await page.route(transcription, route => route.fulfill({ status: 502, json: { error: "Transcription failed. Try again." } }), { times: 1 });
    await click("Start Listening");
    await click("Stop Listening");
    await page.getByText(/Transcription failed/).waitFor();
    assert.equal(await draft.inputValue(), "breakfast");
    await page.route(transcription, route => route.abort(), { times: 1 });
    await click("Start Listening");
    await click("Stop Listening");
    await page.getByText(/Connection lost/).waitFor();
    assert.equal(await draft.inputValue(), "breakfast");
    console.log("PASS permission denial recovery, transcription and connection failure preserve existing draft");
    await click("Start Listening");
    await button("Stop Listening").waitFor();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
    await page.getByText(/Recording interrupted/).waitFor();
    assert.equal(await draft.inputValue(), "breakfast");
    await click("Start Listening");
    await button("Stop Listening").waitFor();
    await pause(1600);
    await click("Stop Listening");
    await page.waitForFunction(() => document.querySelector("textarea").value === "breakfast two eggs");
    assert.equal((await rpc("read", { id: unverified.id })).entries.length, 1);
    await fill("Describe your meal", "two eggs");
    console.log("PASS isolated real audio capture with fake Chrome mic, mocked provider, scope, duration, silence, interruption, retry and editable draft");
    await click("Analyze Meal");
    await click("Log Food");
    await text("431");
    await page.evaluate(() => {
      // Force the browser recognition fallback for devices without Web Audio capture.
      window.AudioWorkletNode = undefined;
      window.SpeechRecognition = class {
        start() {
          this.onresult({ results: [[{ transcript: "Three sets of eight squats" }]] });
          this.onend();
        }
        abort() {}
        stop() {}
      };
    });
    await click("Log Workout");
    await page.getByRole("button",{name:/Tell Me Your Workout/}).click();
    const workout = page.getByLabel("Describe your workout");
    await workout.fill("retained");
    for (const [code, message] of [
      ["no-speech", /No speech/], ["audio-capture", /Microphone unavailable/],
      ["network", /Connection lost/], ["not-allowed", /blocked speech recognition/],
      ["service-not-allowed", /blocked speech recognition/], ["aborted", /Recording interrupted/],
    ]) {
      await page.evaluate(code => {
        window.normal ||= window.SpeechRecognition;
        window.SpeechRecognition = class {
          start() { this.onerror({error:code}); this.onend(); }
          abort() {}
        };
      }, code);
      await click("Speak Workout");
      await page.getByText(message).waitFor();
      assert.equal(await workout.inputValue(), "retained");
    }
    await page.evaluate(() => {
      window.SpeechRecognition = undefined;
      window.webkitSpeechRecognition = undefined;
    });
    await click("Speak Workout");
    await page.getByText(/Voice input isn’t available/).waitFor();
    await page.evaluate(() => { window.webkitSpeechRecognition = window.normal; });
    await workout.fill("");
    await click("Speak Workout");
    assert.equal(await page.getByLabel("Describe your workout").inputValue(), "Three sets of eight squats");
    await click("Analyze Workout");
    assert.match(await field("details").inputValue(), /3 sets/);
    await click("Change exercise");
    await fill("Exercise and results","Squat · 3 sets × 8 reps · 40 kg");
    await click("Done");
    await text("3 sets × 8 reps · 40 kg");
    await fill("Duration (min)", 35);
    await page.locator('input[name=rpe][value="7"]').check();
    await click("Save Workout");
    await page.getByRole("heading", { name: /Barbell/ }).waitFor();
    await button("Edit").last().click();
    await fill("Duration (min)", 45);
    await click("Save Workout");
    await page.getByText(/45 min · Effort/).waitFor();
    await button("Delete").last().click();
    await click("Confirm deletion");
    await button("Confirm deletion").waitFor({ state: "hidden" });
    await click("Log Workout");
    await page.getByRole("button", { name: /Manual Entry/ }).click();
    await fill("Workout or activity", "Evening cycle");
    await fill("Duration (min)", 20);
    await page.locator('input[name=rpe][value="4"]').check();
    await click("Save Workout");
    await text("Evening cycle");
    await click("Finish day 1");
    await page.getByRole("button", { name: /Day 2/, pressed: true }).waitFor();
    const jpg = await sharp({
      create: { width: 40, height: 40, channels: 3, background: "#2266ff" },
    }).jpeg().toBuffer();
    async function photo(kind) {
      await click(kind==="food"?"Log Food":"Log Workout");
      await page.getByRole("button",{name:kind==="food"?/Take Food Photo/:/Take Picture/}).click();
      await page.getByLabel("Upload image").setInputFiles({
        name: "synthetic.jpg",
        mimeType: "image/jpeg",
        buffer: jpg,
      });
      if(kind==="workout") await click("Analyze Workout");
    }
    await photo("food");
    await click("Log Food");
    await text("146");
    await photo("workout");
    await fill("Start time", "07:00");
    assert.match(await field("details").inputValue(), /3 sets/);
    await fill("Duration (min)", 46);
    await page.locator('input[name=rpe][value="8"]').check();
    await click("Save Workout");
    await page.getByText(/46 min · Effort/).waitFor();
    await click("Log Food");
    await page.getByRole("button",{name:/Manual Entry/}).click();
    await fill("Time", "09:00");
    await fill("Food name", "Apple");
    await fill("Portion", "1 medium");
    for (const [label, value] of [["Protein (g)", 0], ["Carbs (g)", 25], ["Fat (g)", 0], ["Fibre (g)", 4]]) {
      await fill(label, value);
    }
    await click("Log Food");
    await text("238");
    await click("Log Food");
    await page.getByRole("button",{name:/Search Food/}).click();
    await fill("Find a food", "edamame");
    await click("Search");
    await click("Estimate other portions with AI");
    await page.getByText("Edamame").click();
    await click("Log Food");
    await text("384");
    await click("Log Workout");
    await page.getByRole("button",{name:/Manual Entry/}).click();
    await fill("Workout or activity", "Walk");
    await fill("Duration (min)", 10);
    await page.locator('input[name=rpe][value="3"]').check();
    await click("Save Workout");
    await page.getByText(/10 min · Effort/).waitFor();
    await pic("day2");
    const [stored] = await query("select * from analysis48.diary");
    assert.equal(stored.ai, 6);
    for (const day of [0, 1]) {
      for (const kind of ["food", "exercise"]) {
        assert.ok(stored.entries.some(entry => entry.day === day && entry.kind === kind));
      }
    }
    assert.deepEqual(stored.complete, [true, false]);
    assert.equal((await post("submit", {revision: stored.revision, confirm: true}, auth)).status, 400);
    assert.doesNotMatch(JSON.stringify(stored), /base64|image_url|transcript/);
    await click("Finish day 2");
    await click("Reopen day 2");
    await click("Finish day 2");
    await click("Submit both days →");
    await click("Confirm submission");
    await text("Avery, your two-day review");
    await text("Three Ways to Work With Us");
    await text("Executive summary");
    await page.getByRole("table", { name: "Daily nutrition and averages" }).waitFor();
    await page.getByRole("table", { name: "Recorded exercise" }).waitFor();
    const [reviewed] = await query("select report,report_ai,ai from analysis48.diary");
    assert.equal(reviewed.report_ai, true);
    assert.deepEqual(reviewed.report.dates, ["Day 1", "Day 2"]);
    assert.deepEqual(reviewed.report.activity.map(w => w.day).sort(), [0, 1, 1]);
    assert.equal(reviewed.ai, 6);
    assert.match(reviewed.report.sections[0].body, /muscle gain, use Rolled oats \(75 g\)/);
    assert.doesNotMatch(JSON.stringify(reviewed.report), /\[\[/);
    assert.equal(reviewed.report.nutrients[0].average, 407.5);
    assert.equal(reviewed.report.actions.length, 3);
    await pic("report");
    for (let i = 0; emails.length < 3 && i < 50; i++) await pause(100);
    assert.equal(emails.length, 3);
    assert.match(emails[1].subject, /received/);
    const confirmation = emails[1].html;
    assert.match(confirmation, /within 24 hours/);
    assert.ok(confirmation.includes(base + "/elite-pocket-pt-email-logo.png"));
    assert.doesNotMatch(confirmation, /#access=|diary@example\.test|<script|<form|<svg/i);
    const confirmationUrl = confirmation.match(/href="([^"]+)"/)[1];
    assert.equal(confirmationUrl, base + "/48-hour-analysis/diary");
    assert.doesNotMatch(emails[2].html, /<script|<svg/);
    assert.ok(emails[2].html.indexOf("What to try next") < emails[2].html.indexOf("VIP Coaching"));
    for (
      const word of [
        "Daily nutrition and averages",
        "Energy intake",
        "Macronutrients",
        "Recorded exercise",
        reviewed.report.actions[2],
        "Barbell strength",
        "Your first recorded meal after that session",
        "Your recorded daily average",
        reviewed.report.sections[0].body,
        reviewed.report.actions[0],
        "407.5 kcal",
        "VIP Coaching",
        "App Membership",
        "Transformation",
        "What to try next",
      ]
    ) assert.ok(emails[2].html.includes(word), word);
    assert.equal((await post("submit", { revision: stored.revision + 3, confirm: true }, auth)).status, 409);
    assert.equal(
      (await post("analyze", { kind: "food", method: "search", value: "oats" }, auth)).status,
      409,
    );
    assert.equal((await query("select count(*) n from analysis48.mail where kind='report'"))[0].n, "1");
    console.log("PASS immediate two-day logging, empty and unfinished day rejection, separate exercise data and single report");
    console.log(
      "PASS mocked voice, photo, food search fallback, manual entry, workout corrections, deletion, confirmation and full report",
    );
    const report = emails[2],
      payload = JSON.stringify({
        type: "email.delivered",
        created_at: new Date().toISOString(),
        data: {
          email_id: report.id,
          to: [report.to],
          tags: Object.fromEntries(report.tags.map((t) => [t.name, t.value])),
        },
      });
    const ts = String(Math.floor(Date.now() / 1000)), msg = "fixture-delivery";
    const sig = createHmac("sha256", webhook).update(msg + "." + ts + "." + payload).digest("base64");
    const event = (sign) =>
      fetch(base + "/api/analysis/resend-webhook", {
        method: "POST",
        headers: { "svix-id": msg, "svix-timestamp": ts, "svix-signature": "v1," + sign },
        body: payload,
      });
    assert.equal((await event("invalid")).status, 400);
    const delivery = async () => (await (await adminAnalysis("?page=1")).json()).data.rows[0].delivery;
    assert.equal(await delivery(), "Accepted");
    assert.equal((await event(sig)).status, 204);
    assert.equal((await event(sig)).status, 204);
    assert.equal(await delivery(), "Delivered");
    await db.query(
      "insert into public.\"User\" values(gen_random_uuid(),'diary@example.test'); insert into marketing_attribution.commercial_conversions select id,now(),false,'first_observed_purchase','not_refunded' from public.\"User\"",
    );
    const metrics = await fetch(base + "/api/admin/marketing/analysis", {
      headers: { Authorization: "Bearer admin" },
    });
    assert.deepEqual((await metrics.json()).data, {
      registrations: 1,
      completed: 1,
      accepted: 1,
      delivered: 1,
      failed: 0,
      converted: 1,
    });
    for (const suffix of ["?page=1", "?id=" + stored.id]) {
      assert.equal((await fetch(base + "/api/admin/marketing/analysis" + suffix, { headers: { cookie: auth } })).status, 401);
      assert.equal((await adminAnalysis(suffix, "member")).status, 403);
    }
    const listResponse = await adminAnalysis("?page=1");
    assert.match(listResponse.headers.get("cache-control"), /\bno-store\b/);
    const { rows, more } = (await listResponse.json()).data;
    assert.equal(more, false);
    assert.equal(rows.length, 1);
    assert.deepEqual(Object.keys(rows[0]).sort(), ["complete","delivery","email","id","name","registered","started","submitted"]);
    assert.equal(rows[0].delivery, "Delivered");
    assert.deepEqual(rows[0].complete, [true, true]);
    const detail = await adminAnalysis("?id=" + stored.id);
    assert.match(detail.headers.get("cache-control"), /\bno-store\b/);
    const recordData = (await detail.json()).data;
    assert.deepEqual(recordData.profile, stored.profile);
    assert.deepEqual(recordData.entries, stored.entries);
    assert.deepEqual(recordData.report, reviewed.report);
    assert.deepEqual(Object.keys(recordData).sort(), ["complete","entries","profile","report","submitted"]);
    // A confirmation contains no access credential. A different browser must use
    // its own single-use link, then sees the same diary without registering again.
    const phone = await browser.newPage({ viewport: { width: 375, height: 812 } });
    phone.setDefaultTimeout(6500);
    await phone.route("**/*", r => new URL(r.request().url()).origin === base ? r.continue() : r.abort());
    await phone.goto(confirmationUrl);
    await phone.getByRole("heading", { name: "Your 48-hour assessment starts here" }).waitFor();
    assert.equal((await phone.request.get(base + "/api/analysis")).status(), 401);
    await query("update analysis48.mail set created=now()-interval '2 minutes' where kind='access'");
    await phone.getByLabel("Email address").fill("diary@example.test");
    await phone.getByRole("button", { name: "Resume My Diary" }).click();
    await phone.getByRole("button", { name: "Resume My Diary" }).last().click();
    await phone.getByText("Check your inbox").waitFor();
    await phone.getByText(/This browser needs verification/).waitFor();
    assert.deepEqual(await (await phone.request.get(sessionUrl)).json(), { active: false });
    assert.equal((await phone.request.get(base + "/api/analysis")).status(), 401);
    const replacement = emails.at(-1).html.match(/href="([^"]+)"/)[1];
    assert.ok(replacement !== url && replacement.startsWith(confirmationUrl + "#access="));
    assert.ok(emails.at(-1).html.replace(replacement, url) === accessHtml);
    assert.notEqual(emails.at(-1).subject, emails[0].subject);
    // Reproduce the phone's original red error in the same diary tab. Only
    // the newest unused fragment can be redeemed. A replay must issue nothing.
    await phone.goto(url);
    await phone.getByRole("button", { name: "Open my diary" }).click();
    await phone.getByText(/This single-use link is no longer available/).waitFor();
    assert.equal((await phone.request.get(base + "/api/analysis")).status(), 401);
    const mailAfterReplay = emails.length;
    await phone.goto(replacement);
    await phone.getByText(/to verify this browser/).waitFor();
    await phone.getByRole("button", { name: "Open my diary" }).click();
    await phone.getByRole("heading", { name: "Executive summary" }).waitFor();
    assert.equal(phone.url(), confirmationUrl);
    assert.equal(emails.length,mailAfterReplay);
    console.log("PASS separate email subjects, stale link refused, same-tab replacement opens the saved diary");
    assert.equal((await post("redeem", { token: replacement.split("#access=")[1] })).status, 401);
    assert.equal((await query("select count(*) n from analysis48.diary"))[0].n, "1");
    await click("Exit Diary");
    await page.waitForURL(base + "/48-hour-analysis");
    await page.getByRole("button",{name:"Resume My Diary",pressed:true}).waitFor();
    page.once("dialog", dialog => dialog.dismiss());
    await click("Forget This Device");
    assert.ok((await page.context().cookies()).some(c => c.name === device.name));
    page.once("dialog", dialog => dialog.accept());
    const forget = page.waitForResponse(r => r.url().endsWith("?action=forget"));
    await click("Forget This Device");
    assert.equal((await forget).status(), 200);
    await page.getByRole("button",{name:"Start Your Free Analysis",pressed:true}).waitFor();
    assert.ok(!(await page.context().cookies()).some(c => c.name.startsWith("eppt_analysis48")));
    assert.deepEqual(await (await post("access", resume, grant)).json(), {ok:true});
    assert.equal((await fetch(base+"/api/analysis",{headers:{cookie:auth}})).status,401);
    assert.equal((await phone.request.get(base + "/api/analysis")).status(),200);
    console.log("PASS confirmed Forget blocks previously copied credential, cancellation and separate browser unaffected");
    await page.waitForURL(base + "/48-hour-analysis");
    assert.equal((await phone.request.get(base + "/api/analysis")).status(), 200);
    {
      // Reproduce the iPhone failure: the original browser returns with
      // neither cookie. Only its non-exportable key and public certificate remain.
      const beforeLoss = await (await phone.request.get(base+"/api/analysis")).json();
      const emailCount = emails.length;
      await phone.getByRole("button", { name: "Exit Diary" }).click();
      await phone.waitForURL(base+"/48-hour-analysis");
      await phone.context().clearCookies();
      await phone.goto("about:blank");
      await phone.goto(base+"/48-hour-analysis");
      await phone.getByRole("button",{name:"Resume My Diary",pressed:true}).waitFor();
      const inspectKey = () => phone.evaluate(async () => {
        const db = await new Promise((resolve, reject) => {
          const open = indexedDB.open("eppt-diary-device");
          open.onsuccess = () => resolve(open.result);
          open.onerror = reject;
        });
        const saved = await new Promise((resolve, reject) => {
          const get = db.transaction("authorisation").objectStore("authorisation").get("current");
          get.onsuccess = () => resolve(get.result);
          get.onerror = reject;
        });
        db.close();
        if (!saved) return null;
        return {private:saved.key.type,extractable:saved.key.extractable,certificate:saved.certificate};
      });
      const saved = await inspectKey();
      assert.equal(saved.private,"private");
      assert.equal(saved.extractable,false);
      assert.equal((await phone.request.get(base+"/api/analysis")).status(),401);
      const challenge = await post("challenge");
      const nonceCookie = challenge.headers.get("set-cookie").split(";")[0];
      const fakeProof = {certificate:saved.certificate,signature:"a".repeat(86)};
      assert.equal((await post("access",{...resume,proof:fakeProof},nonceCookie)).status,409);
      await phone.getByLabel("Email address").fill("DIARY@example.test");
      const exchange = phone.waitForRequest(r => r.url().endsWith("?action=access"));
      await phone.getByRole("button", {name:"Resume My Diary"}).last().click();
      const signed = await exchange;
      const payload = signed.postDataJSON();
      const nonce = (await signed.allHeaders()).cookie;
      assert.ok(payload.proof && nonce.includes("eppt_analysis48_challenge="));
      await phone.getByRole("heading", { name:"Executive summary" }).waitFor();
      const afterLoss = await (await phone.request.get(base+"/api/analysis")).json();
      assert.deepEqual(afterLoss.entries,beforeLoss.entries);
      assert.deepEqual(afterLoss.report,beforeLoss.report);
      assert.equal(afterLoss.scope,beforeLoss.scope);
      assert.equal(emails.length,emailCount);
      assert.equal((await post("access",payload,nonceCookie)).status,409);
      assert.equal((await post("access",{...payload,email:"wrong@example.test"},nonce)).status,409);
      assert.equal((await post("forget",{proof:payload.proof},nonce)).status,409);
      assert.deepEqual(await (await post("access",payload,nonce)).json(),{ok:true});
      console.log("PASS non-exportable device key restores diary after losing both cookies, no email, wrong key, replay and changed email rejected");
      const rebound = (await phone.context().cookies()).find(c=>c.name===device.name);
      assert.equal(rebound.value.split(".")[2],saved.certificate.split(".")[1]);
      await phone.context().clearCookies();
      await phone.goto(base+"/48-hour-analysis");
      await phone.getByRole("button",{name:"Resume My Diary",pressed:true}).waitFor();
      phone.once("dialog", dialog=>dialog.accept());
      await phone.getByRole("button",{name:"Forget This Device"}).click();
      await phone.getByRole("button",{name:"Start Your Free Analysis",pressed:true}).waitFor();
      assert.equal(await inspectKey(),null);
      assert.deepEqual(await (await post("access",resume,device.name+"="+rebound.value)).json(),{ok:true});
      assert.equal((await query("select count(*) n from analysis48.diary"))[0].n, "1");
      console.log("PASS Forget with both cookies absent erases browser key and revokes the matching device");
    }
    await phone.close();
    console.log("PASS private confirmation, replacement link, independent device sessions and replay protection");
    assert.equal((await page.request.get(base + "/api/analysis")).status(), 401);
    // Render the real Lead Magnets page with a synthetic admin session. Mock only
    // the browser's role lookup and unrelated reports, retaining the real new API.
    await page.addInitScript(() => {
      localStorage.setItem(
        "sb-synthetic-auth-token",
        JSON.stringify({
          access_token: "admin",
          refresh_token: "fixture",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: "00000000-0000-4000-8000-000000000001", email: "admin@example.test" },
        }),
      );
    });
    await page.route(
      "https://synthetic.invalid/rest/v1/User**",
      (route) => route.fulfill({ json: { role: "admin" } }),
    );
    await page.route(
      "**/api/admin/**",
      (route) =>
        new URL(route.request().url()).pathname === "/api/admin/marketing/analysis"
          ? route.continue()
          : route.fulfill({ status: 503, json: {} }),
    );
    await page.goto(base + "/admin/lead-magnets/analysis");
    await text("Matched purchases");
    const card = page.locator("section").filter({
      has: page.getByRole("heading", { name: "48-hour analysis", exact: true }),
    }).last();
    assert.deepEqual(await card.locator("dd").allTextContents(), ["1", "1", "1", "1", "0", "1"]);
    const participant = button("View assessment for Avery Test");
    await participant.waitFor();
    assert.match(await card.innerText(), /diary@example.test/);
    assert.match(await card.innerText(), /2 of 2 complete/);
    assert.match(await card.innerText(), /Delivered/);
    assert.doesNotMatch(await card.innerText(), /Rolled oats|Eggs|Executive summary/);
    for (const width of [390, 768, 1360]) {
      await page.setViewportSize({ width, height: 900 });
      await card.screenshot({ path: out + "/participants-" + width + ".jpg" });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
      await participant.click();
      const dialog = page.getByRole("dialog", { name: "Avery Test" });
      await dialog.getByText("74 kg").waitFor();
      await dialog.getByText("Muscle Gain").waitFor();
      await click("Food diary");
      await dialog.getByText(/Rolled oats/).first().waitFor();
      assert.match(await dialog.innerText(), /384 kcal/);
      await click("Exercise diary");
      await dialog.getByText(/10 min · Effort 3\/10/).waitFor();
      assert.match(await dialog.innerText(), /Walk/);
      await click("Report");
      await dialog.getByRole("heading", { name: "Executive summary" }).waitFor();
      assert.ok((await dialog.innerText()).includes(reviewed.report.actions[2]));
      assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 2));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
    }
    assert.equal(emails.length, 4);
    console.log("PASS admin-only list, profile, food, exercise and saved report at desktop and mobile widths");
    await db.query("update marketing_attribution.commercial_conversions set refund_status='refunded'");
    assert.equal((await rpc("metrics")).converted, 0);
    failNext = true;
    await post("access", { email: "second@example.test", consent: true });
    await query("update analysis48.mail set due=now() where accepted is null");
    assert.deepEqual(await query(job.command), [{ http_post: "1" }]);
    const runWorker = async () => (await (await fetch(base + "/api/analysis/worker", {
      method: "POST",
      headers: { Authorization: "Bearer " + worker },
    })).json()).sent;
    assert.equal(await runWorker(), 1);
    assert.deepEqual(await query(job.command), []);
    const other = emails.at(-1).html.split("#access=")[1].split('"')[0];
    const second = await post("redeem", { token: other });
    const different = second.headers.get("set-cookie").split(";")[0];
    const secondState = await (await fetch(base + "/api/analysis", { headers: { cookie: different } }))
      .json();
    assert.deepEqual(secondState.entries, []);
    assert.equal(secondState.profile, null);
    scopes.set(different, secondState.scope);
    assert.equal(
      (await post("register", { revision: 0, scope: scopes.get(auth), profile: stored.profile }, different))
        .status,
      409,
    );
    assert.equal(
      (await post(
        "register",
        { revision: 0, profile: { ...stored.profile, start: "2999-01-01" } },
        different,
      )).status,
      400,
    );
    assert.equal(
      (await post("register", { revision: 0, profile: { ...stored.profile, consent: false } }, different))
        .status,
      400,
    );
    const currentFields={...stored.profile};
    delete currentFields.start;
    const registration = await post("register", {
      revision: 0,
      profile: {
        ...currentFields,
        newsletter: false,
        goal: "performance",
      },
    }, different);
    assert.equal(registration.status, 200);
    assert.equal((await query("select count(*) n from public.landing_waitlist"))[0].n, "2");
    assert.equal((await query("select count(*) n from marketing_attribution.registrations"))[0].n, "2");
    assert.equal((await query("select count(*) n from public.email_list_signup"))[0].n, "1");
    const [otherDiary] = await query("select id from analysis48.diary where email='second@example.test'");
    const pending = (await (await adminAnalysis("?page=1")).json()).data.rows[0];
    assert.equal(pending.id, otherDiary.id);
    assert.equal(pending.started, false);
    assert.equal(pending.submitted, null);
    assert.equal(pending.delivery, "Not queued");
    assert.equal((await (await adminAnalysis("?id=" + otherDiary.id)).json()).data.report, null);
    assert.equal((await rpc("ai", { id: otherDiary.id, cap: 6 })).error, "limit");
    const limits = await Promise.all(
      Array.from({ length: 18 }, () => rpc("ai", { id: otherDiary.id, cap: 120 })),
    );
    assert.equal(limits.filter((x) => x.error === "limit").length, 2);
    assert.equal((await rpc("read", { id: otherDiary.id })).remaining, 0);
    assert.equal((await query("select public.website_analysis_device_v1($1,$2) expiry",[otherDiary.id,"diary@example.test"]))[0].expiry,null);
    // Begin on day two. Leave the site and recover an unfinished rest day in a new browser.
    const meals = stored.entries.filter(e => e.kind === "food").map(e => ({ ...e, id: randomUUID() }));
    const first = meals.find(e => e.day === 1 && e.source === "manual");
    first.mealName = "Rest day snack";
    const initial = await post("save", { revision: 1, day: 1, entry: first }, different);
    assert.equal(initial.status, 200);
    const saved = await initial.json();
    assert.deepEqual(saved.entries, [first]);
    const wrongDay = { ...first, day: 0 };
    assert.equal((await post("save", { revision: saved.revision, day: 0, entry: wrongDay }, different)).status, 400);
    // Only advance the isolated mail resend cooldown. Do not change either diary's dates.
    await query("update analysis48.mail set created=now()-interval '2 minutes' where kind='access' and diary_id=$1", [otherDiary.id]);
    await post("access", { email: " SECOND@example.test ", consent: true });
    assert.equal((await query("select count(*) n from analysis48.diary"))[0].n, "2");
    const resumeUrl = emails.at(-1).html.match(/href="([^"]+)"/)[1];
    const desktop = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    desktop.setDefaultTimeout(7000);
    await desktop.route("**/*", r => new URL(r.request().url()).origin === base ? r.continue() : r.abort());
    await desktop.goto(resumeUrl);
    await desktop.getByRole("button", { name: "Open my diary" }).click();
    await desktop.getByRole("button", { name: /Day 2/ }).click();
    await desktop.getByText(first.mealName).waitFor();
    await desktop.getByRole("button", { name: "Edit", exact: true }).click();
    await desktop.getByLabel("Meal Name").fill("Edited rest day snack");
    await desktop.getByRole("button", { name: "Log Food", exact: true }).click();
    await desktop.getByText("Edited rest day snack").waitFor();
    await desktop.screenshot({ path: out + "/resumed-desktop.jpg", fullPage: true });
    assert.ok(await desktop.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
    await desktop.close();
    let ready = await (await fetch(base + "/api/analysis", { headers: { cookie: different } })).json();
    assert.equal(ready.entries[0].mealName, "Edited rest day snack");
    for (const entry of meals.filter(e => e !== first)) {
      const res = await post("save", { revision: ready.revision, day: entry.day, entry }, different);
      assert.equal(res.status, 200);
      ready = await res.json();
    }
    for (const day of [1, 0]) {
      const res = await post("complete", { revision: ready.revision, day, done: true }, different);
      assert.equal(res.status, 200);
      ready = await res.json();
    }
    assert.deepEqual(ready.complete, [true, true]);
    assert.equal(ready.report, null);
    assert.equal((await post("submit", { revision: ready.revision, confirm: false }, different)).status, 400);
    failNext = true; // Simulate a transient confirmation failure in the isolated mail provider.
    const fallback = await post("submit", { revision: ready.revision, confirm: true }, different);
    assert.equal(fallback.status, 200);
    const safe = (await fallback.json()).report;
    assert.doesNotMatch(JSON.stringify(safe), /1200 kcal|Cut your calories|What stands out/);
    assert.ok(safe.sections.some((s) => s.body.includes("407.5 kcal")));
    const [record] = await query("select report_ai,report from analysis48.diary where id=$1", [
      otherDiary.id,
    ]);
    assert.equal(record.report_ai, true);
    assert.deepEqual(safe, record.report);
    assert.deepEqual(safe.activity, []);
    // Fast-forward only the isolated retry queue and exercise the real worker.
    await query("update analysis48.mail set due=now() where diary_id=$1 and accepted is null", [otherDiary.id]);
    assert.equal(await runWorker(), 2);
    assert.equal(await runWorker(), 0);
    assert.equal(emails.filter(m => m.to === "second@example.test" && m.subject === report.subject).length, 1);
    console.log("PASS isolated retry worker recovered confirmation and report in order, no duplicate on rerun");
    assert.deepEqual((await rpc("read", { id: stored.id })).report, reviewed.report);
    console.log("PASS progressive logging, cross-device secure recovery, edits, day two first, rest days, explicit submission and participant isolation");
    console.log("PASS grounded AI report, fixed totals, shared cap and fallback on invented figures");
    await query("update analysis48.diary set created=now()-interval '31 days' where id=$1", [otherDiary.id]);
    assert.equal((await adminAnalysis("?id=" + otherDiary.id)).status, 404);
    assert.equal((await query("select public.website_analysis_device_v1($1,null) expiry",[otherDiary.id]))[0].expiry,null);
    await rpc("cleanup");
    await query("update analysis48.mail set delivered=null,accepted=null where kind='report'");
    assert.equal(await delivery(), "Pending");
    await query("update analysis48.mail set failed=true where kind='report'");
    assert.equal(await delivery(), "Failed");
    assert.equal((await rpc("read", { id: otherDiary.id })).error, "expired");
    await query("insert into analysis48.diary(email,verified,registered,profile) select 'guest'||n||'@example.test',now(),now(),jsonb_build_object('name','Guest '||n) from generate_series(1,25) n");
    const firstPage = (await (await adminAnalysis("?page=1")).json()).data;
    assert.equal(firstPage.rows.length, 25);
    assert.equal(firstPage.more, true);
    const lastPage = (await (await adminAnalysis("?page=2")).json()).data;
    assert.deepEqual(lastPage.rows.map(row => row.id), [stored.id]);
    assert.equal(lastPage.more, false);
    assert.deepEqual(failures, []);
    console.log(
      "PASS signed delivery, aggregate admin metrics, refunds, retry, guest isolation, concurrent AI cap and retention",
    );
  } catch (e) {
    await page.screenshot({ path: out + "/failure.jpg" });
    console.error((await page.locator("body").innerText()).slice(-600), failures);
    throw e;
  }
}
run().catch((e) => {
  console.error(
    e.message.split("access=")[0],
    e.stack?.split("\n").filter((s) => s.includes("journey.mjs")).join("\n"),
  );
  process.exitCode = 1;
}).finally(async () => {
  await browser?.close();
  app?.kill("SIGTERM");
  api?.close();
  await db?.end();
  if (started) bin("pg_ctl", "-D", dir + "/pg", "-m", "fast", "-w", "stop");
  if (dir.startsWith("/private/tmp/analysis48-")) fs.rmSync(dir, { recursive: true, force: true });
});
