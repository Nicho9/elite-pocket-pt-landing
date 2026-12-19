import { paidFixture } from './paid-fixture.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createTransport } from '../../services/marketing-director-mcp/lib/transport.mjs';
import { fixtures, recommendation, trafficFixture, at } from '../../staging/marketing-mcp/test/contracts-fixture.mjs';
import { createGateway } from '../../src/lib/marketing-director/gateway.mjs';
import { hash, randomSecret } from '../../src/lib/marketing-director/gateway-security.mjs';
import { createReportingAdapter, resolveEvidence } from '../../src/lib/marketing-director/reporting.mjs';
import { readInput } from '../../src/lib/marketing-director/validation.mjs';

const bytes = value => Buffer.byteLength(JSON.stringify(value));
const day = ago => new Date(Date.parse(at) - (ago + 1) * 86400000).toISOString().slice(0, 10);
const metric = (name, basis, value, ago, days = 1) => ({
  name, basis, value, unit: 'count', availability: 'available',
  period_from: basis === 'snapshot' ? null : day(ago + days - 1),
  period_to: basis === 'snapshot' ? null : day(ago), reporting_date: day(ago),
  observed_at: at, source_as_of: day(ago) + 'T20:00:00Z', last_attempt_at: at, retained: false,
  provenance: { cached: true, stale: false, syncPending: false, attribution: 'publish', providerReportingDate: day(ago) },
  payload: 'DO_NOT_RETURN',
});

// Match the incident's row count and raw byte volume using synthetic provider history.
// Only the excluded provider payload is padded. Projected bytes come from real fields.
const accounts = ['instagram','facebook','youtube','tiktok','facebook','instagram','linkedin'].map((platform, i) => ({
  ...fixtures.organic_account.account, platform, id: randomUUID(), name: 'Synthetic channel ' + (i + 1),
}));
const reports = accounts.map((account, i) => {
  const metrics = [];
  for (const name of ['views','reach','engagement','impressions','likes','comments','shares','clicks','saves',
    'follows','replays','averageWatchTime','totalWatchTime']) {
    for (let d = 59; d >= 0; d--) metrics.push({ ...metric('accounts.' + name, 'daily', d, d),
      unit: name.endsWith('WatchTime') ? 'seconds' : 'count' });
  }
  for (let d = 90; d >= 0; d--) metrics.push(metric('accounts.followers', 'snapshot', 500 + i - d, d));
  for (const days of [7,30,90]) for (const name of ['views','engagement','reach','clicks','likes','comments','shares','postCount']) {
    for (const ago of [days, 0]) metrics.push(metric('accounts.' + name, 'period', 120 + i + ago, ago, days));
  }
  metrics.push(...structuredClone(fixtures.organic_account.metrics.slice(1)),
    { ...metric('accounts.impressions', 'period', null, 0, 30), availability: 'unsupported' },
    { ...metric('accounts.saves', 'period', null, 0, 30), availability: 'unavailable' });
  for (let d = i === 6 ? 4 : 5; d >= 0; d--) metrics.push(metric('insights.views', 'daily', 10 + d, d));
  return { schema_version: 1, account, retrieved_at: at, metrics };
});
const rows = reports.flatMap(report => report.metrics);
const rawSize = () => rows.reduce((n, m) => n + bytes(m), 0);
rows.forEach(m => { m.payload = 'DO_NOT_RETURN'; });
const padding = 3631203 - rawSize();
rows.forEach((m, i) => { m.payload = 'DO_NOT_RETURN' + 'x'.repeat(Math.floor(padding / rows.length) + Number(i < padding % rows.length)); });

async function queryContract(name, { account } = {}) {
  if (name === 'organic_accounts') return { schema_version: 1, accounts: [...accounts, fixtures.organic_accounts.accounts[1]] };
  if (name === 'organic_account') return reports.find(report => report.account.id === account);
  return fixtures[name];
}
const adapter = createReportingAdapter({ queryContract, paid: paidFixture, traffic: trafficFixture, now: () => new Date(at) });

// Exercise both production request handlers in memory, with no external calls or database.
function harness() {
  const origin = 'https://fixture.invalid', resource = 'https://transport.invalid/mcp', gatewayKey = randomSecret();
  const state = { snapshots: new Map(), evidence: [] };
  const gateway = createGateway({ origin, resource, clientId: 'fixture', gatewayKeyHash: hash(gatewayKey) }, {
    authenticate: async () => ({ scopes: ['marketing:read', 'marketing:submit'] }),
    paid: paidFixture,
    source: async ({ p_section, p_account }) => ({ data: await queryContract(p_section, { account: p_account }) }),
    commitReport: async ({ p_report }) => { state.snapshots.set(p_report.report_id, p_report); return { ok: true }; },
    submit: async ({ p_payload }) => {
      state.evidence = await resolveEvidence({
        query: async (_, [id]) => ({ rows: [{ body: state.snapshots.get(id) }] }),
      }, p_payload.supporting_evidence, 'fixture');
      return { review_status: 'New', executes_actions: false };
    },
  }, { traffic: trafficFixture });
  const transport = createTransport({ gatewayKey, issuer: origin, resource, gateway: origin + '/api/internal/marketing-director' },
    (url, init) => gateway(new Request(url, init)));
  const call = async (input, name = 'get_marketing_report') => {
    const response = await transport(new Request(resource, {
      method: 'POST', headers: { authorization: 'Bearer ' + randomSecret(), 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }),
    }));
    assert.equal(response.status, 200);
    const body = await response.json();
    state.wireBytes = bytes(body);
    return body.result;
  };
  return { call, state };
}

// Conservative for these integer-valued fixtures. Include jsonb separator spaces,
// even counting commas and colons inside strings such as timestamps.
const storageBound = value => bytes(value) + (JSON.stringify(value).match(/[:,]/g)?.length ?? 0);

test('incident volume fits organic-only and full reports with seven complete account identities', async t => {
  assert.equal(rows.length, 6509);
  assert.equal(rawSize(), 3631203);
  const { call, state } = harness();
  for (const input of [{ sections: ['organic_social'] }, {}]) {
    const result = await call(input);
    assert.ok(!result.isError, result.content[0].text.slice(0, 150));
    const report = result.structuredContent;
    assert.deepEqual(JSON.parse(result.content[0].text), report);
    assert.deepEqual(report, state.snapshots.get(report.report_id));
    assert.equal(Object.keys(report.sections).length, input.sections ? 1 : 8);
    assert.ok(Object.values(report.sections).every(s => s.status === 'available'));
    assert.ok(bytes(report) <= 512 * 1024);
    assert.ok(storageBound(report) <= 1048576);
    assert.ok(state.wireBytes < 600 * 1024);
    assert.doesNotMatch(JSON.stringify(report.sections.organic_social.sources), /DO_NOT_RETURN|native_id|demographic|permission_missing|payload/);
    const { sources } = report.sections.organic_social;
    assert.deepEqual(sources.map(s => s.data.account.name), accounts.map(a => a.name));
    assert.deepEqual(sources.map(s => s.data.account.id), accounts.map(a => a.id));
    for (const [i, source] of sources.entries()) {
      const { metrics } = source.data;
      assert.equal(source.selection.eligible_measurements, reports[i].metrics.length - 3);
      assert.equal(source.selection.returned_measurements, metrics.length);
      assert.ok(bytes(source) <= 28 * 1024);
      const followers = metrics.filter(m => m.name === 'accounts.followers');
      for (const ago of [0,7,30,90]) {
        assert.equal(followers.find(m => m.reporting_date === day(ago)).value, 500 + i - ago);
      }
      for (const name of ['accounts.views', 'accounts.engagement', 'accounts.reach', 'accounts.postCount']) {
        for (const days of [7,30,90]) for (const ago of [0,days]) {
          const point = metrics.find(m => m.name === name && m.basis === 'period' &&
            m.period_to === day(ago) && m.period_from === day(ago + days - 1));
          assert.equal(point.value, 120 + i + ago);
          assert.equal(point.provenance.attribution, 'publish');
          assert.equal(point.source_as_of, day(ago) + 'T20:00:00Z');
        }
      }
      assert.equal(metrics.find(m => m.name === 'accounts.averageWatchTime').unit, 'seconds');
      assert.ok(metrics.some(m => m.availability === 'unsupported' && m.value === null));
      assert.ok(metrics.some(m => m.availability === 'unavailable' && m.value === null));
      assert.ok(metrics.some(m => m.availability === 'available' && m.value === 0));
      assert.ok(!metrics.some(m => m.availability === 'restricted' || m.name === 'instagram.views'));
    }
    t.diagnostic(JSON.stringify({ sections: Object.keys(report.sections).length, report: bytes(report),
      wire: state.wireBytes, storageUpperBound: storageBound(report), retained: sources.map(s => s.data.metrics.length) }));
  }
});

test('maximum 12 organic citations retain source context within both evidence limits', async t => {
  const { call, state } = harness();
  const report = (await call({})).structuredContent;
  const sources = report.sections.organic_social.sources;
  const largest = sources.reduce((a,b) => bytes(a) > bytes(b) ? a : b);
  const index = sources.indexOf(largest);
  const ref = k => ({ section: 'organic_social', report_id: report.report_id,
    metric_path: `/sources/${index}/data/metrics/${k}/value` });
  const indexes = largest.data.metrics.flatMap((m, i) => m.availability === 'available' ? [i] : []).slice(0, 12);
  const result = await call({ ...recommendation(report.report_id), idempotency_key: randomUUID(),
    supporting_evidence: indexes.map(ref) }, 'submit_marketing_recommendation');
  assert.equal(result.structuredContent.review_status, 'New');
  assert.equal(result.structuredContent.executes_actions, false);
  assert.equal(state.evidence.length, 12);
  assert.ok(bytes(state.evidence) < 512 * 1024);
  assert.ok(storageBound(state.evidence) < 600000);
  state.evidence.forEach((e, i) => {
    assert.deepEqual(e.source, largest);
    assert.equal(e.value, largest.data.metrics[indexes[i]].value);
  });
  for (const status of ['unsupported','unavailable']) {
    const unavailable = largest.data.metrics.findIndex(m => m.availability === status);
    assert.ok(unavailable >= 0);
    await assert.rejects(resolveEvidence({ query: async () => ({ rows: [{ body: report }] }) },
      [ref(unavailable)], 'fixture'), /invalid_evidence/);
  }
  t.diagnostic(JSON.stringify({ largestSource: bytes(largest), evidence: bytes(state.evidence), storageUpperBound: storageBound(state.evidence) }));
});

test('an existing seven-section request makes no paid call and preserves the previous business and organic projection', async () => {
  const legacy = readInput.parse({ sections: ['commercial', 'acquisition', 'newsletter', 'webinars', 'consultations', 'traffic', 'organic_social'] });
  let calls = 0;
  const oldClient = createReportingAdapter({ queryContract, traffic: trafficFixture, now: () => new Date(at),
    paid: () => { calls++; return paidFixture(); } });
  const original = await oldClient(legacy);
  assert.equal(calls, 0);
  const full = await oldClient(readInput.parse({}));
  assert.equal(calls, 1);
  for (const key of legacy.sections) assert.deepEqual(full.sections[key], original.sections[key]);
});

test('adding organic reporting does not change any non-organic source or definition', async () => {
  const input = readInput.parse({ acquisition_from: '2026-12-01', acquisition_to: '2026-12-07', traffic_period_days: 7 });
  const only = await adapter({ ...input, sections: input.sections.filter(s => s !== 'organic_social') });
  const full = await adapter(input);
  assert.equal(Object.keys(only.sections).length, 7);
  for (const [name, section] of Object.entries(only.sections)) assert.deepEqual(full.sections[name], section);
});

test('retained zeros survive later unavailable attempts, restricted measurements and mismatched accounts stay excluded', async () => {
  const current = { ...metric('accounts.followers', 'snapshot', 0, 1), retained: true, provenance: { stale: true, cached: true } };
  const attempt = { ...metric('accounts.followers', 'snapshot', null, 0), availability: 'unavailable' };
  const sample = { ...reports[0], metrics: [attempt, current, ...reports[0].metrics.filter(m => m.basis === 'daily').reverse(),
    metric('instagram.demographics.views', 'daily', 123456, 0)] };
  const read = createReportingAdapter({ queryContract: async name => name === 'organic_accounts'
    ? { schema_version: 1, accounts: accounts.slice(0, 2) } : sample });
  const { sources, status } = (await read({ sections: ['organic_social'] })).sections.organic_social;
  assert.equal(status, 'partial');
  assert.equal(sources[1].data, null);
  const metrics = sources[0].data.metrics;
  assert.doesNotMatch(JSON.stringify(metrics), /demographic/);
  const followers = metrics.filter(m => m.name === current.name);
  assert.equal(followers[0].availability, 'unavailable');
  assert.equal(followers[1].value, 0);
  assert.equal(followers[1].retained, true);
  assert.equal(followers[1].provenance.stale, true);
  assert.equal(followers[1].provenance.cached, true);
});

test('larger non-organic sections keep their space and the existing hard limit still applies', async () => {
  const campaign = { ...fixtures.newsletter[0], subject: 'x'.repeat(200) };
  const read = n => createReportingAdapter({
    queryContract: (name, args) => name === 'newsletter' ? Array(n).fill(campaign) : queryContract(name, args),
    traffic: trafficFixture,
  })(readInput.parse({}));
  const report = await read(800);
  assert.ok(bytes(report) <= 512 * 1024);
  assert.equal(report.sections.newsletter.sources[0].data.length, 800);
  const { sources } = report.sections.organic_social;
  assert.equal(sources.length, 7);
  sources.forEach((source, i) => {
    assert.ok(bytes(source) < 25 * 1024);
    assert.ok(source.data.metrics.some(m => m.name === 'accounts.followers' && m.value === 500 + i));
  });
  await assert.rejects(read(1500), /Report exceeds safe response limit/);
});

test('TikTok accepts long provider data-delay metadata without losing account analytics', async () => {
  const delay = "follower_count, following_count, likes_count and video_count are lifetime counters whose time series come from Zernio daily snapshots. video_views, likes, comments, shares and profile_views are TikTok's own daily account figures: the latest day available is yesterday and TikTok can take 24-48 hours to settle a day. Watch time, impression sources and account-level reach/impressions are not available on this endpoint.";

  assert.ok(delay.length > 240);

  const tiktok = reports.find(r => r.account.platform === 'tiktok');
  const original = tiktok.metrics;

  try {
    tiktok.metrics = original.map(m => ({
      ...m,
      provenance: { ...m.provenance, dataDelay: delay },
    }));

    const { call } = harness();
    const result = await call({ sections: ['organic_social'] });

    assert.ok(!result.isError);

    const section = result.structuredContent.sections.organic_social;
    assert.equal(section.status, 'available');
    assert.equal(section.sources.length, 7);

    const source = section.sources.find(
      s => s.data?.account?.platform === 'tiktok'
    );

    assert.ok(source);
    assert.equal(source.status, 'available');
    assert.ok(source.data.metrics.length > 0);
    assert.ok(source.data.metrics.some(
      m => m.provenance?.dataDelay === delay
    ));

    assert.ok(bytes(result.structuredContent) <= 512 * 1024);
  } finally {
    tiktok.metrics = original;
  }
});
