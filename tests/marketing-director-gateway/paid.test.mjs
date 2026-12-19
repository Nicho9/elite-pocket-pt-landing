import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { readInput, submitInput } from '../../src/lib/marketing-director/validation.mjs';
import * as wire from '../../services/marketing-director-mcp/lib/validation.mjs';
import { createReportingAdapter, resolveEvidence } from '../../src/lib/marketing-director/reporting.mjs';
import { recommendation } from '../../staging/marketing-mcp/test/contracts-fixture.mjs';
import { load } from '../helpers/marketing-director-harness.mjs';
import { paidFixture, result } from './paid-fixture.mjs';

const sections = ['paid_advertising'];
const inputs = { sections, paid_from: '2026-03-09', paid_to: '2026-03-10' };
const comparison = { paid_compare_from: '2026-03-07', paid_compare_to: '2026-03-08' };
const report = (args = {}, paid = paidFixture) => createReportingAdapter({ paid })(readInput.parse({ ...inputs, ...args }));
const read = async (...args) => (await report(...args)).sections.paid_advertising;
const metric = (data, name, family) => data.metrics.find(m => m.name === name && m.family === family);
const changed = patch => args => {
  const raw = paidFixture(args);
  patch(raw, args);
  return raw;
};

test('both strict schemas accept bounded local dates and reject overrides, write operations, bad ranges and forged evidence', () => {
  const valid = { ...inputs, ...comparison, paid_platform: 'meta', paid_page: 1 };
  assert.deepEqual(readInput.parse(valid), wire.readInput.parse(valid));
  for (const patch of [{ paid_from: '2026-02-30' }, { paid_from: '2026-03-11' }, { paid_to: undefined },
    { paid_compare_from: '2025-01-01' }, { paid_from: '2025-01-01' }, { account_id: '123' }, { rpc: 'meta_paid_sync_v1' },
    { paid_campaign: '123' }, { paid_adset: 'adset_' + 'a'.repeat(20) }, { paid_platform: 'other' }, { paid_page: 0 },
    { sections: ['traffic'] }, { paid_platform: 'apple', paid_campaign: 'campaign_' + 'a'.repeat(20) }, { budget: 1 }]) {
    for (const schema of [readInput, wire.readInput]) assert.equal(schema.safeParse({ ...valid, ...patch }).success, false);
  }
  for (const path of ['name', 'metrics/00/value', 'metrics/0/availability', 'metrics/0/change_from_comparison', '__proto__']) {
    const input = { idempotency_key: randomUUID(), ...recommendation(), supporting_evidence: [
      { report_id: randomUUID(), section: sections[0], metric_path: '/sources/0/data/' + path },
    ] };
    for (const schema of [submitInput, wire.submitInput]) assert.equal(schema.safeParse(input).success, false);
  }
});

test('consolidated and Meta reports match the dashboard on identical synthetic observations', async () => {
  const paid = load('lib/marketing/paidAdvertising.ts', {});
  const { buildReport } = load('lib/marketing/paidReport.ts', { './paidAdvertising': paid });
  const display = buildReport([{ ...paidFixture(), platform: 'meta', path: [] }]).groups[0].values;
  const all = await read(), meta = await read({ paid_platform: 'meta' });
  const data = all.sources[0].data;
  assert.equal(all.status, 'available');
  assert.equal(data.scope, 'consolidated');
  assert.deepEqual(data.metrics, meta.sources[0].data.metrics);
  assert.deepEqual(all.connections, { meta: 'connected', apple: 'disconnected', google: 'disconnected' });
  assert.equal(data.currency, 'AED');
  assert.equal(data.timezone, 'Asia/Dubai');
  assert.equal(data.coverage.days_observed, 2);
  assert.equal(data.coverage.historical_observations, 2);
  for (const key of ['spend', 'impressions', 'clicks', 'cpc', 'cpm', 'ctr', 'reach', 'frequency', 'links', 'visits']) {
    const m = metric(data, ({ links: 'link_clicks', visits: 'landing_page_views' })[key] ?? key);
    assert.equal(m.value == null ? null : Number(m.value), display[key]);
  }
  assert.equal(metric(data, 'reach').availability, 'non_additive');
  assert.equal(metric(data, 'landing_page_views').value, '0');
  assert.equal(metric(data, 'cost_per_result', 'result').value, '7.5');
  assert.deepEqual(data.metrics.filter(m => m.name === 'reported_count').map(m => [m.family, m.value]),
    [['result', '4'], ['action', '4'], ['conversion', '2']]);
  const single = (await read({ paid_to: inputs.paid_from })).sources[0].data;
  assert.equal(metric(single, 'reach').value, '40');
  assert.equal(metric(single, 'frequency').value, '1.25');
  assert.doesNotMatch(JSON.stringify(all), /8123456789|DO_NOT_RETURN|payload|account_id/);
});

test('date comparisons pair exact entities and monetary units, suppressing misleading changes', async () => {
  const pair = await read(comparison, changed(({ rows }, args) => {
    rows[0].metrics.spend = args.p_from === inputs.paid_from ? '10.20000000000000000001' : '19';
  }));
  const [current, prior, entity, earlier] = pair.sources.map(s => s.data);
  assert.equal(metric(current, 'spend').value, '30.30000000000000000001');
  assert.equal(metric(current, 'spend').change_from_comparison, '-8.79999999999999999999');
  assert.equal(metric(prior, 'spend').value, '39.1');
  assert.equal(entity.campaign_ref, earlier.campaign_ref);
  assert.equal(prior.period, 'comparison');
  assert.equal(metric(prior, 'active_campaigns_now'), undefined);
  for (const patch of [raw => { raw.partial = true; }, raw => { raw.rows[0].freshness = 'stale'; },
    raw => { raw.rows[0].updating = true; }, raw => { raw.rows.pop(); }]) {
    const section = await read(comparison, changed(patch));
    assert.equal(metric(section.sources[0].data, 'spend').change_from_comparison, undefined);
  }
  const sparse = await read(comparison, changed((raw, args) => {
    if (args.p_from !== inputs.paid_from) { raw.inventory = []; raw.rows = []; }
  }));
  assert.equal(sparse.status, 'partial');
  assert.equal(metric(sparse.sources[3].data, 'spend').value, null);
});

test('stable pages preserve full totals and authorize parent selections without passing caller identifiers', async () => {
  const calls = [];
  const paid = changed((raw, args) => {
    calls.push(args);
    if (raw.grain === 'campaign') for (let i = 0; i < 6; i++) raw.inventory.push({ ...raw.inventory[0], id: String(i) });
  });
  const first = await read({}, paid), second = await read({ paid_page: first.next_page }, paid);
  assert.equal(first.next_page, 2);
  assert.equal(second.next_page, null);
  assert.deepEqual(first.sources[0], second.sources[0]);
  const ids = [first, second].flatMap(r => r.sources.slice(1).map(s => s.data.campaign_ref));
  assert.equal(new Set(ids).size, 7);
  const paid_campaign = (await read()).sources[1].data.campaign_ref;
  const paid_adset = (await read({ paid_campaign }, paid)).sources[1].data.adset_ref;
  const ads = await read({ paid_campaign, paid_adset }, paid);
  assert.equal(ads.sources[1].data.grain, 'ad');
  assert.equal(ads.sources[1].data.campaign_name, 'Spring workshop');
  assert.deepEqual(calls.at(-1), { p_period: 'custom', p_from: inputs.paid_from, p_to: inputs.paid_to,
    p_campaign: '812345678901', p_adset: '812345678902' });
  const invalid = await read({ paid_campaign: 'campaign_' + 'b'.repeat(20) }, paid);
  assert.equal(invalid.status, 'unavailable');
  assert.equal(calls.at(-1).p_campaign, undefined);
});

test('unknown labels, unsupported and missing results, attribution windows, prices and empty ad values stay distinct', async () => {
  const section = await read({}, changed(({ rows, inventory }) => {
    inventory[0].name = 'private@example.com';
    rows[0].availability.cpc = 'unsupported';
    rows[1].metrics.results = [result('3', '1d_click'), { indicator: 'actions:lead', values: [] },
      { indicator: 'offsite_conversion.custom.812345678901', values: [{ value: '8', attribution_windows: null }] }];
    rows[1].metrics.actions = [];
  }));
  assert.doesNotMatch(JSON.stringify(section), /example|812345678901/);
  const data = section.sources[0].data;
  assert.equal(section.status, 'partial');
  assert.equal(data.outcomes.incomplete, true);
  assert.equal(metric(data, 'cpc').availability, 'unsupported');
  assert.equal(metric(data, 'landing_page_views').value, null);
  assert.deepEqual(data.metrics.filter(m => m.family === 'result').map(m => m.value), ['1', '9', '3', null]);
});

test('unmeasured ad results, unsupported costs and genuine zeros remain distinct', async () => {
  const missing = await read({}, changed(({ rows }) => {
    for (const r of rows) r.metrics.results = [{ indicator: 'actions:lead', values: [] }];
  }));
  const data = missing.sources[0].data;
  assert.equal(data.outcomes.families.result, 'unavailable');
  assert.equal(metric(data, 'reported_count', 'result'), undefined);
  const zero = (await read({}, changed(({ rows }) => {
    for (const r of rows) {
      r.metrics.results = [result('0')];
      r.metrics.attribution_setting = '7d_click_1d_view';
      r.availability.cost_per_result = 'unsupported';
    }
  }))).sources[0].data;
  assert.equal(metric(zero, 'reported_count', 'result').value, '0');
  assert.equal(metric(zero, 'cost_per_result', 'result').availability, 'unsupported');
});

test('incompatible currency, duplicate row, unexpected definition, missing RPC and disconnected platforms fail closed', async () => {
  let attempts = 0;
  for (const paid_platform of ['apple','google']) {
    const section = await read({ paid_platform }, () => { attempts++; });
    assert.equal(section.sources[0].reason, 'disconnected');
    assert.equal(section.sources[0].data, null);
  }
  assert.equal(attempts, 0);
  for (const mutate of [r => { r.rows[0].currency = 'USD'; }, r => { r.rows.push(r.rows[0]); },
    r => { r.rows[0].definition = 'other'; }, r => { r.rows[0].metrics.spend = '-1'; }, r => { r.grain = 'ad'; },
    () => { throw Error('DO_NOT_RETURN'); }]) {
    const section = await read({}, changed(mutate));
    assert.equal(section.status, 'unavailable');
    assert.doesNotMatch(JSON.stringify(section), /DO_NOT_RETURN/);
  }
});

test('paid evidence from real projection renders readable periods, attribution and exact AED values only', async () => {
  const r = await report(comparison);
  const data = r.sections.paid_advertising.sources[2].data;
  const ref = i => ({ section: sections[0], report_id: r.report_id, metric_path: '/sources/2/data/metrics/' + i + '/value' });
  const db = { query: async () => ({ rows: [{ body: r }] }) };
  const refs = [ref(0), ref(4), ref(5), ref(data.metrics.findIndex(m => m.family === 'result' && m.name === 'cost_per_result'))];
  const evidence = await resolveEvidence(db, refs, 'subject');
  const { presentEvidence } = load('lib/marketing/recommendationPresentation.ts', {});
  const display = evidence.map(presentEvidence);
  assert.deepEqual(display.map(d => d.value), ['AED 30.30', '0', '6%', 'AED 7.50']);
  assert.match(display[0].period, /Mar 2026.*Dubai/);
  assert.match(display[3].context, /Meta Ads.*Spring workshop.*7-day click/);
  assert.match(display[3].label, /Cost per result.*Leads/);
  assert.doesNotMatch(JSON.stringify(display), /campaign_|report_id|metrics|v26|actions:|DO_NOT_RETURN/);
  await assert.rejects(resolveEvidence(db, [ref(8)], 'subject'), /invalid_evidence/);
});
