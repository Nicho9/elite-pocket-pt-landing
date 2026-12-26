// Synthetic browser coverage only. Every API and external service is intercepted.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.VIP_BASE_URL || 'http://127.0.0.1:4381';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const owner = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000003';
const library = { id: '00000000-0000-4000-8000-000000000004', name: 'Fixture Squat', display_name: null, load_prescription_type: 'barbell_load', bilateral_unilateral: 'bilateral', instructions: null, video_url: null, thumbnail_url: null, exercise_family: null, movement_pattern: null };
const bike = { ...library, id: '00000000-0000-4000-8000-000000000005', name: 'Bike Erg', load_prescription_type: 'time' };
const person = { user_id: id, full_name: 'Avery Fixture', email: 'avery@example.test', designated_at: '2026-11-28' };
const prescription = { sets: 3, reps: 8, rpe: 7, rest_seconds: 60 };
function row(week) { return { id: `00000000-0000-4000-8000-00000000001${week}`, week_number: week, session_number: 1, block_order: 1, block_type: 'strength', block_name: 'Strength', session_goal: 'Lower body', phase_name: 'VIP coaching', exercise_order: 1, exercise_id: library.id, exercise_name: library.name, load_prescription_type: library.load_prescription_type, library, prescription_json: { ...prescription } }; }
const original = { profile: { id: '00000000-0000-4000-8000-000000000009', program_type: 'strength_conditioning', total_weeks: 2, days_per_week: 1, goal: 'performance' }, enrollment: { program_name: 'Synthetic coaching programme', start_date: '2026-12-07', training_days: ['mon'] }, exercises: [row(1), row(2)], conditioning: [], locked: [], version: 'a'.repeat(32), editable: true, draft_editable: true, publishing_protocol: 3, manual: true, reason: null };
const change = { action: 'update', kind: 'exercise', row_ref: 'r0', exercise_name: null, block_order: null, exercise_order: null, block_type: null, block_name: null, name: null, format: null, fields: [{ key: 'sets', value: 4, source: 'instruction', evidence: '4 sets' }], movements: null };
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) });
  const context = await browser.newContext(), page = await context.newPage(); page.setDefaultTimeout(15000);
  const errors = [], unexpected = [], calls = []; let programme = structuredClone(original), saves = 0, mode = 'normal', pending = null;
  const user = { id: owner, email: 'admin@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }, now = Math.floor(Date.now() / 1000);
  const token = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: owner, aud: 'authenticated', exp: now + 3600 })).toString('base64url')}.fixture`;
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === new URL(base).origin && url.pathname === "/api/marketing/status" && req.method() === "GET")
      return json({consent:null,withdrawalPending:false});
    if (url.hostname === "vip-fixture.invalid" || url.hostname.endsWith('.supabase.co')) {
      if (url.pathname === '/auth/v1/token') return json({ access_token: token, refresh_token: 'fixture', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user });
      if (url.pathname === '/auth/v1/user') return json(user);
      if (url.pathname === '/rest/v1/User') return json({ ...user, role: 'admin' });
      unexpected.push(url.pathname); return route.abort();
    }
    if (url.origin !== new URL(base).origin) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      calls.push([req.method(), url.pathname]); assert.match(req.headers().authorization || '', /^Bearer /);
      const tail = url.pathname.slice('/api/admin/vip-clients'.length);
      if (tail === '/access') return json({ actorId: owner });
      if (tail === `/${id}`) return json({ client: person });
      if (tail === '') return json({ items: [person], page: 1, hasMore: false });
      if (tail === `/${id}/exercises`) return json({ items: [library] });
      if (tail === `/${id}/training/assistant`) {
        const body = req.postDataJSON(); assert.equal(body.week, 1); assert.equal(body.session, 1); assert.equal(body.rows.length, mode === 'new' ? 0 : 1);
        if (mode === 'fail') return json({ error: 'Synthetic AI failure. Your draft is kept.' }, 502);
        if (mode === 'new') {
          const field = (key, value, evidence) => ({ key, value, source: 'instruction', evidence });
          const warmup = { ...change, action: 'add', row_ref: null, exercise_name: 'BikeErg', block_type: 'warmup', block_name: 'Warm-up', fields: [field('duration_seconds', 300, '5 minutes')] };
          const strength = { ...warmup, exercise_name: library.name, block_type: 'strength', block_name: 'Strength', fields: [field('sets', 4, '4 sets'), field('reps', 6, '6 reps'), field('rpe', 8, 'RPE 8'), field('rest_seconds', 120, '2 minutes rest')] };
          const conditioning = { ...warmup, kind: 'conditioning', exercise_name: null, block_type: null, block_name: 'Conditioning', name: 'BikeErg Zone 2', format: 'steady', fields: [field('duration_minutes', 10, '10 minutes'), field('_vip_coach_instructions', 'Zone 2', 'Zone 2')], movements: [{ exercise_name: 'BikeErg', target: '10 minutes', calories: null }] };
          return json({ preview: { plan: { summary: 'New workout with a continuous warm-up and Zone 2 conditioning', session_name: 'Lower Body Strength', unsupported: [], changes: [warmup, strength, conditioning] }, matches: [ { name: 'BikeErg', status: 'exact', candidates: [bike], selectedId: bike.id }, { name: library.name, status: 'exact', candidates: [library], selectedId: library.id } ] } });
        }
        const current = structuredClone(change), matches = [];
        if (mode === 'range') current.fields = [{ key: 'reps_range', value: [6, 8], source: 'instruction', evidence: '6–8 reps' }];
        if (mode === 'conditioning') {
          Object.assign(current, { action: 'add', kind: 'conditioning', row_ref: null, name: 'Fixture intervals', format: 'intervals', fields: Object.entries({ rounds: 5, work_seconds: 60, rest_seconds: 30, target_rpe: 7 }).map(([key, value]) => ({ key, value, source: 'instruction', evidence: body.instructions })), movements: [{ exercise_name: library.name, target: '3 reps', calories: null }] });
          matches.push({ name: library.name, status: 'exact', candidates: [library], selectedId: library.id });
        }
        if (mode === 'missing' || mode === 'ambiguous') {
          Object.assign(current, { action: 'add', row_ref: null, exercise_name: 'Squat', block_type: 'strength', block_name: 'Strength', fields: mode === 'missing' ? [] : Object.entries(prescription).map(([key, value]) => ({ key, value, source: 'instruction', evidence: body.instructions })) });
          matches.push({ name: 'Squat', status: 'ambiguous', candidates: [library], selectedId: null });
        }
        const reply = () => json({ preview: { plan: { summary: 'Synthetic workout proposal', session_name: null, unsupported: [], changes: [current] }, matches } });
        if (mode === 'delayed') { pending = reply; return; } return reply();
      }
      if (tail === `/${id}/training`) {
        if (req.method() === 'PUT') { saves++; const body = req.postDataJSON(); programme = { ...programme, ...body.document, version: 'b'.repeat(32) }; }
        return json({ programme });
      }
      unexpected.push(url.pathname); return route.abort();
    }
    return route.continue();
  });
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  try {
    await page.goto(`${base}/login`);
    await page.waitForFunction(() => { const el = document.querySelector('input[type="email"]'); return el && Object.keys(el).some(k => k.startsWith('__reactProps')); });
    await page.getByLabel('Email', { exact: true }).fill('admin@example.test'); await page.getByLabel('Password', { exact: true }).fill('fixture-password');
    await page.getByRole('button', { name: 'Log in', exact: true }).click(); await page.waitForURL('**/admin/portal');
    await page.goto(`${base}/admin/vip-clients/${id}/training`);
    await page.getByLabel('Working sets', { exact: true }).waitFor();
    const assistant = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: 'AI Programming Assistant' }) });
    await assistant.locator('summary').click();
    const input = assistant.getByLabel('Coaching instructions'), generate = assistant.getByRole('button', { name: 'Generate preview', exact: true }), apply = assistant.getByRole('button', { name: 'Apply to programme', exact: true });
    await input.fill('Change the squat to 4 sets. Keep other values.'); await generate.click(); await apply.waitFor();
    assert.equal(await assistant.getByText('Current', { exact: true }).count(), 1); assert.equal(await assistant.getByText('Proposed', { exact: true }).count(), 1);
    assert.equal(await page.getByLabel('Working sets', { exact: true }).inputValue(), '3'); assert.equal(saves, 0);
    await assistant.getByRole('button', { name: 'Discard preview', exact: true }).click(); assert.equal(await apply.count(), 0); assert.equal(saves, 0);
    await generate.click(); await apply.click(); await assistant.getByText(/Applied to this local draft/).waitFor();
    assert.equal(await page.getByLabel('Working sets', { exact: true }).inputValue(), '4'); assert.equal(saves, 0);
    await page.getByLabel('Training week').selectOption('2'); assert.equal(await page.getByLabel('Working sets', { exact: true }).inputValue(), '3'); await page.getByLabel('Training week').selectOption('1');
    await assistant.locator('summary').click();
    await input.fill('Change the squat to 4 sets.'); mode = 'delayed'; await generate.click();
    await page.getByLabel('Repetitions', { exact: true }).fill('11');
    for (let i = 0; i < 100 && !pending; i++) await page.waitForTimeout(20); assert.ok(pending); await pending(); pending = null;
    await assistant.getByText(/draft changed during AI generation/).waitFor(); assert.equal(await apply.count(), 0); assert.equal(await page.getByLabel('Repetitions', { exact: true }).inputValue(), '11');
    mode = 'normal'; await generate.click(); await apply.waitFor(); await page.getByLabel('Repetitions', { exact: true }).fill('12');
    await assistant.getByText(/preview is stale/).waitFor(); assert.equal(await apply.isDisabled(), true); await assistant.getByRole('button', { name: 'Discard preview', exact: true }).click();
    mode = 'fail'; await generate.click(); await assistant.getByText('Synthetic AI failure. Your draft is kept.').waitFor(); assert.equal(await page.getByLabel('Repetitions', { exact: true }).inputValue(), '12'); assert.equal(saves, 0);
    mode = 'range'; await input.fill('Change the squat to 6–8 reps.'); await generate.click(); await apply.waitFor();
    await assistant.getByText(/cannot be preserved by the current mobile publishing contract/).waitFor(); assert.equal(await apply.isDisabled(), true);
    assert.equal(await page.getByLabel('Repetitions', { exact: true }).inputValue(), '12'); assert.equal(saves, 0);
    await assistant.getByRole('button', { name: 'Discard preview', exact: true }).click();
    await input.fill('Change the squat to 4 sets.');
    mode = 'missing'; await generate.click(); await apply.waitFor(); assert.equal(await apply.isDisabled(), true);
    await assistant.getByLabel(/Squat · Ambiguous exercise/).selectOption(library.id);
    await assistant.getByText('Missing prescription values', { exact: true }).waitFor(); assert.equal(await apply.isDisabled(), true);
    await assistant.getByLabel(/Keep these values blank/).check(); assert.equal(await apply.isEnabled(), true);
    await assistant.getByRole('button', { name: 'Discard preview', exact: true }).click();
    mode = 'normal'; await generate.click(); await apply.waitFor();
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 1100 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Overflow at ${width}`);
      await page.evaluate(() => window.scrollTo(0, 0));
      if (process.env.VIP_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.VIP_SCREENSHOT_DIR}/ai-programming-${width}.png`, fullPage: true });
    }
    programme.locked = [{ week_number: 1, session_number: 1, reason: 'Workout completed' }]; await apply.click();
    await assistant.getByText(/now locked or has recorded activity/).waitFor(); assert.equal(await page.getByLabel('Repetitions', { exact: true }).inputValue(), '12'); assert.equal(saves, 0);
    programme.locked = []; await apply.click(); await assistant.getByText(/Applied to this local draft/).waitFor();
    mode = 'conditioning'; await input.fill('Add 5 intervals of Fixture Squat for 3 reps, 60 seconds work, 30 seconds rest, RPE 7.'); await generate.click(); await apply.click(); await assistant.getByText(/Applied to this local draft/).waitFor();
    assert.equal(saves, 0); await page.getByRole('button', { name: 'Save programme', exact: true }).click();
    await page.getByText('Saved. The programme is available through the existing mobile workout screens.').waitFor(); assert.equal(saves, 1); assert.equal(programme.exercises.find(r => r.week_number === 2).prescription_json.sets, 3);
    assert.equal(programme.exercises.find(r => r.week_number === 1).prescription_json.reps, 12);
    assert.equal(programme.conditioning.length, 1);
    const rx = programme.conditioning[0].prescription_json;
    assert.equal(rx.structure.rounds, 5); assert.equal(rx.structure.movements[0].exercise_id, library.id);
    for (const text of ['5 intervals', 'Fixture Squat: 3 reps', 'Work 60 s', 'Rest 30 s', 'RPE 7']) assert.ok(rx.prescription_line.includes(text), text);
    // Exercise the new-session presentation and draft transfer without another Save.
    await page.getByRole('button', { name: 'Remove exercise', exact: true }).click();
    await page.getByRole('button', { name: 'Remove conditioning', exact: true }).click();
    mode = 'new'; await input.fill('Warm-up: 5 minutes BikeErg.\nFixture Squat: 4 sets of 6 reps, RPE 8, 2 minutes rest.\nConditioning: 10 minutes BikeErg, Zone 2.'); await generate.click(); await apply.waitFor();
    assert.equal(await apply.isEnabled(), true); assert.equal(await assistant.getByRole('checkbox').count(), 0);
    const compact = assistant.getByRole('region', { name: 'Workout preview', exact: true }); await compact.waitFor();
    assert.equal(await compact.locator('article').count(), 3); assert.match(await compact.innerText(), /300/); assert.match(await compact.innerText(), /Zone 2/);
    assert.equal(await assistant.getByText('Current', { exact: true }).count(), 0); assert.equal(await assistant.getByText('New row', { exact: true }).count(), 0);
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 1100 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Compact preview overflow at ${width}`);
      if (process.env.VIP_SCREENSHOT_DIR) { await compact.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.VIP_SCREENSHOT_DIR}/ai-compact-${width}.png` }); }
    }
    await apply.click(); await assistant.getByText(/Applied to this local draft/).waitFor();
    assert.equal(await page.getByLabel('Warm-up sets', { exact: true }).inputValue(), '1');
    assert.equal(await page.getByLabel('Duration (seconds)', { exact: true }).inputValue(), '300');
    assert.equal(await page.getByLabel('Working sets', { exact: true }).inputValue(), '4');
    assert.equal(await page.getByLabel('Rest (seconds)', { exact: true }).nth(1).inputValue(), '120'); assert.equal(saves, 1);
    assert.deepEqual(errors, []); assert.deepEqual(unexpected, []); assert.equal(calls.filter(([method]) => method === 'PUT').length, 1);
    console.log('PASS: preview, discard, draft-only apply, unchanged sessions, stale generation/preview, failed API draft retention, ambiguous/missing resolution, mobile-incompatible range protection, conditioning logging payload, fresh completion protection, explicit Save, compact new-session preview, exact conversions, single-set warm-up, Zone 2, desktop/mobile layouts.');
  } catch (error) { console.error({ url: page.url(), errors, unexpected, calls, text: (await page.locator("body").innerText()).slice(0, 6000) }); if (process.env.VIP_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.VIP_SCREENSHOT_DIR}/failure.png`, fullPage: true }); throw error; } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
