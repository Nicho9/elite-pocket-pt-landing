// Isolated catalogues only. No live Zernio, intake or health service requests.
const { fixture, login, base, chromium } = require("../management-portal.browser.cjs");
const assert = require("node:assert/strict");
const { fixtures } = require("./data.cjs");
const { data } = fixtures();
const accounts = Array.from({ length: 7 }, (_, i) => ({
  id: "00000000-0000-4000-8000-00000000000" + i,
  name: "Channel " + i,
  platform: "instagram",
  native_id: "demo" + i,
  active: true,
  enabled: true,
  status: "active",
  last_success_at: data.asOf,
}));
async function run() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE });
  try {
    const { page, context, state } = await fixture(browser);
    await context.route("**/api/admin/**", (route) => {
      const u = new URL(route.request().url()), params = u.searchParams;
      const reply = (json) => route.fulfill({ json });
      if (u.pathname.endsWith("/social")) {
        return reply({
          retrieved_at: data.asOf,
          accounts,
          account: accounts.find((x) => x.id === params.get("account")),
          metrics: [],
          coverage: { publications: 0 },
          points: [],
          publications: [],
          truncated: false,
        });
      }
      if (u.pathname.endsWith("/business")) {
        return reply({
          as_of: data.asOf,
          accounts: { paying: 4, registered: 6 },
          contacts: { unique_contacts: 7 },
        });
      }
      if (u.pathname.endsWith("/reconciliation")) {
        return reply({
          available: true,
          unmatched: 1,
          rows: [{
            id: "test",
            name: "Training fixture",
            designated: true,
            current: false,
            access: true,
            tier: "vip",
            orders: [],
            periods: [],
          }],
        });
      }
      if (u.pathname.endsWith("/analysis")) {
        return reply({
          schema_version: 1,
          retrieved_at: data.asOf,
          data: params.has("page")
            ? { rows: [], more: false }
            : { registrations: 0, completed: 0, accepted: 0, delivered: 0, failed: 0, converted: 0 },
        });
      }
      return route.fallback();
    });
    await login(page);
    await page.waitForURL(base + "/admin");
    await page.goto(base + "/admin/marketing?section=social&socialTab=overview");
    const select = page.getByLabel("Social account", { exact: true });
    await select.waitFor();
    assert.equal(await select.locator("option").count(), 7);
    for (const x of accounts) {
      await select.selectOption(x.id);
      assert.equal(await select.inputValue(), x.id);
    }
    const nav = page.getByRole("navigation", { name: "Organic social pages" });
    await nav.getByRole("button", { name: /^content$/i }).click();
    await page.getByRole("heading", { name: "Content Analytics" }).waitFor();
    await page.reload();
    await select.waitFor();
    assert.equal(await select.inputValue(), accounts[6].id);
    await nav.getByRole("button", { name: /all posts/i }).click();
    await page.waitForURL((u) => u.searchParams.get("socialTab") !== "content");
    console.log(
      "PASS seven synthetic social accounts, Overview, Content, selection across reload and All posts",
    );
    await page.goto(base + "/admin/vip-clients");
    await page.getByText("Payment, designation & access reconciliation").click();
    await page.getByRole("button", { name: "Exceptions only" }).click();
    await page.getByText("Training fixture").waitFor();
    await page.getByText(/orders without an app match/).waitFor();
    console.log("PASS VIP reconciliation separates designation, payment and unmatched orders");
    await page.goto(base + "/admin/lead-magnets/analysis");
    await page.getByText("No participants to show.").waitFor();
    assert.deepEqual(state.reactErrors, []);
    assert.deepEqual(state.pageErrors, []);
    assert.deepEqual(state.unexpected, []);
    console.log("PASS website analysis empty state, no external requests");
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
