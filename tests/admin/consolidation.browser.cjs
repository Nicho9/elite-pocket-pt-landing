// Local production build. The shared fixture blocks external services and all writes.
const { fixture, login, base, chromium } = require("../management-portal.browser.cjs");
const assert = require("node:assert/strict"), fs = require("node:fs");
const { m, f, fixtures } = require("./data.cjs");
const dir = process.env.ADMIN_EVIDENCE;
const { source, data, orders } = fixtures();
const registrations = [
  ...orders,
  { ...orders[0], id: "future", uid: "member20", start: "2027-01-01T00:00:00Z", end: "2027-02-12T00:00:00Z" },
  { ...orders[0], id: "guest", uid: null, guest: true, state: "open", paid: null, verified: false },
];
const business = {
  as_of: data.asOf,
  accounts: { paying: 14, registered: 46, with_access: 22, excluded: 2 },
  contacts: { unique_contacts: 82, without_app_accounts: 36 },
  newsletter: { all_newsletter_contacts: 73, lead_only: 30, accepted: 125 },
  consultation_acquisition: {
    clients: 10,
    subsequent_app_registrations: 5,
    subsequent_registrations_currently_paying: 2,
  },
  channel_performance: [],
  acquisition_sources: [],
};
async function run() {
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE });
  try {
    const { page, context, state } = await fixture(browser);
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => console.error(e.message));
    let saves = 0, interrupt = false, missing = false;
    const webinarRows = [
      { slug: "an-introduction-to-performance-nutrition", recorded_registrations: 17, server_completions: 4 },
      { slug: "post-workout-nutrition", recorded_registrations: null, server_completions: 3 },
    ];
    await context.route("**/api/admin/**", async (route) => {
      const request = route.request(), u = new URL(request.url()), q = u.searchParams;
      const reply = (json) => route.fulfill({ json });
      if (u.pathname === "/api/admin/members") {
        if (interrupt) return route.fulfill({ status: 503, json: {} });
        return reply(m.membership(data, missing ? null : registrations, q));
      }
      if (u.pathname === "/api/admin/finance") {
        if (request.method() === "POST") {
          const value = request.postDataJSON();
          source.entries.unshift({ ...value, revision: value.revision + 1, recorded: data.asOf });
          saves++;
          return reply({ saved: true });
        }
        const from = q.get("from"), to = q.get("to"), target = q.get("target"), view = q.get("view");
        const calc = f.calculate(source, [], from, to, target, view);
        return reply({
          ...calc,
          entries: source.entries,
          asOf: data.asOf,
          prior: { income: null, cost: null },
          previous: "2026-11-03",
          until: "2026-11-30",
          target,
          from,
          to,
          view,
        });
      }
      if (u.pathname === "/api/admin/newsletter/summary") {
        return reply({
          success: true,
          summary: {
            totalAudience: 78,
            eligibleAudience: 73,
            draftCount: 2,
            pendingEmailCount: 3,
            sentEmailCount: 125,
          },
        });
      }
      if (u.pathname === "/api/admin/newsletter/audience") {
        return reply({
          success: true,
          directory: {
            schemaVersion: 1,
            sources: ["webinar"],
            totalActive: 78,
            totalEligible: 73,
            eligibleCount: 73,
            filteredCount: 78,
            commercialAvailable: true,
            rows: data.people.slice(0, 10).map((p) => ({
              email: p.profile.email,
              name: p.profile.full_name,
              registeredAt: p.registered,
              newsletterSources: ["webinar"],
              newsletterActive: true,
              audienceSegment: "active_member",
              eligible: true,
              commercialAvailable: true,
              commercial: ["paying"],
              designations: [],
            })),
          },
        });
      }
      if (u.pathname === "/api/admin/marketing/business") {
        if (q.get("section") === "consultations") {
          return reply({ schema_version: 1, available: !missing, appointments: 12, assessments: 8 });
        }
        if (q.get("section") === "webinars") {
          return reply({ schema_version: 1, available: true, webinars: missing
            ? [webinarRows[0], { ...webinarRows[1], server_completions: null }] : webinarRows });
        }
        return reply(business);
      }
      if (u.pathname === "/api/admin/vip-clients") {
        return reply({
          items: data.people.slice(0, 4).map((p) => ({
            user_id: p.id,
            email: p.profile.email,
            full_name: p.profile.full_name,
            designated_at: p.registered,
          })),
          page: 1,
          hasMore: false,
        });
      }
      if (u.pathname === "/api/admin/marketing/analysis") {
        if (missing) return route.fulfill({ status: 503, json: {} });
        return reply({
          schema_version: 1,
          retrieved_at: data.asOf,
          data: q.has("page")
            ? { rows: [], more: false }
            : { registrations: 19, completed: 13, accepted: 12, delivered: 11, failed: 0, converted: 0 },
        });
      }
      return route.fallback();
    });
    await login(page);
    await page.waitForURL(base + "/admin");
    const nav = page.getByRole("navigation", { name: "Management", exact: true });
    const labels = ["Users", "VIP", "Newsletter", "Marketing", "Lead Magnets", "Revenue & Costs"];
    await nav.waitFor();
    assert.deepEqual(await nav.locator("a").allTextContents(), labels);
    const shot = async (name, width, fullPage = false) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(160);
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(w <= width, name + " overflow " + w + " at " + width);
      if (dir) {
        await page.screenshot({
          path: dir + "/" + name + "-" + width + ".png",
          type: "png",
          animations: "disabled",
          fullPage,
        });
      }
      console.log("PASS", name, width);
    };
    for (const width of [1440, 390, 768, 320]) {
      await page.setViewportSize({ width, height: width > 900 ? 930 : 900 });
      for (
        const [i, url] of [
          "/admin",
          "/admin/vip-clients",
          "/admin/newsletter",
          "/admin/marketing?section=overview",
          "/admin/lead-magnets",
          "/admin/finance",
        ].entries()
      ) {
        await page.goto(base + url);
        await nav.locator('a[aria-current="page"]').waitFor();
        assert.equal(await nav.locator('a[aria-current="page"]').textContent(), labels[i]);
        await page.getByText(
          [
            "46",
            "Coaching client directory",
            "78",
            "Eligible app registrations",
            "Evergreen",
            "Expenses & entries",
          ][i],
          { exact: true },
        ).first().waitFor();
        if (i === 5) await page.getByText("Loading financial evidence…").waitFor({ state: "hidden" });
        if (i === 1) {
          await page.getByText("4 on this page", { exact: true }).waitFor();
          const order = await page.locator("main h2, main details > summary").allTextContents();
          assert.deepEqual(order.slice(0, 3), ["Coaching client directory",
            "Payment, designation & access reconciliation", "Add VIP Client"]);
        }
        if (i === 4) {
          await page.getByText("Loading…", { exact: true }).first().waitFor({ state: "hidden" });
          const groups = page.locator("main article");
          assert.equal(await groups.count(), 4);
          const expected = [["3", "2", "1"], ["12", "8"], ["17", "7"], ["19", "13", "11"]];
          for (const [index, values] of expected.entries()) {
            assert.deepEqual(await groups.nth(index).locator("dd").allTextContents(), values);
            assert.equal(await groups.nth(index).locator("a").count(), 2);
          }
        }
        await shot(["users", "vip", "newsletter", "marketing", "leads", "finance"][i], width,
          (i === 1 || i === 4) && width < 900);
        if (i === 4 && width === 390) {
          missing = true;
          await page.reload();
          await page.getByRole("button", { name: "Retry counts" }).waitFor();
          await page.getByText("Loading…", { exact: true }).first().waitFor({ state: "hidden" });
          assert.deepEqual(await page.locator("main article dd").allTextContents(),
            [...Array(5).fill("Unavailable"), "17", ...Array(4).fill("Unavailable")]);
          missing = false;
          await page.getByRole("button", { name: "Retry counts" }).click();
          await page.locator("main article").last().getByText("11", { exact: true }).waitFor();
        }
        if (i === 0 && [1440, 390].includes(width)) {
          const cards = page.locator("main button[aria-expanded]");
          assert.equal(await cards.count(), 7);
          for (const [j, title] of m.cards.entries()) {
            const button = cards.nth(j);
            assert.ok((await button.innerText()).includes(title));
            await button.focus();
            await page.keyboard.press("Enter");
            const detail = page.locator("#member-detail");
            await detail.locator("details summary").first().waitFor();
            const n = m.membership(data, orders, new URLSearchParams()).counts[j];
            await detail.getByText(n + " of " + n + " records", { exact: true }).waitFor();
            assert.equal(await detail.locator("details[open]").count(), 0);
            const summaries = detail.locator("details:has(> summary > span > b)");
            assert.equal(await summaries.count(), Math.min(n, 20));
            assert.equal(await detail.locator("button[aria-pressed]:visible").count(), 3);
            if (width === 390) {
              const heading = await detail.locator("h2").boundingBox();
              assert.ok(heading.y >= 0 && heading.y < 145, title + " mobile detail y=" + heading.y);
              assert.ok((await summaries.first().boundingBox()).y < 900, title + " directory visibility");
            }
            if (j === 2 || j === 0) await shot("compact-" + j, width);
            await detail.getByText("Breakdown and filters", { exact: true }).click();
            await detail.locator("details[open] > summary").filter({ hasText: "Breakdown and filters" }).waitFor();
            const facets = m.membership(data, orders, new URLSearchParams({ card: j })).facets;
            assert.equal(await detail.locator("button[aria-pressed]:visible").count(), Object.keys(facets).length);
            await detail.locator("summary").filter({ hasText: /by month/ }).first().click();
            await detail.locator("details[open] > summary").filter({ hasText: /by month/ }).waitFor();
            await detail.locator("details:has(> summary > span > b)").first().locator("summary").first()
              .click();
            if (j !== 5) {
              const profile = detail.getByRole("link", { name: /Open profile in new tab/ }).first();
              assert.match(await profile.getAttribute("href"), /^\/admin\/user\/member\d+$/);
              assert.equal(await profile.getAttribute("target"), "_blank");
              await detail.getByRole("heading", { name: "Subscription evidence" }).first().waitFor();
              await detail.locator("summary").filter({ hasText: "Payment history" }).first().click();
            }
            if (j === 2) {
              await detail.getByRole("button", { name: /^Monthly/ }).click();
              await detail.getByText("10 of 14 records", { exact: true }).waitFor();
              await detail.getByRole("button", { name: "Clear filters" }).click();
              await detail.getByText("14 of 14 records", { exact: true }).waitFor();
              const row = detail.locator("details:has(> summary > span > b)").first();
              if (!(await row.evaluate((el) => el.open))) await row.locator("summary").first().click();
            }
            await page.evaluate(() => window.scrollTo(0, 0));
            await shot("card-" + j, width, true);
            await detail.getByRole("button", { name: "Close details" }).click();
          }
          await cards.first().click();
          await page.getByText("46 of 46 records", { exact: true }).waitFor();
          await page.locator('#member-detail input[type="search"]').fill("Sam Riley");
          await page.getByText("1 of 46 records", { exact: true }).waitFor();
          await cards.first().click();
          await cards.first().click();
          assert.equal(await page.locator('#member-detail input[type="search"]').inputValue(), "Sam Riley");
          await page.getByRole("button", { name: "Clear filters" }).click();
          await page.getByText("46 of 46 records").waitFor();
          await page.getByRole("button", { name: "Next", exact: true }).click();
          await page.locator("summary").filter({ hasText: "Demo member 20" }).first().waitFor();
          interrupt = true;
          await page.getByRole("button", { name: "Refresh", exact: true }).click();
          await page.getByText(/Last successful totals shown/).waitFor();
          assert.match(await cards.last().innerText(), /Unavailable/);
          interrupt = false;
          await page.getByRole("button", { name: "Refresh", exact: true }).click();
          await page.locator("summary").filter({ hasText: "Demo member 20" }).first().waitFor();
        }
        if (i === 5 && width === 1440) {
          for (
            const title of [
              "Total Revenue",
              "Total Costs",
              "Net Profit",
              "Profit Margin",
              "Monthly Recurring Revenue",
              "Advertising ROAS",
            ]
          ) {
            await page.getByRole("button", { name: new RegExp(title) }).click();
            await page.getByRole("heading", { name: title, exact: true }).waitFor();
            await page.getByLabel("Search evidence").waitFor();
            await shot("detail-" + title.replaceAll(" ", "-"), width, true);
          }
          await page.getByRole("button", { name: "Expenses & entries" }).click();
          await page.getByLabel("Supplier or source").fill("Studio");
          await page.getByLabel("Category", { exact: true }).fill("Design");
          await page.getByLabel("Amount", { exact: true }).fill("112.90");
          await page.getByLabel("Reference or receipt").fill("Receipt-02");
          await shot("entry", width, true);
          await page.getByRole("button", { name: "Add entry" }).click();
          await page.locator("summary").filter({ hasText: "Studio · Design" }).first().click();
          await shot("register", width, true);
          await page.getByRole("button", { name: "Correct record" }).first().click();
          await page.getByLabel("Amount", { exact: true }).fill("115.20");
          await shot("correction", width, true);
          await page.getByRole("button", { name: "Save correction" }).click();
          await page.getByText("AED 115.20", { exact: true }).first().waitFor();
          assert.equal(saves, 2);
          await shot("corrected", width, true);
        }
      }
    }
    assert.deepEqual(state.pageErrors, []);
    assert.deepEqual(state.reactErrors, []);
    assert.deepEqual(state.unexpected, []);
    await context.close();
    console.log("PASS keyboard, filters, page changes, draft correction and navigation");
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
