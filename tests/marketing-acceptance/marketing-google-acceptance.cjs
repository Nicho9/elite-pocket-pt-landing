const assert = require("node:assert/strict");
const { chromium } = require("./browser-tools/node_modules/playwright");
const base = "http://localhost:43100";

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  });

  try {
    const context = await browser.newContext({
      serviceWorkers: "block"
    });

    await context.route("**/*", route => {
      const origin = new URL(route.request().url()).origin;
      return [
        base,
        "http://127.0.0.1:43101"
      ].includes(origin)
        ? route.continue()
        : route.abort();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(30000);

    await page.goto(base + "/privacy");

    await page.getByRole("button", { name: "Privacy preferences", exact: true }).click();
    const accepted = page.waitForResponse(response =>
      response.url().endsWith("/api/marketing/consent") &&
      response.request().method() === "POST"
    );

    await page.getByRole("button", {
      name: "Allow attribution",
      exact: true
    }).click();

    assert.equal((await accepted).status(), 200);

    const status = await context.request.get(
      base + "/api/marketing/status"
    );

    assert.equal((await status.json()).consent, "accepted");

    console.log("PASS: optional consent accepted");

    assert.ok((await context.cookies()).some(cookie =>
      cookie.name === "eppt_marketing_session" &&
      cookie.httpOnly
    ));

    console.log("PASS: protected marketing session established");

    const touch = page.waitForResponse(response =>
      response.url().endsWith("/api/marketing/touch") &&
      response.request().method() === "POST"
    );

    await page.goto(
      base + "/?utm_source=facebook" +
      "&utm_medium=paid_social" +
      "&utm_campaign=browser_acceptance" +
      "&campaign_id=synthetic-campaign" +
      "&adset_id=synthetic-adset" +
      "&ad_id=synthetic-ad" +
      "&fbclid=synthetic-click"
    );

    const recorded = await touch;

    assert.equal(recorded.status(), 200);
    assert.equal((await recorded.json()).recorded, true);

    console.log("PASS: consented campaign touchpoint recorded");

    const payload = recorded.request().postDataJSON();

    assert.equal(payload.advertising.campaignId, "synthetic-campaign");
    assert.equal(payload.advertising.adsetId, "synthetic-adset");
    assert.equal(payload.advertising.adId, "synthetic-ad");
    assert.equal(payload.advertising.fbclid, "synthetic-click");

    console.log("PASS: advertising identifiers transmitted");

    const google = page.locator('a[href*="play.google.com"]').first();

    await google.scrollIntoViewIfNeeded({ timeout: 10000 });

    await google.evaluate(el => {
      el.addEventListener(
        "click",
        event => event.preventDefault(),
        { once: true }
      );
    });

    const bounds = await google.boundingBox();

    assert.ok(bounds);

    await page.mouse.click(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2
    );

    console.log("Google Play click dispatched");

    await page.waitForTimeout(1500);


    await page.goto(base + "/privacy");

    await page.getByRole("button", {
      name: "Privacy preferences",
      exact: true
    }).click();

    const withdrawn = page.waitForResponse(response =>
      response.url().endsWith("/api/marketing/consent") &&
      response.request().method() === "POST"
    );

    await page.getByRole("button", {
      name: "Decline optional",
      exact: true
    }).click();

    assert.equal((await withdrawn).status(), 200);

    const preference = await context.request.get(
      base + "/api/marketing/status"
    );

    assert.equal((await preference.json()).consent, "declined");

    console.log("PASS: consent withdrawal successful");

    const denied = await context.request.post(
      base + "/api/marketing/touch",
      {
        headers: { Origin: base },
        data: payload
      }
    );

    assert.equal(denied.status(), 403);

    console.log("PASS: tracking rejected after withdrawal");
    console.log("PASS: consent-enabled browser acceptance");

  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
