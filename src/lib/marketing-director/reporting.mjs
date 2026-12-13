import { randomUUID } from 'node:crypto';
import { definitions, projections, projectOrganic, projectTraffic } from './contracts.mjs';

const contractNames = { business: 'marketing_business_dashboard_v1', commercial: 'marketing_commercial_report_v1',
  payments: 'marketing_historical_payments_v1', funnel: 'marketing_acquisition_funnel_v1',
  newsletter: 'marketing_newsletter_campaigns_v1', webinars: 'marketing_webinar_activity_v1', consultations: 'marketing_consultation_activity_v1' };

export function createReportingAdapter({ queryContract, traffic, environment = 'production', now = () => new Date() }) {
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
            try { return { status: 'available', contract: 'marketing_organic_report_v1/account', data: projectOrganic(await queryContract('organic_account', { account: a.id })) }; }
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
    if (Buffer.byteLength(JSON.stringify(result)) > 512 * 1024) throw new Error('Report exceeds safe response limit; request fewer sections');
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
