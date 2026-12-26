// Local preview only. Every API/auth request is intercepted; no real users or writes.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.VIP_BASE_URL || "http://127.0.0.1:4297";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const adminId = "00000000-0000-4000-8000-000000000001";
const clientId = "00000000-0000-4000-8000-000000000003";
const users = [
  { user_id: clientId, full_name: "Avery Taylor", email: "avery@example.test" },
  { user_id: "00000000-0000-4000-8000-000000000004", full_name: "Robin Member", email: "robin@example.test" },
];

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) });
  const context = await browser.newContext();
  const clients = new Map(), unexpected = [], pageErrors = [], apiCalls = [];
  let role = "admin", failList = false, slowSearch = false;
  await context.route("**/*", async (route) => {
    const request = route.request(), url = new URL(request.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.origin === new URL(base).origin && url.pathname === "/api/marketing/status" && request.method() === "GET")
      return json({consent:null,withdrawalPending:false});
    if (url.hostname === "vip-fixture.invalid" || url.hostname.endsWith(".supabase.co")) {
      if (url.pathname === "/auth/v1/token") {
        const now = Math.floor(Date.now() / 1000);
        const token = `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: adminId, aud: "authenticated", exp: now + 3600 })).toString("base64url")}.fixture`;
        return json({ access_token: token, refresh_token: "fixture-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: { id: adminId, email: "admin@example.test", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } });
      }
      if (url.pathname === "/rest/v1/User") return json({ id: adminId, role, email: "admin@example.test", full_name: "Administrator Fixture" });
      if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204 });
      unexpected.push(url.pathname); return route.abort();
    }
    if (url.origin === new URL(base).origin) {
      if (url.pathname.startsWith("/api/admin/vip-clients")) {
        apiCalls.push([request.method(), url.pathname]);
        assert.match(request.headers().authorization || "", /^Bearer .+\.fixture$/);
        const id = url.pathname.split("/")[4];
        if (id === "access") return role === "admin" ? json({actorId:adminId}) : json({error:"Administrator access required."},403);
        if (url.pathname.endsWith("/training")) return json({programme:{profile:null,enrollment:null,exercises:[],conditioning:[],locked:[],version:"a".repeat(32),editable:true,manual:false,reason:null}});
        if (id === "users") {
          const query = url.searchParams.get("q").toLowerCase();
          if (slowSearch && query === "avery") await new Promise((resolve) => setTimeout(resolve, 600));
          return json({ items: users.filter((u) => `${u.full_name} ${u.email}`.toLowerCase().includes(query)).map((u) => ({ ...u, is_designated: clients.has(u.user_id) })), page: 1, hasMore: false });
        }
        if (request.method() === "POST") {
          const selected = users.find((u) => u.user_id === request.postDataJSON().userId);
          if (!clients.has(selected.user_id)) clients.set(selected.user_id, { ...selected, designated_at: "2026-11-28T12:00:00Z" });
          return json({ client: clients.get(selected.user_id) });
        }
        if (request.method() === "DELETE") { clients.delete(id); return json({ removed: true }); }
        if (id) return clients.has(id) ? json({ client: clients.get(id) }) : json({ error: "This user is not designated for personal coaching." }, 404);
        return failList ? json({ error: "Isolated directory failure" }, 503) : json({ items: [...clients.values()], page: 1, hasMore: false });
      }
      if (url.pathname.startsWith("/api/")) { unexpected.push(url.pathname); return route.abort(); }
      return route.continue();
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  try {
    await page.goto(`${base}/login`);
    await page.getByLabel("Email", { exact: true }).fill("admin@example.test");
    await page.getByLabel("Password", { exact: true }).fill("fixture-password");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForURL("**/admin/portal");
    await page.goto(`${base}/admin/vip-clients`);
    await page.getByRole("heading", { name: "No personal coaching clients yet" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Search users" }).isDisabled(), true);
    const search = page.getByLabel("Search existing users by name or email");
    await search.fill("avery@example.test");
    await page.getByRole("button", { name: "Search users" }).click();
    await page.getByRole("button", { name: "Add Avery Taylor as VIP client" }).click();
    await page.getByRole("link", { name: "Open programming for Avery Taylor" }).waitFor();
    await page.getByText("Already designated", { exact: true }).waitFor();
    assert.equal(clients.size, 1);
    await page.getByRole("link", { name: "Open programming for Avery Taylor" }).click();
    await page.getByRole("heading", { name: "Avery Taylor", exact: true }).waitFor();
    await page.getByRole("link", { name: "Nutrition Programme", exact: true }).click();
    await page.waitForURL(`**/${clientId}/nutrition`);
    await page.getByRole("heading", { name: "Nutrition Programme", exact: true }).waitFor();
    await page.getByRole("link", { name: "Training Programme", exact: true }).click();
    await page.getByRole("heading", { name: "Training Programme", exact: true }).waitFor();
    await page.getByRole("button", {name:"Create training programme",exact:true}).waitFor();
    await page.getByRole("link", { name: "← VIP Clients", exact: true }).click();
    await page.getByRole("button", { name: "Remove personal coaching for Avery Taylor" }).click();
    assert.equal(await page.getByRole("region", { name: "Remove personal coaching for Avery Taylor?" }).evaluate((element) => document.activeElement === element), true);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "Remove personal coaching for Avery Taylor" }).evaluate((element) => document.activeElement === element), true);
    assert.equal(clients.size, 1);
    await page.getByRole("button", { name: "Remove personal coaching for Avery Taylor" }).click();
    await page.getByRole("button", { name: "Confirm removal", exact: true }).click();
    await page.getByRole("heading", { name: "No personal coaching clients yet" }).waitFor();
    assert.equal(users.length, 2); assert.equal(clients.size, 0);
    await page.goto(`${base}/admin/vip-clients/${clientId}/nutrition`);
    await page.getByText("This user is not designated for personal coaching.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("navigation", { name: "Client programming" }).count(), 0);
    failList = true;
    await page.goto(`${base}/admin/vip-clients`);
    await page.getByText("Isolated directory failure", { exact: true }).waitFor();
    failList = false;
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page.getByRole("heading", { name: "No personal coaching clients yet" }).waitFor();

    slowSearch = true;
    await search.fill("avery"); await page.getByRole("button", { name: "Search users" }).click();
    await search.fill("robin"); await page.getByRole("button", { name: "Search users" }).click();
    await page.getByRole("button", { name: "Add Robin Member as VIP client" }).waitFor();
    await page.waitForTimeout(750);
    assert.equal(await page.getByRole("button", { name: "Add Avery Taylor as VIP client" }).count(), 0, "Stale searches cannot replace current results");
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Overflow at ${width}px`);
      if (process.env.VIP_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.VIP_SCREENSHOT_DIR}/vip-${width}.png`, fullPage: true });
    }
    role = "member";
    const before = apiCalls.length;
    await page.goto(`${base}/admin/vip-clients/${clientId}`);
    await page.getByText("Administrator access required.",{exact:true}).waitFor();
    assert.ok(apiCalls.slice(before).every(([,path])=>path.endsWith("/access")), "Ordinary users do not fetch client data");
    assert.deepEqual(unexpected, []); assert.deepEqual(pageErrors, []);
    console.log("PASS: local browser search, add, duplicate state, client selection, both programme destinations, cancelled/confirmed removal, removed-client rejection, retry, stale-search handling, ordinary-user rejection and 4 responsive widths. All remote services mocked.");
  } finally { await context.close(); await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
