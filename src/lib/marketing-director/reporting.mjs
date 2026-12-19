import { paidSection } from './paid.mjs';
import { randomUUID } from 'node:crypto';
import { definitions, projections, projectOrganic, projectTraffic } from './contracts.mjs';

const contractNames = { business: 'marketing_business_dashboard_v1', commercial: 'marketing_commercial_report_v1',
  payments: 'marketing_historical_payments_v1', funnel: 'marketing_acquisition_funnel_v1',
  newsletter: 'marketing_newsletter_campaigns_v1', webinars: 'marketing_webinar_activity_v1', consultations: 'marketing_consultation_activity_v1' };

const reportLimit = 512 * 1024;
// One recommendation can embed the same account source 12 times. Leave room
// for evidence metadata and jsonb formatting under both existing storage caps.
const accountLimit = 28 * 1024;
const bytes = value => Buffer.byteLength(JSON.stringify(value));
const day = 86400000;
const endTime = m => Date.parse(m.period_to ?? m.provenance?.providerReportingDate ?? m.reporting_date ??
  m.source_as_of ?? m.observed_at) || 0;
const windowDays = m => m.basis === 'period' && m.period_from && m.period_to
  ? Math.round((Date.parse(m.period_to) - Date.parse(m.period_from)) / day) + 1 : 0;

function selectMetrics(metrics, budget) {
  if (bytes(metrics) <= budget) return metrics;
  const series = new Map();
  for (const m of metrics) {
    const key = JSON.stringify([m.name, m.basis, m.unit, m.provenance?.attribution, m.provenance?.granularity, windowDays(m)]);
    if (!series.has(key)) series.set(key, []);
    series.get(key).push(m);
  }
  // Prioritise breadth over long daily histories. Compare only like definitions,
  // preserving the exact source rows (including stale flags and failed attempts).
  const candidates = [];
  for (const group of series.values()) {
    group.sort((a, b) => endTime(b) - endTime(a) ||
      Date.parse(b.source_as_of ?? b.observed_at) - Date.parse(a.source_as_of ?? a.observed_at) ||
      Date.parse(b.observed_at) - Date.parse(a.observed_at));
    const latest = group[0];
    const audience = /(?:^|\.)(followers|follower_count|subscriber_count|subscribers|page_follows)$/.test(latest.name);
    const core = audience || /(?:^|\.)(views|engagement|reach|postCount)$/.test(latest.name);
    const current = group.find(m => m.availability === 'available' && m.value !== null);
    candidates.push([audience ? 0 : core ? 1 : 2, latest]);
    if (!current) continue;
    if (current !== latest) candidates.push([audience ? 0 : core ? 1 : 3, current]);
    const end = endTime(current);
    const offsets = current.basis === 'snapshot' ? [7, 30, 90] : [windowDays(current) || 1];
    for (const days of offsets) {
      const prior = group.find(m => endTime(m) === end - days * day && m.availability === 'available' && m.value !== null);
      if (prior) candidates.push([core ? 1 : 4, prior]);
    }
    // A sparse history can still provide a dated observation, never a derived comparison.
    const earlier = group.find(m => endTime(m) < end && m.availability === 'available' && m.value !== null);
    if (earlier) candidates.push([5, earlier]);
  }
  candidates.sort(([a, x], [b, y]) => a - b || endTime(y) - endTime(x) || x.name.localeCompare(y.name));
  const selected = new Set();
  let remaining = budget - 2;
  for (const [, m] of candidates) {
    if (selected.has(m)) continue;
    const cost = bytes(m) + 1;
    if (cost > remaining) continue;
    selected.add(m);
    remaining -= cost;
  }
  if (metrics.length && !selected.size) throw new Error('Report exceeds safe response limit; request fewer sections');
  return [...selected];
}

function boundOrganic(report) {
  const sources = report.sections.organic_social?.sources.filter(s => s.status === 'available');
  if (!sources?.length) return;
  // Reserve all other sections first. Divide the available space fairly, without
  // dropping an account or letting the first provider consume the entire budget.
  const histories = sources.map(s => s.data.metrics);
  for (const source of sources) source.data.metrics = [];
  const share = Math.floor((reportLimit - bytes(report)) / sources.length);
  sources.forEach((source, i) => {
    const metrics = histories[i];
    // Reserve space for the selection counts, which live outside citable data.
    const budget = Math.min(accountLimit - bytes(source), share) - 128;
    source.data.metrics = selectMetrics(metrics, budget);
    if (source.data.metrics.length < metrics.length) {
      source.selection = { eligible_measurements: metrics.length, returned_measurements: source.data.metrics.length };
    }
  });
}

export function createReportingAdapter({ queryContract, traffic, paid, environment = 'production', now = () => new Date() }) {
  return async input => {
    const reads = new Map();
    const source = (name, args = {}) => {
      const key = JSON.stringify([name, args]);
      if (!reads.has(key)) reads.set(key, (async () => {
        try { return { status: 'available', contract: contractNames[name], data: projections[name].parse(await queryContract(name, args)) }; }
        catch { return { status: 'unavailable', contract: contractNames[name], reason: 'source_unavailable_or_incompatible', data: null }; }
      })());
      return reads.get(key);
    };
    const generated = now().toISOString();
    const tasks = input.sections.map(async section => {
      if (section === 'paid_advertising') {
        return [section, { retrieved_at: generated, definition: definitions[section], ...await paidSection(input, paid) }];
      }
      let sources;
      if (section === 'commercial') sources = await Promise.all(['business', 'commercial', 'payments'].map(n => source(n)));
      if (section === 'acquisition') {
        const from = input.acquisition_from ? new Date(`${input.acquisition_from}T00:00:00+04:00`).toISOString() : null;
        const to = input.acquisition_to ? new Date(Date.parse(`${input.acquisition_to}T00:00:00+04:00`) + 86400000).toISOString() : null;
        sources = await Promise.all([source('business'), source('funnel', { from, to }), source('commercial')]);
        sources[1].requested_period = { from, to, end_exclusive: true, calendar_timezone: 'Asia/Dubai', clipped_to_acquisition_start_by_source: true };
      }
      if (['newsletter', 'webinars', 'consultations'].includes(section)) sources = [await source(section)];
      if (section === 'traffic') {
        try { sources = [{ status: 'available', contract: 'existing_website_traffic_v1', data: projectTraffic(await traffic(input.traffic_period_days)) }]; }
        catch { sources = [{ status: 'unavailable', contract: 'existing_website_traffic_v1', reason: 'source_unavailable_or_incompatible', data: null }]; }
      }
      if (section === 'organic_social') {
        try {
          const raw = await queryContract('organic_accounts');
          if (raw.schema_version !== 1 || !Array.isArray(raw.accounts)) throw new Error();
          const accounts = raw.accounts.filter(a => a.enabled === true && !['restricted', 'expired', 'disconnected'].includes(a.status));
          if (accounts.length > 20) throw new Error('account_limit');
          sources = await Promise.all(accounts.map(async a => {
            try { return { status: 'available', contract: 'marketing_organic_report_v1/account', data: projectOrganic(await queryContract('organic_account', { account: a.id }), a) }; }
            catch { return { status: 'unavailable', contract: 'marketing_organic_report_v1/account', reason: 'source_unavailable_or_restricted', data: null }; }
          }));
          if (!sources.length) sources = [{ status: 'unavailable', contract: 'marketing_organic_report_v1', reason: 'no_permitted_connected_accounts', data: null }];
        } catch { sources = [{ status: 'unavailable', contract: 'marketing_organic_report_v1', reason: 'source_unavailable_or_restricted', data: null }]; }
      }
      const available = sources.filter(s => s.status === 'available').length;
      return [section, { status: available === 0 ? 'unavailable' : available === sources.length ? 'available' : 'partial',
        retrieved_at: generated, definition: definitions[section], sources }];
    });
    const result = { schema_version: 2, report_id: randomUUID(), environment,
      generated_at: generated, requested_filters: input, sections: Object.fromEntries(await Promise.all(tasks)),
      limitations: 'Aggregate projection of existing contracts. Retrieval time is not source freshness. Missing sections are unavailable, never fabricated zero. No customer-level information or execution capability.' };
    boundOrganic(result);
    if (bytes(result) > reportLimit) throw new Error('Report exceeds safe response limit; request fewer sections');
    return result;
  };
}

export function databaseContracts(pool) {
  return async (section, { from = null, to = null, account = null } = {}) => {
    const { rows } = await pool.query('SELECT mcp.report_contract_v1($1,$2,$3,$4) AS data', [section, from, to, account]);
    return rows[0].data;
  };
}

export async function resolveEvidence(db, references, subject) {
  const evidence = [];
  for (const ref of references) {
    const { rows } = await db.query(`SELECT body FROM mcp.report_snapshots WHERE id=$1 AND subject=$2
      AND created_at > now()-interval '30 days'`, [ref.report_id, subject]);
    const report = rows[0]?.body, section = report?.sections?.[ref.section];
    if (!section || section.status === 'unavailable') throw new Error('invalid_evidence');
    const parts = ref.metric_path.slice(1).split('/');
    if (parts.some(k => ['__proto__', 'prototype', 'constructor'].includes(k))) throw new Error('invalid_evidence');
    // Evidence must reference a source's projected data, not a narrative or an unavailable source.
    if (parts[0] !== 'sources' || !/^\d+$/.test(parts[1]) || parts[2] !== 'data' || section.sources[Number(parts[1])]?.status !== 'available') throw new Error('invalid_evidence');
    let value = section;
    for (const key of parts) {
      if (value === null || typeof value !== 'object' || !Object.hasOwn(value, key)) throw new Error('invalid_evidence');
      if (Object.hasOwn(value, 'availability') && value.availability !== 'available') throw new Error('invalid_evidence');
      value = value[key];
    }
    if (value === null || !['number', 'string', 'boolean'].includes(typeof value)) throw new Error('invalid_evidence');
    evidence.push({ ...ref, value, report_generated_at: report.generated_at, environment: report.environment,
      definition: section.definition, source: section.sources[Number(parts[1])] });
  }
  // Each reference carries the exact filtered source contract, including currency/period/freshness.
  if (Buffer.byteLength(JSON.stringify(evidence)) > 512 * 1024) throw new Error('evidence_too_large');
  return evidence;
}
