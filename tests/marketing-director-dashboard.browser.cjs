// Local production build only. Build with NEXT_PUBLIC_SUPABASE_URL=https://fixture.invalid
// and NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture-anon. All data and decisions are synthetic.
// PREVIEW=1 keeps a disposable browser open for interactive review.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const port = 4183, origin = "http://127.0.0.1:" + port;
const output = "build/recommendations";
const preview = process.env.PREVIEW === "1";
const reportId = randomUUID();
const at = "2026-12-18T05:30:00.000Z";
const period = { since: "2026-11-18T00:00:00Z", until: "2026-12-18T00:00:00.000Z", bucket_timezone: "UTC" };

function evidence(section, data, metric) {
  const value = metric.split("/").reduce((parent, key) => parent[key], data);
  return { section, report_id: reportId, report_generated_at: at, environment: "staging",
    metric_path: "/sources/0/data/" + metric, value, definition: "PRIVATE_DIAGNOSTIC",
    source: { contract: "marketing_business_dashboard_v1", data } };
}
const traffic = { reporting_period: period, totals: { data: { visitors: 1840, pageviews: 3920 } } };
const business = { as_of: at, accounts: { registered: 462, paying: 89, with_access: 143 } };
const email = [{ subject: "Strength training for busy weeks", sent_date: "2026-12-09T07:00:00Z",
  analytics: { delivered: 1260, opened: 514, clicked: 36 } }];
const newsletter = ["delivered", "opened", "clicked"].map(key => evidence("newsletter", email, "0/analytics/" + key));
const accounts = ["registered", "with_access", "paying"].map(key => evidence("commercial", business, "accounts/" + key));
const visitors = ["visitors", "pageviews"].map(key => evidence("traffic", traffic, "totals/data/" + key));
const webinar = { as_of: at, webinars: [{ title: "Training for strength", recorded_registrations: 86, server_participants: 63, server_completions: 22 }] };
const attendance = ["recorded_registrations", "server_participants", "server_completions"].map(key => evidence("webinars", webinar, "webinars/0/" + key));
const payments = { as_of: at, currencies: [{ currency: "AED", verified_transaction_value: "18340.50", transactions: 92 }] };
const purchases = ["verified_transaction_value", "transactions"].map(key => evidence("commercial", payments, "currencies/0/" + key));
const cards = [
  ["New", "High", "Give readers one clear route to the app",
    "Test a single download button near the top of the next training newsletter.",
    "The last issue had 1,260 confirmed deliveries and just 36 recipients with a recorded click. A clearer next step could help readers find the app.",
    "Compare the current layout with a version that puts one download button directly below the opening tip.",
    "Compare the share of delivered emails with a recorded click after seven days. Check unsubscribe rates alongside it.", newsletter],
  ["Reviewed", "Medium", "Bring the strongest webinar lesson forward",
    "Open with a practical strength exercise to help more viewers finish the session.",
    "The webinar recorded 63 participants and 22 completions.",
    "Move the coaching demonstration into the first five minutes.",
    "Compare recorded completions at the next session with a similar audience.", attendance],
  ["New", "High", "Simplify the first week of training",
    "Help new members find their first programme.", "A guided start could help members use their access.",
    "Test a first-week checklist.", "Compare first-week programme starts.", accounts],
  ["Accepted", "Low", "Review payment trends by currency", "Keep original currency values in the monthly review.",
    "Separating currencies protects comparisons.", "Prepare a comparison for each currency.", "Check verified totals each month.", purchases],
  ["Dismissed", "Low", "Test a shorter visitor guide", "Offer a shorter introduction to the app.",
    "New visitors need a clear starting point.", "Draft a shorter guide.", "Compare page views over a similar period.", visitors],
  ["New", "Medium", "Check the registration journey", "Review how visitors find the sign-up form.",
    "Clearer navigation may improve discovery.", "Check the mobile journey.", "Compare recorded sign-ups in the next test.", visitors],
  ["Accepted", "High", "Check active access before planning outreach", "Review access eligibility for the next campaign.",
    "Access and payment are separate measures.", "Compare the two audiences.", "Track the number of eligible accounts.", accounts],
  ["Reviewed", "Medium", "Review newsletter placement", "Check which links readers use most.",
    "Placement can affect discovery.", "Test one alternative layout.", "Compare recorded clicks.", newsletter],
].map(([review_status, priority, title, recommendation, commercial_rationale, proposed_action, success_measurement, evidence_snapshot], i) =>
  ({ id: randomUUID(), review_status, review_version: 1, created_at: new Date(Date.parse(at) - i * 3600000).toISOString(),
    payload: { title, priority, recommendation, commercial_rationale, proposed_action, success_measurement }, evidence_snapshot }));

async function run() {
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { stdio: ["ignore", "pipe", "inherit"] });
  let browser;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Local preview did not become ready")), 30000);
      timer.unref();
      server.stdout.on("data", data => { if (/Ready in/.test(data)) { clearTimeout(timer); resolve(); } });
      server.on("exit", () => reject(new Error("Local preview could not start")));
    });
    browser = await chromium.launch({ headless: !preview, executablePath: process.env.CHROME_EXECUTABLE });
    const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1440, height: 1100 } });
    const errors = [], mutations = [], requests = [];
    let mode = "ready";
    await context.addInitScript(() => {
      localStorage.setItem("sb-fixture-auth-token", JSON.stringify({
        access_token: "fixture-admin", refresh_token: "fixture-refresh", token_type: "bearer",
        expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
        user: { id: "11111111-1111-4111-8111-111111111111", email: "fixture@example.invalid", role: "authenticated" },
      }));
    });
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      const reply = (json, status = 200) => route.fulfill({ json, status });
      if (url.origin === "https://fixture.invalid" && url.pathname === "/rest/v1/User" && req.method() === "GET") return reply({ role: "admin" });
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/") && req.method() === "GET") return route.continue();
      if (url.pathname === "/api/marketing/status" && req.method() === "GET") return reply({ consent: "declined", withdrawalPending: false });
      if (url.pathname === "/api/admin/marketing/advertising" && req.method() === "GET") return reply({},503);
      if (url.pathname !== "/api/admin/marketing/recommendations" || req.headers().authorization !== "Bearer fixture-admin") {
        errors.push(req.method() + " " + url.pathname);
        return route.abort();
      }
      const params = url.searchParams;
      requests.push(url.search);
      if (req.method() === "PATCH") {
        const input = req.postDataJSON();
        mutations.push(input);
        const item = cards.find(c => c.id === input.id);
        if (mode === "conflict" || input.expected_version !== item.review_version) return reply({ error: "PRIVATE_DIAGNOSTIC" }, 409);
        if (mode === "retry") return reply({ error: "PRIVATE_DIAGNOSTIC" }, 503);
        item.review_status = input.status;
        item.review_version++;
        return reply({ id: item.id, review_status: item.review_status, review_version: item.review_version, executes_actions: false });
      }
      assert.equal(req.method(), "GET");
      if (mode === "delayed") await new Promise(resolve => setTimeout(resolve, 600));
      if (mode === "error" || mode === "denied") return reply({ error: "PRIVATE_DIAGNOSTIC" }, mode === "denied" ? 403 : 503);
      const all = mode === "empty" ? [] : cards;
      const totals = { total: all.length, latest_recommendation_at: all[0]?.created_at ?? null };
      for (const [key, values] of [["review_status", ["New", "Reviewed", "Accepted", "Dismissed"]], ["priority", ["High", "Medium", "Low"]]]) {
        for (const value of values) totals[value.toLowerCase()] = all.filter(c => (c[key] ?? c.payload[key]) === value).length;
      }
      const list = all.filter(c => (!params.has("status") || params.get("status") === c.review_status) &&
        (!params.has("priority") || params.get("priority") === c.payload.priority) &&
        (!params.has("before") || c.created_at < params.get("before")));
      const items = list.slice(0, 5), last = items.at(-1);
      return reply({ schema_version: 2, totals, items, next: list.length > 5 ? { before: last.created_at, before_id: last.id } : null });
    });

    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + "/admin/marketing?section=recommendations");
    const dashboard = page.locator('section[aria-labelledby="director-heading"]');
    const articles = dashboard.locator("article"), first = articles.first();
    const click = (name, parent = dashboard) => parent.getByRole("button", { name, exact: true }).click();
    const ready = async n => {
      await dashboard.locator('[role="status"]').filter({ hasText: /Loading|Updating/ }).waitFor({ state: "hidden" });
      assert.equal(await articles.count(), n);
    };
    await first.waitFor({ timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    if (preview) {
      console.log("Synthetic fixture preview. Close the browser when finished.");
      await once(browser, "disconnected");
      return;
    }
    fs.mkdirSync(output, { recursive: true });
    const capture = async name => page.screenshot({ path: path.join(output, name + ".png") });
    async function checkLayout() {
      assert.deepEqual(await dashboard.evaluate(root => [document.documentElement, root, ...root.querySelectorAll("*")]
        .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2 && !el.classList.contains("sr-only"))
        .map(el => el.tagName + " " + el.textContent.slice(0, 25))), []);
      assert.doesNotMatch(await dashboard.innerText(), /PRIVATE|[{}_[\]]|\/sources|[0-9a-f]{8}-[0-9a-f]{4}|marketing_business/i);
    }
    await ready(5);
    await checkLayout();
    await capture("desktop");
    assert.match(await articles.nth(4).innerText(), /18 Nov.*17 Dec 2026 UTC/);
    assert.match(await articles.nth(3).innerText(), /AED 18,340.50/);
    assert.equal(await page.getByRole("navigation", { name: "Marketing reports" }).getByRole("button").count(), 3);
    await first.locator("summary").click();
    await checkLayout();
    await dashboard.evaluate(el => scrollTo(0, el.getBoundingClientRect().top + scrollY - 22));
    await capture("evidence");
    await first.locator("summary").click();
    for (const width of [1024, 768, 640, 375, 320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await checkLayout();
    }
    assert.equal(await page.getByLabel("Acquisition report", { exact: true }).locator("option").count(), 11);
    await page.evaluate(() => scrollTo(0, 0));
    await capture("mobile-viewport");
    await page.setViewportSize({ width: 390, height: Math.ceil((await first.boundingBox()).y + (await first.boundingBox()).height + 12) });
    await capture("mobile");
    await page.setViewportSize({ width: 390, height: 844 });
    await first.locator("summary").click();
    await checkLayout();
    await first.locator("summary").click();
    await click("Load more");
    await ready(8);
    assert.ok(requests.at(-1).includes("before_id=" + cards[4].id));
    const filters = dashboard.locator("select");
    await dashboard.getByRole("button", { name: /^New 3/ }).click();
    await ready(3);
    await filters.last().selectOption("High");
    await ready(2);
    await filters.first().selectOption("Dismissed");
    await dashboard.getByText("No recommendations match these filters.").waitFor();
    await click("Clear filters");
    await ready(5);
    mode = "retry";
    await click("Accept", first);
    await dashboard.getByText(/not confirmed/).waitFor();
    mode = "ready";
    await click("Retry review");
    await dashboard.getByText(/saved as Accepted/).waitFor();
    await ready(5);
    assert.deepEqual(mutations[0], mutations[1]);
    assert.ok(await first.getByRole("button", { name: "Accept", exact: true }).isDisabled());
    await click("Dismiss", first);
    await dashboard.getByText(/saved as Dismissed/).waitFor();
    await ready(5);
    assert.equal(mutations[2].expected_version, 2);
    mode = "conflict";
    await click("Accept", first);
    await dashboard.getByText(/Another review/).waitFor();
    assert.ok(await first.getByRole("button", { name: "Accept", exact: true }).isDisabled());
    mode = "delayed";
    await click("Refresh list");
    await dashboard.getByText(/Updating recommendations/).waitFor();
    await ready(5);
    for (const [state, message] of [["empty", "No recommendations yet."], ["error", "could not be loaded"], ["denied", "Administrator access is required"]]) {
      mode = state;
      await click("Refresh");
      await dashboard.getByText(message).first().waitFor();
      await ready(0);
      await checkLayout();
    }
    mode = "ready";
    await click("Retry");
    await ready(5);
    await click("Paid Advertising", page.getByRole("navigation", { name: "Marketing reports" }));
    await page.getByRole("heading", {name:"Paid advertising",exact:true}).first().waitFor();
    await page.goBack();
    await first.waitFor();
    await page.setViewportSize({ width: 1280, height: 900 });
    await click("Paid Advertising", page.getByRole("navigation", { name: "Marketing reports" }));
    await page.waitForURL(/section=advertising/);
    await page.goBack();
    await first.waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS · Synthetic v2 fixture · mobile and desktop · evidence, filters, pagination, review, retries, conflicts, access, states and navigation");
  } finally {
    await browser?.close();
    server.kill();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
