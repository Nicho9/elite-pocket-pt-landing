// Run against a local production preview or dev server (PORTAL_BASE_URL).
// Playwright can be supplied by the host:
// PLAYWRIGHT_MODULE=/path/to/playwright CHROME_EXECUTABLE=/path/to/chrome node tests/management-portal.browser.cjs
// All Supabase and local API traffic is intercepted; no real login or writes occur.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.PORTAL_BASE_URL || "http://127.0.0.1:4199";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname), "Only a local preview is allowed");
const output = process.env.PORTAL_SCREENSHOT_DIR;
const userId = "00000000-0000-4000-8000-000000000001";
// Existing app users deliberately have VIP access. None are coaching clients.
const appUsers = Array.from({ length: 23 }, (_, index) => ({
  id: `client-${index}`, full_name: index === 0 ? "Avery Taylor" : `Example App User ${String(index).padStart(2, "0")}`,
  email: index === 0 ? "avery@example.test" : `client${index}@example.test`,
  subscription_tier: "vip", subscription_status: index % 3 ? "active" : "trial",
  onboarding_completed: index % 2 === 0, last_activity_at: "2026-11-24T08:30:00Z",
}));
const webinars = [
  { id: "webinar-1", title: "Performance nutrition", slug: "performance-nutrition", short_description: "Practical nutrition principles for stronger training and recovery.", access_tier: "vip", is_published: true },
  { id: "webinar-2", title: "Post-workout nutrition", slug: "post-workout-nutrition", short_description: "Explore the foundations of recovery, protein and carbohydrate intake.", access_tier: "free", is_published: true, scheduled_release_at: "2099-01-01T09:00:00Z" },
];

async function fixture(browser) {
  const context = await browser.newContext();
  const state = { role: "admin", email: "admin@example.test", userId, logoutFails: false, dataFails: false, empty: false, roleFails: false, calls: [], unexpected: [], pageErrors: [], reactErrors: [], sections: [], blocks: [], questions: [], protectedPayload: null, protectedDenied: false };
  await context.route("**/*", async (route) => {
    const request = route.request(), url = new URL(request.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.hostname.endsWith(".supabase.co")) {
      state.calls.push({ method: request.method(), path: url.pathname, query: url.search });
      if (url.pathname === "/auth/v1/token") {
        const submitted = request.postDataJSON();
        state.email = submitted.email || state.email;
        state.role = state.email.startsWith("member") ? "member" : "admin";
        state.userId = state.email.startsWith("second") ? "00000000-0000-4000-8000-000000000002" : userId;
        const now = Math.floor(Date.now() / 1000);
        const token = `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: state.userId, aud: "authenticated", role: "authenticated", exp: now + 3600 })).toString("base64url")}.fixture`;
        return json({ access_token: token, refresh_token: "fixture-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: { id: state.userId, email: state.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } });
      }
      if (url.pathname === "/auth/v1/logout") {
        return state.logoutFails ? json({ message: "Isolated logout failure" }, 400) : route.fulfill({ status: 204 });
      }
      if (request.method() !== "GET") { state.unexpected.push("Unexpected database write"); return route.abort(); }
      if (url.pathname.startsWith("/storage/v1/object/public/vip-webinar-thumbnails/") && /\.(png|jpe?g|webp)$/i.test(url.pathname)) {
        return route.fulfill({ contentType: "image/png", body: fs.readFileSync(path.join(__dirname, "../public/elite-pocket-pt-email-logo.png")) });
      }
      if(url.pathname.startsWith("/storage/v1/object/public/vip-webinar-thumbnails/") && url.pathname.endsWith(".mp4"))return route.fulfill({status:204});
      if (url.pathname === "/rest/v1/User") {
        if (url.searchParams.get("select") === "role") return state.roleFails ? json({ message: "Isolated role lookup failure" }, 500) : json({ role: state.role });
        return json({ ...appUsers[0], id: userId, role: state.role });
      }
      if (url.pathname === "/rest/v1/admin_user_activity_overview") {
        if (state.dataFails) return json({ message: "Isolated data failure" }, 500);
        return json(state.empty ? [] : appUsers);
      }
      if (url.pathname === "/rest/v1/vip_webinars") {
        assert.equal(url.searchParams.get("is_published"), "eq.true");
        if (state.dataFails) return json({ message: "Isolated data failure" }, 500);
        const id = url.searchParams.get("id")?.replace(/^eq\./, "");
        if (id) return json(webinars.find((w) => w.id === id) || null);
        return json(state.empty ? [] : webinars);
      }
      if (url.pathname === "/rest/v1/vip_webinar_sections") return json(state.sections);
      if (url.pathname === "/rest/v1/vip_webinar_section_content") return json(state.blocks);
      if (url.pathname === "/rest/v1/vip_webinar_quiz_questions") return json(state.questions);
      if (url.pathname === "/rest/v1/admin_dashboard_kpis") return json({ total_users: 23 });
      if (url.pathname === "/rest/v1/elite_readiness_snapshot") return json(null);
      if (/^\/rest\/v1\/admin_(nutrition_log_detail|workout_session_log_detail|community_feed_detail|progress_photo_detail|user_strength_metrics_detail|weight_log_detail)$/.test(url.pathname)) return json([]);
      state.unexpected.push(`Unexpected service path ${url.pathname}`); return route.abort();
    }
    if (url.origin === new URL(base).origin) {
      if (url.pathname.startsWith("/api/")) {
        if(["/api/vip-coaching/availability","/api/transformation/registration"].includes(url.pathname)&&request.method()==="GET")return json({},503);
        if(url.pathname==="/api/marketing/status"&&request.method()==="GET")return json({consent:"declined",withdrawalPending:false});
        if(url.pathname==="/api/admin/newsletter/audience"&&request.method()==="GET")return json({success:false,error:"Fixture directory unavailable"},503);
        if (request.method() === "GET" && url.pathname === "/api/admin/marketing/business" &&
          ["consultations", "webinars"].includes(url.searchParams.get("section"))) {
          return json({ schema_version: 1, available: false, webinars: [] });
        }
        if (request.method() === "GET" && url.pathname === "/api/admin/marketing/analysis" && !url.search) {
          return json({ error: "Fixture analysis unavailable" }, 503);
        }
        if (url.pathname === "/api/admin/members") return json({asOf:"2026-12-28T00:00:00Z",counts:[23,0,0,0,0,0,0]});
        if (url.pathname === "/api/admin/vip-clients/access") return state.roleFails ? json({error:"Fixture outage"},503) : state.role === "admin" ? json({actorId:state.userId}) : json({error:"Administrator access required."},403);
        if (url.pathname === "/api/admin/vip-clients" && request.method() === "GET") return json({ items: [], page: 1, hasMore: false });
        if (url.pathname === "/api/post-workout-webinar" && request.method() === "GET") return state.protectedDenied ? json({ error: "Protected" }, 403) : json(state.protectedPayload);
        if (url.pathname === "/api/admin/newsletter/summary" && request.method() === "GET") return json({ success: true, summary: { totalLeads: 12, draftCount: 2, pendingEmailCount: 0, sentEmailCount: 30, latestLeads: [] } });
        state.unexpected.push(`Unexpected local API request ${request.method()} ${url.pathname}`); return route.abort();
      }
      return route.continue();
    }
    // Analytics and every other external request are blocked.
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (error) => state.pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|did not match|Cannot update a component|Each child|Invalid hook|In HTML/i.test(message.text())) state.reactErrors.push(message.text());
  });
  return { page, context, state };
}

async function login(page, redirect = "", email = "admin@example.test") {
  await page.goto(`${base}/login${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ""}`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("isolated-fixture-password");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
}

module.exports = { fixture, login, base, chromium, webinars };
if (require.main === module) (async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) });
  const reports = [];
  try {
    const { page, context, state } = await fixture(browser);
    for (const route of ["/admin/portal", "/admin/vip-clients", "/admin/webinars", "/admin/newsletter"]) {
      await page.goto(`${base}${route}`); await page.waitForURL(`${base}/login`);
      assert.equal(await page.locator("[data-area]").count(), 0);
    }
    assert.equal(state.calls.length, 0, "Signed-out navigation must not query management data");
    await login(page, "/admin/newsletter");
    await page.getByRole("heading", { name: "Users" }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/admin/portal");
    assert.equal(await page.getByRole("link", { name: "Continue to requested page" }).getAttribute("href"), "/admin/newsletter");
    assert.deepEqual(await page.locator('nav[aria-label="Management"] a').allTextContents(), ["Users","VIP","Newsletter","Marketing","Lead Magnets","Revenue & Costs"]);
    assert.equal(state.calls.filter((call) => call.path !== "/auth/v1/token" && call.path !== "/rest/v1/User").length, 0, "Portal loads no dashboard data");
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const layout = await page.evaluate(() => ({
        width: innerWidth, documentWidth: document.documentElement.scrollWidth,
        columns: getComputedStyle(document.querySelector("main button[aria-expanded]").parentElement).gridTemplateColumns.split(" ").length,
        font: getComputedStyle(document.querySelector("main")).fontFamily,
        imagesLoaded: [...document.images].every((image) => image.complete && image.naturalWidth > 0),
      }));
      assert.ok(layout.documentWidth <= width, `Page overflow at ${width}`);
      assert.ok(layout.columns >= 2); assert.equal(layout.imagesLoaded, true);
      reports.push(layout);
      if (output) { fs.mkdirSync(output, { recursive: true }); await page.screenshot({ path: path.join(output, `portal-${width}.png`), fullPage: true, animations: "disabled" }); }
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("link", { name: "Continue to requested page" }).focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.locator('main header button').evaluate((element) => document.activeElement === element), true);
    assert.equal(await page.locator('main header button').evaluate((element) => getComputedStyle(element).outlineStyle), "solid");
    await page.setViewportSize({ width: 1440, height: 1000 });
    const callsBeforeCoaching = state.calls.length;
    await page.locator('nav[aria-label="Management"] a[href="/admin/vip-clients"]').click();
    await page.getByRole("heading", { name: "No personal coaching clients yet" }).waitFor();
    assert.equal(await page.getByText("0 on this page", { exact: true }).count(), 1);
    assert.equal(await page.locator("tbody tr").count(), 0);
    assert.equal(await page.getByText("Avery Taylor", { exact: true }).count(), 0);
    assert.equal(await page.getByLabel("Subscription status").count(), 0);
    const searchUsers = page.getByRole("button", { name: "Search users", exact: true });
    assert.equal(await searchUsers.isDisabled(), true, "A search term is required");
    assert.equal(await page.getByLabel("Search existing users by name or email").isEnabled(), true);
    assert.equal(new URL(page.url()).pathname, "/admin/vip-clients");
    assert.ok(state.calls.slice(callsBeforeCoaching).every((call) => call.method === "GET" && call.path === "/rest/v1/User" && new URLSearchParams(call.query).get("select") === "role"), "Coaching must only check administrator access, never read subscriptions or write enrolments");
    assert.equal(await page.locator("nextjs-portal [data-issues-open]").count(), 0, "No Next.js development issues on the coaching page");
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Coaching page overflow at ${width}`);
      if (output) await page.screenshot({ path: path.join(output, `vip-clients-${width}.png`), fullPage: true, animations: "disabled" });
    }
    // Existing app profiles remain independently accessible through Admin.
    await page.goto(`${base}/admin/user/client-0`);
    await page.getByRole("heading", { name: "Avery Taylor" }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/admin/user/client-0");
    await page.getByRole("link", { name: "Lead Magnets", exact: true }).click();
    await page.getByRole("heading", { name: "Lead Magnets" }).waitFor();
    await page.getByRole("button", { name: "Retry counts" }).waitFor();
    assert.equal(await page.locator("main article").count(), 4);
    await page.locator('main a[href="/admin/webinars"]').click();
    await page.getByRole("heading", { name: "Performance nutrition", exact: true }).waitFor();
    assert.equal(await page.getByText("Local editor available.", { exact: true }).count(), 1);
    assert.equal(await page.getByRole("link", { name: /Open learner view/ }).count(), 1);
    await page.getByLabel("Search webinars").fill("post-workout"); assert.equal(await page.locator("article").count(), 1);
    await page.getByLabel("Search webinars").fill("");
    for (const route of ["vip-clients", "webinars"]) {
      await page.goto(`${base}/admin/${route}`);
      await page.getByRole("heading", { name: route === "vip-clients" ? "Coaching client directory" : "Performance nutrition", exact: true }).waitFor();
      await page.setViewportSize({ width: 390, height: 900 });
      const overflow = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth, elements: [...document.querySelectorAll("body *")].filter((element) => element.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map((element) => ({ tag: element.tagName, className: element.className, right: element.getBoundingClientRect().right })) }));
      assert.ok(overflow.documentWidth <= overflow.width, JSON.stringify({ route, ...overflow }));
      if (output) await page.screenshot({ path: path.join(output, `${route}-390.png`), fullPage: true });
      state.dataFails = true;
      if (route === "vip-clients") {
        const readsBefore = state.calls.length;
        await page.reload(); await page.getByRole("heading", { name: "No personal coaching clients yet" }).waitFor();
        assert.ok(state.calls.slice(readsBefore).every((call) => call.path === "/rest/v1/User"), "Coaching does not depend on subscription catalogue availability");
        state.dataFails = false;
        state.roleFails = true; await page.reload(); await page.getByRole("button", { name: "Try again" }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Add VIP Client" }).count(), 0);
        state.roleFails = false; await page.getByRole("button", { name: "Try again" }).click();
        await page.getByRole("heading", { name: "No personal coaching clients yet" }).waitFor();
        continue;
      }
      await page.reload(); await page.getByRole("button", { name: "Try again" }).waitFor();
      state.dataFails = false; await page.getByRole("button", { name: "Try again" }).click();
      await page.getByRole("heading", { name: "Performance nutrition", exact: true }).waitFor();
      state.empty = true; await page.reload(); await page.getByRole("heading", { name: "No published webinars" }).waitFor(); state.empty = false;
    }
    await page.getByRole("navigation", { name: "Management", exact: true }).getByRole("link", { name: "Newsletter", exact: true }).click();
    await page.getByRole("heading", { name: "Newsletter", exact: true }).waitFor();
    assert.equal(await page.getByRole("navigation", { name: "Management", exact: true }).locator('[aria-current="page"]').textContent(), "Newsletter");
    for (const continuation of ["//outside.test", "/%252f%252foutside.test", "/api/newsletter/open/token.png", "/login"]) {
      await page.goto(`${base}/admin/portal?continue=${encodeURIComponent(continuation)}`);
      await page.getByRole("heading", { name: "Users" }).waitFor();
      assert.equal(await page.getByRole("link", { name: "Continue to requested page" }).count(), 0);
    }
    await page.goto(`${base}/admin/portal?continue=%2Fadmin`); await page.getByRole("link", { name: "Users", exact:true }).click();
    await page.getByRole("heading", { name: "Users" }).waitFor();
    state.logoutFails = true; await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByText("Couldn’t sign out. Please try again.").waitFor();
    state.logoutFails = false; await page.getByRole("button", { name: "Sign out", exact: true }).click(); await page.waitForURL(`${base}/login`);
    await page.waitForLoadState("networkidle");
    await page.goBack({ waitUntil: "domcontentloaded" }).catch((error) => {
      // The signed-out guard can replace this navigation before it finishes.
      assert.match(error.message, /ERR_ABORTED/);
    });
    await page.waitForURL(`${base}/login`);
    await page.getByRole("heading", { name: "Log in", exact: true }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Users" }).count(), 0);
    await login(page, "", "member@example.test"); await page.waitForURL(`${base}/account`);
    const readsBefore = state.calls.filter((call) => /admin_user|vip_webinars/.test(call.path)).length;
    await page.goto(`${base}/admin/vip-clients`); await page.getByText("Administrator access required.",{exact:true}).waitFor();
    await page.goto(`${base}/account`);
    assert.equal(state.calls.filter((call) => /admin_user|vip_webinars/.test(call.path)).length, readsBefore);
    await page.getByRole("button", { name: "Sign out", exact: true }).click(); await page.waitForURL(`${base}/login`);
    await login(page, "/account?source=original", "member@example.test"); await page.waitForURL(`${base}/account?source=original`);
    assert.deepEqual(state.unexpected, []); assert.deepEqual(state.pageErrors, []); assert.deepEqual(state.reactErrors, []);
    assert.ok(state.calls.filter((call) => call.path.startsWith("/rest/")).every((call) => call.method === "GET"));
    await context.close();
    console.log(JSON.stringify({ result: "passed", browser: "Chromium", layouts: reports, checks: "routing, independent access, continuation, navigation, sign-out, back navigation, empty coaching directory independent of VIP app access, coaching search entry, existing app profile, webinar overview, empty/error/retry, keyboard focus, responsive layouts, no hydration or development issues; all services mocked" }, null, 2));
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
