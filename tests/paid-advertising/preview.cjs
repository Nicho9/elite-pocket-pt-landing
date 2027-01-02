// Run via the backend's disposable database runner. No live credentials or network services.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { Client } = require("pg");
const test = process.argv.includes("--test");
const origin = "http://127.0.0.1:4194", api = "/api/admin/marketing/advertising";
const id = "11111111-1111-4111-8111-111111111111";
const runtime = path.join(
  process.env.HOME,
  ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright",
);
const { chromium } = require(fs.existsSync(runtime) ? runtime : "playwright");
const db = new Client();
let backend, app, browser, fail = false, deny = false, slow = false;
const seen = [];
async function run() {
  assert.match(process.env.PGHOST ?? "", /^\/private\/tmp\/eppt-meta-[a-z0-9_-]+$/);
  assert.equal(process.env.PGPORT, "55828");
  await db.connect();
  await db.query(fs.readFileSync(path.join(__dirname, "fixture.sql"), "utf8"));
  await db.query("SET ROLE service_role");
  backend = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const respond = (body, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const auth = req.headers.authorization;
    if (url.pathname === "/auth/v1/user" && ["Bearer demo-admin", "Bearer demo-reader"].includes(auth)) {
      return respond({ id });
    }
    if (url.pathname === "/rest/v1/User") {
      return respond({ role: !deny && auth === "Bearer demo-admin" ? "admin" : "member" });
    }
    if (
      url.pathname !== "/rest/v1/rpc/marketing_paid_report_v1" || req.method !== "POST" ||
      auth !== "Bearer fixture-service"
    ) return respond({}, 403);
    if (fail) return respond({ message: "PRIVATE_FAILURE" }, 503);
    const chunks = [];
    for await (const part of req) chunks.push(part);
    const p = JSON.parse(Buffer.concat(chunks));
    seen.push(p);
    if (slow) await new Promise((resolve) => setTimeout(resolve, 550));
    try {
      const { rows } = await db.query("SELECT public.marketing_paid_report_v1($1,$2,$3,$4,$5,$6) AS result", [
        p.p_period,
        p.p_from,
        p.p_to,
        p.p_campaign,
        p.p_adset,
        p.p_ad,
      ]);
      respond(rows[0].result);
    } catch (e) {
      respond({ code: e.code }, 400);
    }
  });
  backend.listen(0, "127.0.0.1");
  await once(backend, "listening");
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "4194"], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      SB_URL: "http://127.0.0.1:" + backend.address().port,
      SB_ANON_KEY: "fixture-anon",
      SB_SERVICE_ROLE_KEY: "fixture-service",
      NEXT_PUBLIC_SUPABASE_URL: "https://fixture.invalid",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-anon",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((resolve, reject) => {
    app.stdout.on("data", (b) => {
      if (/Ready in/.test(String(b))) resolve();
    });
    app.on("exit", () => reject(Error("Preview failed to start")));
    setTimeout(() => reject(Error("Startup timeout")), 25000).unref();
  });
  const get = (q = "", token = "demo-admin", method = "GET") =>
    fetch(origin + api + q, { headers: token ? { authorization: "Bearer " + token } : {}, method });
  if (test) {
    assert.equal((await get("", "")).status, 401);
    assert.equal((await get("", "demo-reader")).status, 403);
    assert.equal((await get("?account=1")).status, 400);
    assert.equal((await get("?period=7&period=30")).status, 400);
    assert.equal((await get("", "demo-admin", "POST")).status, 405);
    assert.equal(seen.length, 0);
    const res = await get();
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control"), /no-store/);
    const json = await res.json();
    assert.equal(json.groups[0].sources[0].active, 3);
    assert.equal(json.groups[0].entities.length, 9);
    assert.equal(json.groups[0].values.reach, null);
    assert.doesNotMatch(JSON.stringify(json), /fixture-service|PRIVATE|after_cursor|ticket|2595800837450307|measures/);
    console.log("PASS restricted GET, private caching, live local RPC and bounded projection");
  }
  browser = await chromium.launch({
    headless: test,
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 1100 } });
  await ctx.addInitScript((id) => {
    localStorage.setItem(
      "sb-fixture-auth-token",
      JSON.stringify({
        access_token: "demo-admin",
        refresh_token: "fixture-refresh",
        token_type: "bearer",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        expires_in: 3600,
        user: { id, role: "authenticated", email: "synthetic@example.invalid" },
      }),
    );
  }, id);
  await ctx.route("**/*", (route) => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === "https://fixture.invalid" && u.pathname === "/rest/v1/User") {
      return route.fulfill({ json: { role: "admin" } });
    }
    if (u.origin !== origin || req.method() !== "GET") return route.abort();
    if (u.pathname === "/api/marketing/status") {
      return route.fulfill({ json: { consent: "declined", withdrawalPending: false } });
    }
    if (u.pathname.startsWith("/api/") && u.pathname !== api) return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  const go = async () => {
    await page.goto(origin + "/admin/marketing?section=advertising");
    await page.addStyleTag({
      content:
        'body:before{content:"Local preview · Synthetic data";background:#ffedd5;color:#9a3412;text-align:center;font:600 12px/24px system-ui}',
    });
  };
  const panel = page.locator('section[aria-labelledby="paid-title"]');
  const click = async (name) => panel.getByRole("button", { name, exact: true }).click();
  const ready = async () => panel.locator("#paid-breakdown").waitFor();
  await go();
  try {
    await ready();
  } catch (e) {
    console.error((await page.locator("body").innerText()).slice(-650));
    throw e;
  }
  if (!test) {
    console.log("Synthetic local preview. Close the browser when finished.");
    await once(browser, "disconnected");
    return;
  }
  await page.evaluate(() => document.fonts.ready);
  fs.mkdirSync("build/paid", { recursive: true });
  const capture = async (name) => page.screenshot({ path: "build/paid/" + name + ".png", fullPage: true });
  const layout = async () => {
    const over = await panel.evaluate((el) =>
      [document.documentElement, el, ...el.querySelectorAll("*")]
        .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 2 &&
          !(n.clientWidth === 1 && getComputedStyle(n).clipPath === "inset(50%)"))
        .map((n) => n.tagName + " " + n.textContent.slice(0, 22))
    );
    assert.deepEqual(over, []);
  };
  const selected = async (name) =>
    assert.equal(await panel.getByRole("button", { name, exact: true }).getAttribute("aria-pressed"), "true");
  await selected("All Platforms");
  await layout();
  await capture("desktop");
  assert.match(await panel.innerText(), /Not connected to advertising reports/);
  await panel.getByRole("checkbox", { name: /without delivery reports/ }).check();
  await click("Next");
  assert.equal(await panel.locator("article").count(), 1);
  await click("Previous");
  await panel.getByLabel("Filter campaigns by platform").selectOption("google");
  await panel.getByText("This platform is not connected to advertising reports.").waitFor();
  await panel.getByLabel("Filter campaigns by platform").selectOption("meta");
  assert.equal(await panel.getByLabel("Result category").count(), 0);
  assert.equal(await panel.locator('option[value="results"]').count(), 0);
  await panel.getByLabel("Trend metric").selectOption("likes");
  await panel.getByRole("slider").press("ArrowLeft");
  assert.match(await panel.getByRole("slider").getAttribute("aria-label"), /Net post likes/);
  assert.match(await panel.innerText(), /Last successful sync/);
  for (const w of [390, 320, 768]) {
    await page.setViewportSize({ width: w, height: 844 });
    await layout();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await go();
  await ready();
  await capture("mobile");
  await panel.locator("article summary").first().click();
  await layout();
  await click("Open Six-week transformation");
  await panel.getByRole("button", { name: "Open Dubai athletes" }).waitFor();
  await selected("Meta Ads");
  await panel.getByLabel("Trend metric").selectOption("results");
  await panel.getByRole("slider").waitFor();
  await click("Open Dubai athletes");
  await click("Open C01 Training film");
  await panel.getByText("Ad performance", { exact: false }).first().waitFor();
  await layout();
  assert.match(await panel.locator("article").innerText(), /C01 Training film/);
  assert.match(await panel.locator("article").innerText(), /Purchases/);
  await panel.locator("article summary").click();
  assert.match(await panel.locator("article").innerText(), /All clicks/);
  await layout();
  await capture("mobile-ad");
  await page.goBack();
  await panel.getByRole("button", { name: "Open C01 Training film" }).waitFor();
  await click("Campaigns");
  await ready();
  for (const name of ["Apple Ads", "Google Ads"]) {
    await click(name);
    await panel.getByText(name + " · Not connected").waitFor();
    assert.doesNotMatch(await panel.innerText(), /AED|Total spend/);
  }
  await click("All Platforms");
  await ready();
  for (const p of ["7", "today", "yesterday", "month", "previous", "30"]) {
    const done = page.waitForResponse((r) =>
      r.url().includes(api) && new URL(r.url()).searchParams.get("period") === p
    );
    await panel.getByLabel("Reporting period").selectOption(p);
    await done;
    await ready();
    assert.equal(seen.at(-1).p_period, p);
    if (p === "today" || p === "yesterday") {
      const cells = name => panel.locator("article").filter({ hasText: name })
        .locator(":scope > div:first-child > span").evaluateAll(nodes => nodes.map(n => n.lastChild.textContent));
      const purchases = await cells("Six-week transformation");
      assert.deepEqual((await cells("VIP Coaching")).slice(-2), ["Not reported", "—"]);
      if (p === "today") assert.deepEqual(purchases.slice(-2), ["0", "—"]);
      else {
        assert.ok(Number(purchases[6]) > 0);
        assert.equal(purchases[7], "AED " + (Number(purchases[0]) / Number(purchases[6])).toFixed(2));
      }
    }
  }
  await panel.getByLabel("Reporting period").selectOption("custom");
  await panel.getByLabel("From", { exact: true }).fill("2026-03-01");
  await panel.getByLabel("To", { exact: true }).fill("2026-03-31");
  await layout();
  await click("Apply");
  await panel.getByText(/No delivery measurements reported for the selected/).waitFor();
  assert.match(await panel.innerText(), /Missing reporting days · 31/);
  slow = true;
  await click("Refresh");
  await panel.getByText(/Loading advertising/).waitFor();
  await ready();
  slow = false;
  fail = true;
  await click("Refresh");
  await panel.getByRole("alert").waitFor();
  assert.doesNotMatch(await panel.innerText(), /PRIVATE/);
  fail = false;
  await click("Try again");
  await ready();
  deny = true;
  await click("Refresh");
  await panel.getByText(/administrator session is required/).waitFor();
  assert.equal(await panel.locator("article").count(), 0);
  assert.equal(await page.getByRole("navigation", { name: "Marketing reports" }).getByRole("button").count(), 3);
  assert.deepEqual(errors, []);
  console.log(
    "PASS platform comparison, goal-specific results and trends, navigation, pagination, drill-down, seven date choices, no data, loading, retry, revoked session, desktop + mobile layout",
  );
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (app) app.kill("SIGTERM");
  if (backend) backend.close();
  await db.end();
});
