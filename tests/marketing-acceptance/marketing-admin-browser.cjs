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
      serviceWorkers: "block",
      viewport: { width: 1440, height: 1000 }
    });

    await context.route("**/*", route => {
      const url = new URL(route.request().url());

      if ([
        base,
        "http://127.0.0.1:43101"
      ].includes(url.origin)) {
        return route.continue();
      }

      return route.abort();
    });

    await context.addInitScript(() => {
      localStorage.setItem(
        "sb-127-auth-token",
        JSON.stringify({
          access_token: "fixture-admin",
          refresh_token: "fixture-refresh",
          token_type: "bearer",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          expires_in: 3600,
          user: {
            id: "11111111-1111-4111-8111-111111111111",
            email: "admin@example.invalid",
            aud: "authenticated",
            role: "authenticated",
            app_metadata: {},
            user_metadata: {},
            created_at: "2026-01-01T00:00:00Z"
          }
        })
      );
    });

    const page = await context.newPage();
    page.setDefaultTimeout(30000);

    const errors = [];
    page.on("pageerror", error => errors.push(error.message));

    await page.goto(base + "/admin/marketing", {
      waitUntil: "domcontentloaded",
      timeout: 60000
    });

    for (const heading of [
      "Marketing",
      "Acquisition overview",
      "Commercial performance",
      "System health",
      "Campaign history"
    ]) {
      await page.getByRole("heading", {
        name: heading,
        exact: true
      }).waitFor();
    }

    console.log("PASS: marketing dashboard rendered");

    await page.getByLabel("Campaign name", {
      exact: true
    }).fill("Browser acceptance campaign");

    await page.getByRole("button", {
      name: "Generate tracking link",
      exact: true
    }).click();

    await page.locator("#tracking-link").waitFor();

    const link = await page.locator("#tracking-link").inputValue();

    assert.match(
      link,
      /^https:\/\/www\.elitepocketpt\.com\/go\/[0-9a-f-]{36}$/
    );

    console.log("PASS: campaign creation through administrator UI");

    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });

      await page.evaluate(() =>
        new Promise(resolve =>
          requestAnimationFrame(() =>
            requestAnimationFrame(resolve)
          )
        )
      );

      assert.ok(
        await page.evaluate(() =>
          document.documentElement.scrollWidth <= innerWidth
        ),
        "Dashboard overflow at " + width
      );

      console.log("PASS: responsive dashboard at " + width + "px");
    }

    assert.deepEqual(errors, []);
    console.log("PASS: no browser runtime errors");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
