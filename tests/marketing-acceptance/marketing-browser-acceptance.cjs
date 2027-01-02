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
      viewport: { width: 1440, height: 900 }
    });

    await context.route("**/*", route => {
      const url = new URL(route.request().url());

      if (
        url.origin === base ||
        url.origin === "http://127.0.0.1:43101"
      ) {
        return route.continue();
      }

      return route.abort();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(20000);

    const errors = [];
    page.on("pageerror", error => errors.push(error.message));

    await page.goto(base, {
      waitUntil: "domcontentloaded",
      timeout: 60000
    });

    assert.equal(
      await page.getByRole("button", {
        name: "Allow attribution",
        exact: true
      }).count(), 0
    );

    assert.equal(
      await page.getByRole("button", {
        name: "Decline optional",
        exact: true
      }).count(), 0
    );

    console.log("PASS: homepage has no marketing consent interruption");

    const response = await context.request.get(
      base + "/api/marketing/status"
    );

    assert.equal(response.status(), 200);
    assert.equal((await response.json()).consent, "undecided");

    console.log("PASS: optional tracking is not enabled by default");

    const cookies = await context.cookies();

    assert.ok(!cookies.some(c =>
      c.name === "eppt_marketing_session"
    ));

    console.log("PASS: no individual marketing session without consent");

    const denied = await context.request.post(
      base + "/api/marketing/touch",
      {
        headers: {
          Origin: base,
          "Content-Type": "application/json"
        },
        data: {
          eventKey: "11111111-1111-4111-8111-111111111111"
        }
      }
    );

    assert.equal(denied.status(), 403);

    console.log("PASS: unconsented touchpoint rejected");

    await page.goto(base + "/privacy", {
      waitUntil: "domcontentloaded",
      timeout: 60000
    });

    await page.getByRole("heading", {
      name: "Your privacy preferences"
    }).waitFor();

    console.log("PASS: privacy preferences accessible");

    assert.deepEqual(errors, []);

    console.log("PASS: no browser runtime errors");
    console.log("PASS: public browser privacy acceptance complete");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
