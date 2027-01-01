// Local production build. The shared fixture blocks external services and all writes.
async function run() {
  const { fixture, login, base, chromium } = (await import("../management-portal.browser.cjs")).default;
  const { default: assert } = await import("node:assert/strict");
  const { default: fs } = await import("node:fs");
  const { m, f, expenses, fixtures } = (await import("./data.cjs")).default;
  const dir = process.env.ADMIN_EVIDENCE;
  const { source, data, orders } = fixtures();
  Object.assign(data.people[1], { tier: "vip", designated: false });
  Object.assign(data.people[14], { tier: "vip", designated: true });
  Object.assign(data.terms[14], { plan: "monthly", provider: "stripe", sku: "vip-monthly" });
  Object.assign(data.people[19], { order: orders[0].id, start: orders[0].start, end: orders[0].end });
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
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE });
  try {
    const { page, context, state } = await fixture(browser);
    // Use the same reporting month as the synthetic cancellations and finance entries.
    await page.clock.setFixedTime(new Date(data.asOf));
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => console.error(e.message));
    let saves = 0, interrupt = false, missing = false;
    const webinarRows = [
      { slug: "an-introduction-to-performance-nutrition", recorded_registrations: 17, server_completions: 4 },
      { slug: "post-workout-nutrition", recorded_registrations: 6, server_completions: 3 },
    ];
    await context.route("**/api/admin/**", async (route) => {
      const request = route.request(), u = new URL(request.url()), q = u.searchParams;
      const reply = (json) => route.fulfill({ json });
      if (u.pathname === "/api/admin/members") {
        if (interrupt) return route.fulfill({ status: 503, json: {} });
        return reply(m.membership(data, missing ? null : registrations, q));
      }
      if (u.pathname === "/api/admin/marketing/advertising") {
        const level = q.get("adset") ? "Ad" : q.get("campaign") ? "Ad set" : "Campaign";
        return reply({groups:[{currency:"AED",sources:[{completed:data.asOf,freshness:"fresh",path:[],timezone:"Asia/Dubai"}],
          values:{spend:45.25},entities:[{id:"12",name:level+" example",values:{spend:45.25,impressions:800,clicks:20,outcomes:{}}}]}]});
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
          directory: [{id:"00000000-0000-4000-a000-000000000007",full_name:"Casey Example"}],
          commitments: expenses.business(source,from,to,target).committed,
          business: q.has("business") ? expenses.business(source, from, to, target) : undefined,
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
            ? [webinarRows[0], { ...webinarRows[1], recorded_registrations: null, server_completions: null }] : webinarRows });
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
        if (i === 0 || i === 5) {
          const tiles = page.locator("main button[aria-expanded]:has(>span:first-child)");
          assert.equal(await tiles.count(), i === 0 ? 8 : 6);
          const tops = await tiles.evaluateAll((buttons) => buttons.map((el) => el.offsetTop));
          assert.deepEqual(tops, [...tops].sort((a, b) => a - b), "Visual order follows keyboard order");
          if (width === 1440) {
            assert.deepEqual(Object.values(Object.groupBy(tops, (y) => y)).map((a) => a.length),
              i === 0 ? [4, 4] : [3, 3]);
            assert.ok((await tiles.first().boundingBox()).height >= 165);
          }
          if (i === 5) {
            for (const j of [0, 1, 2, 3]) assert.match(await tiles.nth(j).innerText(), /AED/);
            for (const j of [4, 5]) assert.match(await tiles.nth(j).innerText(), /Unavailable/);
            assert.equal(await page.getByRole("button", { name: "Billings", exact: true }).getAttribute("aria-pressed"), "true");
            assert.equal(await page.getByRole("combobox", {name:"Display", exact:true}).inputValue(), "AED");
            assert.equal(await page.getByRole("combobox", {name:"Period",exact:true}).locator("option:checked").textContent(), "This Month");
            assert.match(await tiles.nth(2).innerText(), /Monthly Recurring Income/);
            assert.match(await tiles.nth(3).innerText(), /Billings less dated costs/);
            const report = f.calculate(source, [], "2026-12-01", "2026-12-28", "AED", "Billings");
            for (const [j, value] of [report.totals.income, report.totals.cost, report.totals.mrr, report.totals.surplus].entries()) {
              assert.equal(await tiles.nth(j).locator("strong").textContent(), f.money(value,"AED"));
            }
            await page.getByText(/Net profit unavailable/).waitFor();
          }
        }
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
          const expected = [["3", "2", "1"], ["12", "8"], ["17", "6", "7"], ["19", "13", "11"]];
          for (const [index, values] of expected.entries()) {
            assert.deepEqual(await groups.nth(index).locator("dd").allTextContents(), values);
            assert.equal(await groups.nth(index).locator("a").count(), 2);
          }
        }
        await shot(["users", "vip", "newsletter", "marketing", "leads", "finance"][i], width,
          [0, 1, 4, 5].includes(i) && width < 900);
        if (i === 4 && width === 390) {
          missing = true;
          await page.reload();
          await page.getByRole("button", { name: "Retry counts" }).waitFor();
          await page.getByText("Loading…", { exact: true }).first().waitFor({ state: "hidden" });
          assert.deepEqual(await page.locator("main article dd").allTextContents(),
            [...Array(5).fill("Unavailable"), "17", ...Array(5).fill("Unavailable")]);
          missing = false;
          await page.getByRole("button", { name: "Retry counts" }).click();
          await page.locator("main article").last().getByText("11", { exact: true }).waitFor();
        }
        if (i === 0 && [1440, 390].includes(width)) {
          const cards = page.locator("main button[aria-expanded]");
          assert.equal(await cards.count(), 8);
          assert.match(await cards.nth(5).innerText(), /2 paid orders/);
          assert.equal(await cards.nth(5).locator("strong").textContent(), "1");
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
            if (j === m.vipCard) {
              assert.equal(n, 2);
              await detail.getByText("Personal coaching · Not designated", { exact: true }).waitFor();
              await summaries.nth(1).locator("summary").first().click();
              await detail.getByText("Personal coaching · Designated", { exact: true }).waitFor();
              assert.match(await summaries.nth(1).innerText(), /Monthly · AED 600/);
            }
            if (j === 2) {
              await detail.getByRole("button", { name: /^Monthly/ }).click();
              await detail.getByText("11 of 15 records", { exact: true }).waitFor();
              await detail.getByRole("button", { name: "Clear filters" }).click();
              await detail.getByText("15 of 15 records", { exact: true }).waitFor();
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
          assert.match(await cards.nth(6).innerText(), /Unavailable/);
          interrupt = false;
          await page.getByRole("button", { name: "Refresh", exact: true }).click();
          await page.locator("summary").filter({ hasText: "Demo member 20" }).first().waitFor();
        }
        if (i === 5 && width === 1440) {
          for (
            const title of [
              "Total Revenue",
              "Total Costs",
              "Provisional operating result",
              "Profit Margin",
              "Monthly Recurring Income",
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
    await page.goto(base + "/admin/finance");
    await page.getByRole("button",{name:"Business Subscriptions & Expenses"}).click();
    await page.getByText("Lifetime recorded",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Set up Kling AI"}).waitFor();
    await page.getByRole("button",{name:"Campaigns, ad sets & ads"}).click();
    await page.getByText("Campaign example").waitFor();
    for (const width of [1440,768,390,320]) {
      await page.setViewportSize({width,height:950});
      await shot("business",width,true);
    }
    await page.getByRole("button",{name:"View ad sets"}).click();
    await page.getByText("Ad set example").waitFor();
    await page.getByRole("button",{name:"View ads", exact:true}).click();
    await page.getByText("Ad example").waitFor();
    const plan = page.locator("summary").filter({hasText:"Demo hosting"}).first();
    await plan.click();
    await page.getByLabel("Net price").fill("95.50");
    await page.getByLabel("Terms evidence").fill("Demo contract");
    await page.getByRole("button",{name:"Save new terms"}).click();
    await page.getByRole("heading",{name:"Subscription register"}).waitFor();
    await plan.click();
    await page.getByText(/2027-01-01 · AED 95.50/).first().waitFor();
    await page.getByRole("button",{name:"Record cancellation"}).click();
    await page.getByLabel("Stop renewals from").fill("2027-02-01");
    await page.getByRole("button",{name:"Save cancellation"}).click();
    await page.getByText(/stops 2027-02-01/).waitFor();
    assert.equal(saves,4);
    await plan.click();
    await page.getByText("Expected renewals & matching invoices").click();
    await page.getByRole("button",{name:"Match invoice · 2027-01-01"}).click();
    assert.equal(await page.getByLabel("Amount",{exact:true}).inputValue(),"95.50");
    await page.getByLabel("Reference or receipt").fill("Jan-2027");
    await page.getByRole("button",{name:"Add entry",exact:true}).click();
    await page.getByText("Lifetime recorded",{exact:true}).waitFor();
    await page.getByRole("heading",{name:"Review new entry"}).waitFor({state:"detached"});
    assert.equal(saves,5);
    assert.equal(source.entries[0].body.cycle,"2027-01-01");
    console.log("PASS subscription revision, cancellation, invoice match and all advertising levels");
    await page.getByRole("button",{name:"Set up Kling AI"}).click();
    assert.equal(await page.getByLabel("Billing interval").inputValue(),"Monthly");
    assert.equal(await page.getByLabel("Supplier or source").inputValue(),"Kling AI");
    assert.equal(await page.getByLabel("Amount",{exact:true}).inputValue(),"");
    await page.getByRole("button",{name:"Close entry"}).click();
    await page.getByText("Review prepared supplier receipts",{exact:true}).click();
    const sample = {...source.entries[0].body, supplier:"Fixture mail", amount:"20", currency:"USD",
      subscription:undefined,cycle:undefined,reference:"fixture-receipt", date:"2026-12-01",paid:"2026-12-01",
      status:"Paid",interval:"Monthly",renewal:"2027-01-01",settledAED:"76.39",evidence:"Fixture receipt"};
    await page.getByLabel("Local entry package").setInputFiles({name:"sample.json",mimeType:"application/json",
      buffer:Buffer.from(JSON.stringify({entries:[sample]}))});
    await page.getByRole("button",{name:"Review invoice"}).click();
    assert.equal(saves,5);
    assert.equal(await page.getByLabel(/Settled AED/).inputValue(),"76.39");
    await page.getByRole("button",{name:"Add entry",exact:true}).click();
    await page.getByRole("button",{name:"Already recorded"}).waitFor();
    assert.equal(saves,6);
    assert.equal(source.entries[0].body.settledAED,"76.39");
    assert.equal(await page.getByRole("button",{name:"Already recorded"}).isDisabled(),true);
    console.log("PASS Kling setup without assumed price, receipt preview, single save and duplicate suppression");
    await page.getByRole("button",{name:"Sunny Webster Performance"}).click();
    await page.getByText("Add an existing user to SWP").click();
    const appUser = page.getByRole("combobox",{name:/^App user/});
    await appUser.selectOption("00000000-0000-4000-a000-000000000007");
    await page.getByLabel("Original USD per month").fill("75.00");
    await page.getByLabel("Start or first confirmed date").fill("2026-12-28");
    await page.getByLabel("Agreement evidence").fill("Fixture agreement");
    await page.getByRole("button",{name:"Add SWP client"}).click();
    const client=page.locator("summary").filter({hasText:"Casey Example"}).first();
    await client.waitFor();
    assert.match(await client.innerText(), /275.44/);
    await client.click();
    for(const width of [1440,390]) {
      await page.setViewportSize({width,height:950});
      await shot("swp",width,true);
    }
    await page.getByRole("button",{name:"Record SWP invoice or payment"}).click();
    await page.getByLabel("Amount",{exact:true}).fill("75");
    await page.getByLabel("Reference or receipt").fill("Example-01");
    await page.getByLabel("Receipt or invoice evidence").fill("Mock receipt");
    await page.getByRole("button",{name:"Add entry",exact:true}).click();
    await page.getByRole("heading",{name:"Review new entry"}).waitFor({state:"detached"});
    assert.equal(source.entries[0].body.status,"Pending");
    assert.equal(source.entries[0].body.agreement,source.entries[1].id);
    await client.click();
    await page.getByText("Edit rate, dates or end agreement").click();
    await page.getByLabel("Remove from recurring value from").fill("2026-12-28");
    await page.getByRole("button",{name:"Save agreement"}).click();
    await page.getByText(/Former · Linked/).waitFor();
    console.log("PASS SWP existing user, AED rate, payment evidence and commercial removal");
    source.ads = [];
    // Empty register, mixed currencies and missing FX must coexist on the same report.
    const term = source.sales[0];
    source.entries = [];
    source.sales = [
      { ...term, currency: "USD", amount: "29.99", renew: null },
      { ...term, key: "missing-rate", currency: "GBP", amount: "18" },
    ];
    await page.goto(base + "/admin/finance");
    const revenue = page.getByRole("button", { name: /Total Revenue/ });
    const recurring = page.getByRole("button", { name: /Monthly Recurring Income/ });
    await page.getByText("None recorded", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Billings", exact: true }).click();
    await page.getByText("None recorded", { exact: true }).waitFor();
    assert.match(await revenue.innerText(), /AED\s+110\.14/);
    assert.match(await revenue.innerText(), /Partial/);
    assert.match(await revenue.innerText(), /GBP/);
    assert.match(await recurring.innerText(), /1 renewal/);
    assert.match(await page.getByRole("button",{name:/Provisional operating result/}).innerText(), /Unavailable/);
    await page.getByRole("combobox", { name: "Display", exact: true }).selectOption("USD");
    await revenue.locator("strong").filter({ hasText: /USD\s+29\.99/ }).waitFor();
    await recurring.click();
    await page.getByRole("heading", { name: "Monthly Recurring Income", exact: true }).waitFor();
    await page.getByText("Renewal unknown · 1 line").waitFor();
    console.log("PASS partial revenue, original subtotals, currency switch and empty expense register");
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
