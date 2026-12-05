// Authentication regression gate for the shared management/newsletter/webinar guard.
// Local previews only; the shared fixture intercepts every service and API request.
const assert = require('node:assert/strict');
const { fixture, login, base, chromium } = require('./management-portal.browser.cjs');

async function enterPortal(page, destination = '') {
  await login(page, destination);
  await page.waitForURL(url => url.pathname === '/admin/portal', { waitUntil: 'load' });
}

async function event(page, type) {
  await page.evaluate(type => {
    const key = Object.keys(localStorage).find(key => /^sb-.+-auth-token$/.test(key));
    const channel = new BroadcastChannel(key);
    channel.postMessage({ event: type, session: JSON.parse(localStorage.getItem(key)) });
    setTimeout(() => channel.close(), 50);
  }, type);
}
function clean(state) {
  assert.deepEqual(state.unexpected, []);
  assert.deepEqual(state.pageErrors, []);
  assert.deepEqual(state.reactErrors, []);
}
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE });
  const results = [];
  try {
    // Exercise cold entry, previously signed-out management layouts and both
    // continuation destinations. No sleeps or direct navigation bypass login.
    for (let cycle = 0; cycle < 8; cycle++) {
      const { page, context, state } = await fixture(browser);
      console.log('Authentication cycle',cycle);
      const destination = cycle % 2 ? '/admin/webinars' : '/admin/newsletter';
      if (cycle % 3) {
        await page.goto(base + destination);
        await page.waitForURL(base + '/login');
        assert.equal(state.calls.length, 0);
      }
      await enterPortal(page, destination);
      try { await page.getByRole('heading', { name: 'Management portal', exact: true }).waitFor(); }
      catch (error) {
        console.error(JSON.stringify({cycle,url:page.url(),calls:state.calls,errors:state.pageErrors,body:await page.locator('body').innerText(),locks:await page.evaluate(()=>navigator.locks.query())},null,2));throw error;
      }
      assert.equal(await page.getByRole('link', { name: 'Continue to requested page' }).getAttribute('href'), destination);
      await page.getByRole('link', { name: 'Continue to requested page' }).click();
      await page.getByRole('heading', { name: destination.endsWith('webinars') ? 'Performance nutrition' : 'Newsletter', exact: true }).waitFor();
      clean(state); results.push({ cycle, destination, passed: true });
      await context.close();
    }
    {
      const { page, context, state } = await fixture(browser);
      await enterPortal(page); await page.getByRole('heading', { name: 'Management portal', exact: true }).waitFor();
      await page.goto(base + '/admin/webinars/webinar-1');
      await page.getByLabel('Webinar title', { exact: true }).waitFor();
      const roleReads = () => state.calls.filter(call => call.path === '/rest/v1/User').length;
      const before = roleReads();
      await event(page, 'SIGNED_IN');
      await page.waitForFunction(() => !!document.querySelector('input'));
      await page.getByLabel('Webinar title', { exact: true }).waitFor();
      assert.ok(roleReads() >= before);
      state.role = 'member'; await event(page, 'SIGNED_IN');
      await page.waitForURL(base + '/account');
      assert.equal(await page.getByLabel('Webinar title', { exact: true }).count(), 0);
      clean(state); results.push({ scenario: 'webinar revalidation and administrator revocation', passed: true });
      await context.close();
    }
    {
      const { page, context, state } = await fixture(browser);
      await enterPortal(page); await page.getByRole('heading', { name: 'Management portal', exact: true }).waitFor();
      state.roleFails = true;
      await page.goto(base + '/admin/webinars');
      await page.getByRole('button', { name: 'Try again', exact: true }).waitFor();
      assert.equal(await page.getByRole('heading', { name: 'Performance nutrition', exact: true }).count(), 0);
      state.roleFails = false; await page.getByRole('button', { name: 'Try again', exact: true }).click();
      await page.getByRole('heading', { name: 'Performance nutrition', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await page.waitForURL(base + '/login');
      clean(state); results.push({ scenario: 'role failure, explicit retry and genuine sign-out', passed: true });
      await context.close();
    }
    {
      const { page, context, state } = await fixture(browser);
      await enterPortal(page); await page.getByRole('heading', { name: 'Management portal', exact: true }).waitFor();
      await context.route('**/auth/v1/token?grant_type=refresh_token', route => route.fulfill({
        status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'refresh_token_not_found', message: 'Invalid refresh token' }),
      }));
      await page.evaluate(() => {
        const key = Object.keys(localStorage).find(key => /^sb-.+-auth-token$/.test(key));
        const session = JSON.parse(localStorage.getItem(key)); session.expires_at = Math.floor(Date.now() / 1000) - 10;
        localStorage.setItem(key, JSON.stringify(session));
      });
      await page.goto(base + '/admin/webinars');
      await page.waitForURL(base + '/login');
      assert.equal(await page.getByRole('heading', { name: 'Performance nutrition', exact: true }).count(), 0);
      clean(state); results.push({ scenario: 'expired session and rejected refresh', passed: true });
      await context.close();
    }
    console.log(JSON.stringify({ result: 'passed', results }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
