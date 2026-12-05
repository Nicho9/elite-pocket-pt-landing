// Local-only browser regression. Shared fixtures block every real service write.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { fixture, login, base, chromium } = require("./management-portal.browser.cjs");
const output = process.env.PORTAL_SCREENSHOT_DIR;
const blueprint = require("./fixtures/post-workout-webinar.json");

async function authEvent(page, event) {
  await page.evaluate((event) => {
    const key = Object.keys(localStorage).find((key) => /^sb-.+-auth-token$/.test(key));
    if (!key) throw new Error("Fixture session not found");
    const channel = new BroadcastChannel(key);
    channel.postMessage({ event, session: JSON.parse(localStorage.getItem(key)) });
    setTimeout(() => channel.close(), 100);
  }, event);
}
async function title(page, expected) {
  await page.getByLabel("Webinar title", { exact: true }).waitFor();
  await page.waitForFunction((expected) => [...document.querySelectorAll("label")].find((e) => e.firstChild?.textContent === "Webinar title")?.querySelector("input")?.value === expected, expected);
}
async function screenshot(page, name, width) {
  await page.setViewportSize({ width, height: 1000 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: horizontal overflow at ${width}px`);
  if (output) { fs.mkdirSync(output, { recursive: true }); await page.screenshot({ path: path.join(output, `${name}-${width}.png`), fullPage: true, animations: "disabled" }); }
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) });
  try {
    const { page, context, state } = await fixture(browser);
    context.setDefaultTimeout(20_000);
    context.on("page", (p) => p.on("pageerror", (e) => state.pageErrors.push(e.message)));
    let acceptExit = true, dialogCount = 0;
    page.on("dialog", async (dialog) => { dialogCount++; await (acceptExit ? dialog.accept() : dialog.dismiss()); });
    for (const route of ["new", "webinar-1"]) { await page.goto(`${base}/admin/webinars/${route}`); await page.waitForURL(`${base}/login`); }
    assert.equal(state.calls.length, 0);
    await login(page); await page.getByRole("heading", { name: "Management portal" }).waitFor();
    await page.goto(`${base}/admin/webinars`); await page.getByRole("heading", { name: "Performance nutrition", exact: true }).waitFor();
    await page.getByLabel("Access filter").selectOption("vip"); assert.equal(await page.locator("article").count(), 1);
    await page.getByLabel("State filter").selectOption("draft"); await page.getByRole("heading", { name: "No matching webinars" }).waitFor();
    await page.getByLabel("Access filter").selectOption("all"); await page.getByLabel("State filter").selectOption("all");
    await screenshot(page, "webinar-catalogue", 1440);
    await page.getByRole("link", { name: "Create Webinar", exact: true }).click();
    await page.waitForURL(/\/admin\/webinars\/local-/);
    const draftURL = page.url();
    await page.getByLabel("Webinar title", { exact: true }).fill("Fuel your next performance");
    await page.getByLabel("Short description", { exact: true }).fill("Practical recovery nutrition, explained with clarity.");
    await page.getByLabel("Full description", { exact: true }).fill("Build a confident recovery routine.\n\nExplore the principles, then apply them to your training.");
    await page.getByLabel("Duration (minutes)").fill("35");
    await page.getByLabel("Access tier", { exact: true }).selectOption("vip");
    await page.getByLabel("Choose local image").setInputFiles({ name: "local-cover.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=", "base64") });
    assert.equal(await page.getByRole("button", { name: "Save to server" }).isDisabled(), true);
    for (const width of [1440, 768, 390, 320]) await screenshot(page, "webinar-details", width);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("tab", { name: "Content", exact: true }).click();
    await page.getByRole("button", { name: "Add first section" }).click();
    await page.getByLabel("Section title", { exact: true }).fill("Recovery foundations");
    await page.getByLabel("Section description", { exact: true }).fill("Understand the essentials before building your routine.");
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByLabel("Block title", { exact: true }).fill("Start with the whole day");
    await page.getByLabel("Educational text", { exact: true }).fill("Recovery begins with consistent nutrition.\n\nA useful lesson stays readable after switching tabs.");
    for (const kind of ["Image", "Infographic", "Video", "Dropdown"]) {
      await page.getByRole("button", { name: kind, exact: true }).click();
      const block = page.locator("details").nth(["Image", "Infographic", "Video", "Dropdown"].indexOf(kind) + 1);
      await block.locator("summary").click();
      await block.getByLabel("Block title", { exact: true }).fill(`${kind} lesson`);
      if (kind === "Image" || kind === "Infographic") await block.getByLabel("Image URL", { exact: true }).fill("/elite-pocket-pt-email-logo.png");
      if (kind === "Video") await block.getByLabel("Video URL", { exact: true }).fill("/core-stability-workout-demo.mp4");
      if (kind === "Dropdown") { await block.getByRole("button", { name: "Add dropdown item" }).click(); await block.getByLabel("Dropdown 1 title").fill("Apply it to your training"); await block.getByLabel("Dropdown 1 text").fill("Keep your plan practical and consistent."); }
    }
    await page.getByRole("button", { name: "+ Add section", exact: true }).click();
    await page.getByLabel("Section title", { exact: true }).fill("Your next steps");
    await page.getByRole("button", { name: "Duplicate section", exact: true }).click();
    assert.equal(await page.getByLabel("Section title", { exact: true }).inputValue(), "Your next steps (copy)");
    await page.getByRole("button", { name: "Move section 3 up", exact: true }).click();
    await page.getByRole("button", { name: "Remove section", exact: true }).click();
    await page.getByRole("navigation", { name: "Webinar sections", exact: true }).getByRole("button", { name: /Recovery foundations/ }).click();
    for (const width of [1440, 768, 390, 320]) await screenshot(page, "webinar-content", width);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("tab", { name: "Quizzes", exact: true }).click();
    await page.getByRole("button", { name: "+ Add question", exact: true }).click();
    await page.getByLabel("Question 1 text").fill("What helps build a useful recovery routine?");
    await page.getByLabel("Question 1 option 1", { exact: true }).fill("Consistency across the whole day");
    await page.getByLabel("Question 1 option 2", { exact: true }).fill("One isolated meal");
    await page.getByLabel("Question 1 correct answer").selectOption("0");
    await page.getByLabel("Answer explanation").fill("Start with your overall routine.");
    await page.getByRole("button", { name: "+ Add question", exact: true }).click();
    await page.getByLabel("Question 2 text").fill("Which approach is practical?");
    await page.getByLabel("Question 2 option 1", { exact: true }).fill("A consistent plan");
    await page.getByLabel("Question 2 option 2", { exact: true }).fill("No plan");
    await page.getByLabel("Question 2 correct answer").selectOption("0");
    await page.locator("article").filter({ has: page.getByRole("heading", { name: "Question 2", exact: true }) }).getByRole("button", { name: "Move up", exact: true }).click();
    assert.equal(await page.getByLabel("Question 1 text").inputValue(), "Which approach is practical?");
    for (const width of [1440, 390, 320]) await screenshot(page, "webinar-quizzes", width);
    await page.getByRole("tab", { name: "Publishing", exact: true }).click();
    await page.getByRole("radio", { name: /Scheduled Choose/ }).check();
    await page.getByLabel("Scheduled release").fill("2099-06-10T12:00");
    assert.equal(await page.getByRole("button", { name: "Publish webinar", exact: true }).isDisabled(), true);
    for (const width of [1440, 390, 320]) await screenshot(page, "webinar-publishing", width);
    await page.getByRole("tab", { name: "Insights", exact: true }).click();
    assert.equal(await page.locator('[data-metric="unavailable"]').count(), 2);
    await screenshot(page, "webinar-insights", 1440);
    await page.getByRole("button", { name: "Preview webinar", exact: true }).click();
    await page.locator("[data-webinar-preview]").getByRole("heading", { name: "Fuel your next performance", exact: true }).waitFor();
    await page.getByRole("button", { name: "Mobile", exact: true }).click();
    assert.ok((await page.locator('[data-viewport="mobile"]').boundingBox()).width <= 390);
    await page.getByRole("radio", { name: "A consistent plan", exact: true }).check();
    await page.getByRole("radio", { name: "Consistency across the whole day", exact: true }).check();
    await page.getByRole("button", { name: "Check answers", exact: true }).click();
    assert.ok((await page.getByText("Correct.", { exact: false }).count()) >= 2);
    await screenshot(page, "webinar-preview-mobile", 390);
    await page.getByRole("button", { name: "Desktop", exact: true }).click(); await screenshot(page, "webinar-preview-desktop", 1440);
    await page.getByRole("button", { name: "Back to editor", exact: true }).click();
    await page.getByRole("tab", { name: "Details", exact: true }).click(); await title(page, "Fuel your next performance");

    // Real background/foreground switching, followed by the actual Supabase
    // cross-tab auth notification path (not a test hook in application code).
    const background = await context.newPage(); await background.goto("about:blank"); await background.bringToFront(); await page.bringToFront(); await background.close();
    await title(page, "Fuel your next performance");
    await authEvent(page, "TOKEN_REFRESHED"); await title(page, "Fuel your next performance");
    const roleReads = state.calls.filter((c) => c.path === "/rest/v1/User").length;
    await authEvent(page, "SIGNED_IN");
    await page.waitForTimeout(300);
    await title(page, "Fuel your next performance");
    assert.ok(state.calls.filter((c) => c.path === "/rest/v1/User").length > roleReads, "Auth revalidation must actually execute");
    await page.reload(); await title(page, "Fuel your next performance");
    await page.getByText("Recovered your browser draft", { exact: true }).waitFor();
    await page.getByText("Reattach local file: local-cover.png", { exact: true }).waitFor();
    await page.getByRole("tab", { name: "Content", exact: true }).click();
    assert.match(await page.getByLabel("Educational text", { exact: true }).inputValue(), /after switching tabs/);
    await page.getByRole("tab", { name: "Quizzes", exact: true }).click(); assert.equal(await page.getByLabel("Question 1 text").inputValue(), "Which approach is practical?");
    await page.getByRole("tab", { name: "Details", exact: true }).click();

    const other = await context.newPage(); other.on("dialog", (d) => d.accept()); await other.goto(draftURL); await title(other, "Fuel your next performance");
    await other.getByLabel("Webinar title", { exact: true }).fill("Independent second-tab copy");
    await title(page, "Fuel your next performance");
    await page.getByLabel("Webinar title", { exact: true }).fill("First tab stays independent");
    await other.reload(); await title(other, "Independent second-tab copy");
    await page.reload(); await title(page, "First tab stays independent"); await other.close();
    await page.getByRole("button", { name: /Review browser recovery copies/ }).click();
    await page.getByRole("button", { name: /Independent second-tab copy/ }).first().click();
    await title(page, "Independent second-tab copy");
    await page.reload(); await title(page, "Independent second-tab copy");
    const exported = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export draft", exact: true }).click();
    assert.match((await exported).suggestedFilename(), /^webinar-local-.*\.json$/);

    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      window.restoreStorage = () => { Storage.prototype.setItem = original; };
      Storage.prototype.setItem = function(key, value) { if (key.startsWith("elite:management:webinar:")) throw new DOMException("Quota exceeded", "QuotaExceededError"); return original.call(this, key, value); };
    });
    await page.getByLabel("Webinar title", { exact: true }).fill("Retained even when storage fails");
    await page.getByRole("alert").filter({ hasText: "Browser recovery could not be updated" }).waitFor();
    await authEvent(page, "SIGNED_IN"); await page.waitForTimeout(300); await title(page, "Retained even when storage fails");
    await page.evaluate(() => window.restoreStorage());
    await page.getByLabel("Webinar title", { exact: true }).fill("Final saved browser draft");
    acceptExit = false; const beforeDialog = dialogCount;
    await page.getByRole("link", { name: "Webinars", exact: true }).last().click();
    assert.equal(page.url(), draftURL); assert.ok(dialogCount > beforeDialog);
    acceptExit = true; await page.getByRole("link", { name: "Webinars", exact: true }).last().click();
    await page.getByRole("heading", { name: "Final saved browser draft", exact: true }).waitFor();

    state.sections = [{ id: "existing-section", webinar_id: "webinar-1", title: "Existing lesson", description: "Original", sort_order: 1 }];
    state.blocks = [{ id: "existing-block", section_id: "existing-section", content_type: "text", title: "Original block", body: "Existing educational text", sort_order: 1 }];
    await page.getByRole("link", { name: "Open editor: Performance nutrition", exact: true }).click(); await title(page, "Performance nutrition");
    await page.getByRole("tab", { name: "Content", exact: true }).click();
    assert.equal(await page.getByLabel("Educational text", { exact: true }).inputValue(), "Existing educational text");
    await page.getByRole("tab", { name: "Details", exact: true }).click();
    await page.getByLabel("Webinar title", { exact: true }).fill("Local change to an existing source");
    await authEvent(page, "SIGNED_IN"); await page.waitForTimeout(300); await title(page, "Local change to an existing source");
    assert.equal(state.blocks[0].body, "Existing educational text");

    state.protectedPayload = { ...blueprint, webinar: { ...blueprint.webinar, id: "webinar-2" } };
    const childrenBefore = state.calls.filter((c) => /vip_webinar_sections|vip_webinar_section_content|vip_webinar_quiz_questions/.test(c.path)).length;
    await page.goto(`${base}/admin/webinars/webinar-2`);
    await page.getByLabel("Webinar title", { exact: true }).waitFor(); assert.equal(await page.getByLabel("Webinar title", { exact: true }).isDisabled(), true);
    await page.getByRole("tab", { name: "Content", exact: true }).click(); assert.equal(await page.getByRole("button", { name: "+ Add section", exact: true }).isDisabled(), true);
    assert.equal(state.calls.filter((c) => /vip_webinar_sections|vip_webinar_section_content|vip_webinar_quiz_questions/.test(c.path)).length, childrenBefore);
    await page.getByRole("button", { name: "Preview webinar", exact: true }).click(); await page.locator("[data-webinar-preview]").waitFor();
    assert.equal(await page.locator("[data-webinar-preview] > section").count(), 7);
    await screenshot(page, "webinar-blueprint-preview", 390);
    state.protectedDenied = true; await page.reload(); await page.getByText(/Its existing learner access must be verified/).waitFor();
    assert.equal(await page.locator("[data-webinar-editor]").count(), 0);
    await page.getByRole("button", { name: "Sign out", exact: true }).click(); await page.waitForURL(`${base}/login`);
    await page.waitForLoadState("networkidle");
    await login(page, "", "second-admin@example.test"); await page.getByRole("heading", { name: "Management portal" }).waitFor();
    await page.goto(draftURL); await title(page, "");
    assert.equal(await page.getByText("Final saved browser draft", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "Sign out", exact: true }).click(); await page.waitForURL(`${base}/login`); await page.waitForLoadState("networkidle");
    await login(page, "", "member@example.test"); await page.waitForURL(`${base}/account`);
    await page.goto(draftURL); await page.waitForURL(`${base}/account`); assert.equal(await page.locator("[data-webinar-editor]").count(), 0);
    assert.deepEqual(state.unexpected, []); assert.deepEqual(state.pageErrors, []); assert.deepEqual(state.reactErrors, []);
    assert.ok(state.calls.filter((c) => c.path.startsWith("/rest/")).every((c) => c.method === "GET"));
    console.log(JSON.stringify({ result: "passed", checks: ["catalogue filters", "all five editor tabs", "section duplication/reordering/removal", "all block types", "quiz authoring/reordering", "desktop/mobile preview", "no learner writes or emails", "actual tab switching", "TOKEN_REFRESHED and SIGNED_IN revalidation", "page reload recovery", "independent concurrent tab copies", "quota failure recovery", "unsaved navigation warning", "account-scoped drafts", "protected Blueprint and denied access", "responsive 1440/768/390/320 layouts"], services: "mocked only" }, null, 2));
    await context.close();
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
