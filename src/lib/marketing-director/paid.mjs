import { createHash } from 'node:crypto';
import { z } from 'zod';

const contract = 'marketing_paid_report_v1';
const pageSize = 4;
const statuses = new Set(['ACTIVE', 'PAUSED', 'DELETED', 'ARCHIVED', 'IN_PROCESS', 'WITH_ISSUES']);
const objectives = new Set(['OUTCOME_AWARENESS', 'OUTCOME_ENGAGEMENT', 'OUTCOME_LEADS', 'OUTCOME_SALES',
  'OUTCOME_TRAFFIC', 'OUTCOME_APP_PROMOTION', 'APP_INSTALLS', 'LEAD_GENERATION', 'CONVERSIONS', 'REACH',
  'LINK_CLICKS', 'BRAND_AWARENESS', 'MESSAGES', 'POST_ENGAGEMENT', 'VIDEO_VIEWS']);
const decimal = z.string().regex(/^\d{1,24}(\.\d{1,20})?$/);
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });
const currency = z.string().regex(/^[A-Z]{3}$/);
const label = z.string().max(500);
const entity = { id: z.string().regex(/^\d{1,32}$/), name: label.nullable(), status: label.nullable(), objective: label.nullable() };
const actions = z.array(z.object({ action_type: label, value: decimal.optional() })).max(500).optional();
const results = z.array(z.object({ indicator: label, values: z.array(z.object({
  value: decimal, attribution_windows: z.array(label).max(500).nullable(),
})).max(500) })).max(500).optional();
const metricSchema = z.object({
  ...Object.fromEntries('spend impressions clicks inline_link_clicks cpc cpm ctr reach frequency'.split(' ')
    .map(key => [key, decimal.optional()])),
  actions, cost_per_action_type: actions, conversions: actions, cost_per_conversion: actions,
  results, cost_per_result: results, attribution_setting: label.optional(),
});
const report = z.object({
  version: z.literal(1), from: date, to: date, today: date, grain: z.enum(['campaign', 'adset', 'ad']),
  timezone: z.string().regex(/^[A-Za-z_+-]+(?:\/[A-Za-z_0-9+-]+){0,2}$/).max(64).nullable(),
  currency: currency.nullable(), active: z.number().int().nonnegative().nullable(),
  completed: timestamp.nullable(), connection: z.enum(['connected', 'paused', 'pending', 'attention', 'delayed']),
  freshness: z.enum(['fresh', 'stale', 'unavailable']), partial: z.boolean(),
  inventory: z.array(z.object(entity)).max(2000),
  rows: z.array(z.object({
    ...entity, currency, day: date, definition: z.literal('v26.0/unified/impression/daily'),
    observed: timestamp, updating: z.boolean(), freshness: z.enum(['fresh', 'historical', 'stale']),
    metrics: metricSchema, availability: z.record(z.string(), z.literal('unsupported')),
  })).max(6000),
});

// Opaque selectors are only matched against entities in the authorised RPC response.
// Never pass a model-provided ID through to the RPC or store a native ID in evidence.
function reference(grain, parents, id) {
  return grain + '_' + createHash('sha256').update(JSON.stringify(['meta', grain, parents.campaign_ref, parents.adset_ref, id])).digest('hex').slice(0, 20);
}
function displayName(value) {
  if (!value || /[\d]{7}|[a-f\d]{8}-[a-f\d-]{27}|[a-z\d_-]{32}|(?:token|bearer|https?|www\.|secret|password|@)/i.test(value)) return null;
  const name = value.replaceAll('_', ' ').trim();
  return /^[\p{L}\p{M}\d &+.,'’%()|–—-]{1,120}$/u.test(name) ? name : null;
}
function indexPeriod(raw, args, parents) {
  const data = report.parse(raw);
  const grain = args.p_adset ? 'ad' : args.p_campaign ? 'adset' : 'campaign';
  if (data.grain !== grain || data.to > data.today || data.from > data.to ||
      (args.p_period === 'custom' && (args.p_from !== data.from || args.p_to !== data.to)) ||
      (grain !== 'campaign' && data.inventory.length)) throw Error('incompatible_scope');
  const entities = new Map(), seen = new Set();
  for (const row of [...data.rows, ...data.inventory]) {
    const ref = reference(grain, parents, row.id);
    const group = entities.get(ref) ?? { id: row.id, rows: [] };
    if (group.id !== row.id) throw Error('ambiguous_selection');
    if (row.day) {
      const key = row.day + ':' + row.id;
      if (seen.has(key) || row.currency !== data.currency || !data.timezone ||
          row.day < data.from || row.day > data.to) throw Error('incompatible_observation');
      seen.add(key);
      group.rows.push(row);
    }
    group.name = displayName(row.name);
    // Status and objective belong to the parent campaign even on child rows.
    group.status = statuses.has(row.status) ? row.status : null;
    group.objective = objectives.has(row.objective) ? row.objective : null;
    entities.set(ref, group);
  }
  return { data, entities };
}

// Use the ingestion contract's 20-place fixed point precision for sums and
// weighted costs. Only round derived delivery rates (six decimal places).
const scale = 10n ** 20n;
function units(value) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(20, '0'));
}
function format(n) {
  if (n == null) return null;
  const digits = (n < 0n ? -n : n).toString().padStart(21, '0');
  return (n < 0n ? '-' : '') + digits.slice(0, -20) + '.' + digits.slice(-20);
}
const amount = n => format(n)?.replace(/\.?0+$/, '') ?? null;
const sum = values => values.length && values.every(v => v != null) ? values.reduce((a, v) => a + units(v), 0n) : null;
const unsupported = (rows, field) => rows.some(r => r.availability[field] === 'unsupported');
function measure(name, unit, value, reason = 'unavailable') {
  return { name, unit, value: amount(value), availability: value == null ? reason : 'available' };
}

const types = new Map(Object.entries({
  lead: 'Leads', onsite_conversion_lead: 'Onsite leads', 'onsite_conversion.lead_grouped': 'Grouped onsite leads',
  'offsite_conversion.fb_pixel_lead': 'Website leads', 'offsite_conversion.fb_pixel_complete_registration': 'Website registrations',
  complete_registration: 'Registrations', mobile_app_install: 'Mobile app installs', app_install: 'App installs',
  omni_app_install: 'App installs (all sources)', purchase: 'Purchases', omni_purchase: 'Purchases (all sources)',
  'offsite_conversion.fb_pixel_purchase': 'Website purchases', subscribe: 'Subscriptions', start_trial: 'Trial starts',
  contact: 'Contacts', landing_page_view: 'Landing page views', link_click: 'Link clicks',
  'onsite_conversion.messaging_conversation_started_7d': 'Messaging conversations started in seven days',
}));
const windows = value => value?.slice().sort().join(', ') || null;
const validWindow = value => value === null || (value.length <= 90 && /^(?:default|\d{1,3}d_(?:click|view|ev))(?:, *(?:default|\d{1,3}d_(?:click|view|ev)))*$/.test(value));

// Result, action and conversion families can overlap. Match provider costs
// only on the exact definition, indicator, attribution setting and window.
function outcomes(rows) {
  const groups = new Map();
  let incomplete = false;
  for (const { metrics: m, availability } of rows) {
    const seen = new Set();
    const attribution = availability.attribution_setting ? null :
      m.attribution_setting?.replace(/_(?=\d+d_)/g, ', ') ?? null;
    function add(family, indicator, window, value, price) {
      const category = types.get(indicator.replace(/^actions:/, ''));
      if (!category || !validWindow(attribution) || !validWindow(window) || value == null) {
        incomplete = true;
        return;
      }
      const key = JSON.stringify([family, indicator, attribution, window]);
      if (seen.has(key)) throw Error('duplicate_outcome');
      seen.add(key);
      const group = groups.get(key) ?? { family, indicator, category, attribution, window, count: 0n, cost: 0n, missing: false, observations: 0 };
      const count = units(value);
      group.count += count;
      group.observations++;
      if (count && price == null) group.missing = true;
      if (price != null) group.cost += count * units(price);
      groups.set(key, group);
    }
    if (!availability.results) for (const r of m.results ?? []) {
      if (!r.values.length) incomplete = true;
      for (const v of r.values) {
        const window = windows(v.attribution_windows);
        const price = m.cost_per_result?.find(c => c.indicator === r.indicator)?.values.find(x => windows(x.attribution_windows) === window);
        add('result', r.indicator, window, v.value, availability.cost_per_result ? null : price?.value);
      }
    }
    for (const [field, costs, family] of [['actions', 'cost_per_action_type', 'action'], ['conversions', 'cost_per_conversion', 'conversion']]) {
      if (availability[field]) continue;
      for (const a of m[field] ?? []) {
        if (field === 'actions' && !/lead|install|purchase|registration|subscribe|contact|trial|conversion/i.test(a.action_type)) continue;
        const price = m[costs]?.find(c => c.action_type === a.action_type);
        add(family, a.action_type, null, a.value, availability[costs] ? null : price?.value);
      }
    }
  }
  const values = [...groups.values()].sort((a, b) => Number(b.family === 'result') - Number(a.family === 'result'));
  const costs = { result: 'cost_per_result', action: 'cost_per_action_type', conversion: 'cost_per_conversion' };
  const items = values.slice(0, 16).flatMap(({ count, cost, missing, ...basis }) => {
    const blocked = unsupported(rows, costs[basis.family]);
    const weighted = count && !missing && !blocked ? (cost + count / 2n) / count : null;
    return [{ ...basis, ...measure('reported_count', 'count', count) },
      { ...basis, ...measure('cost_per_result', 'currency', weighted, blocked ? 'unsupported' : 'unavailable') }];
  });
  const families = {};
  for (const [field, family] of [['results', 'result'], ['actions', 'action'], ['conversions', 'conversion']]) {
    const matching = values.filter(g => g.family === family);
    families[family] = !matching.length ? (unsupported(rows, field) ? 'unsupported' : 'unavailable')
      : matching.some(g => g.observations < rows.length) ? 'partial' : 'available';
  }
  return { items, families, incomplete: incomplete || groups.size > 16 || Object.values(families).includes('partial'),
    categories: groups.size };
}

function delivery(rows) {
  const single = rows.length === 1 ? rows[0].metrics : null;
  const total = key => unsupported(rows, key) ? null : sum(rows.map(r => r.metrics[key]));
  const spend = total('spend'), clicks = total('clicks'), impressions = total('impressions');
  const metric = (key, unit, value, field = key, reason) => unsupported(rows, field)
    ? measure(key, unit, null, 'unsupported') : measure(key, unit, value, reason);
  function rate(key, numerator, denominator, multiplier) {
    if (single?.[key] != null) return units(single[key]);
    if (numerator == null || !denominator) return null;
    return (numerator * multiplier * 1000000n + denominator / 2n) / denominator * (scale / 1000000n);
  }
  const visits = sum(rows.map(r => r.metrics.actions?.find(a => a.action_type === 'landing_page_view')?.value));
  return [
    metric('spend', 'currency', spend), metric('impressions', 'count', impressions),
    metric('clicks', 'count', clicks), metric('link_clicks', 'count', total('inline_link_clicks'), 'inline_link_clicks'),
    metric('landing_page_views', 'count', visits, 'actions'),
    metric('ctr', 'percent', rate('ctr', clicks, impressions, 100n)),
    metric('cpc', 'currency', rate('cpc', spend, clicks, 1n)),
    metric('cpm', 'currency', rate('cpm', spend, impressions, 1000n)),
    ...['reach', 'frequency'].map(k => metric(k, k === 'reach' ? 'count' : 'ratio',
      single?.[k] == null ? null : units(single[k]), k, rows.length > 1 ? 'non_additive' : 'unavailable')),
  ];
}

function source({ data, entities }, period, scope, parents, ref) {
  const entity = entities.get(ref);
  const rows = ref ? entity?.rows ?? [] : data.rows;
  const days = [...new Set(rows.map(r => r.day))].sort();
  const observed = rows.map(r => r.observed).sort((a, b) => Date.parse(a) - Date.parse(b));
  const updating = rows.some(r => r.updating);
  const stale = data.freshness === 'stale' || rows.some(r => r.freshness === 'stale');
  const partial = data.partial || updating || stale || data.to === data.today || data.freshness === 'unavailable';
  const results = outcomes(rows);
  const metrics = [...delivery(rows), ...results.items];
  if (!ref && data.grain === 'campaign' && period === 'current') {
    // Inventory is a current snapshot, never a historical active count.
    metrics.push(measure('active_campaigns_now', 'count', data.active == null ? null : BigInt(data.active) * scale));
  }
  return { status: 'available', contract, data: {
    platform: 'meta', scope: ref ? 'entity' : scope, grain: data.grain, period, ...parents,
    ...(ref && { [data.grain + '_ref']: ref, name: entity?.name ?? null,
      campaign_status_now: entity?.status ?? null, campaign_objective: entity?.objective ?? null }),
    from: data.from, to: data.to, timezone: data.timezone, currency: data.currency,
    connection: data.connection, last_completed_sync: data.completed, freshness: data.freshness,
    coverage: { partial, updating, stale, observations: rows.length, days_observed: days.length,
      calendar_days: (Date.parse(data.to) - Date.parse(data.from)) / 86400000 + 1,
      first_day: days.at(0) ?? null, last_day: days.at(-1) ?? null,
      oldest_observation: observed.at(0) ?? null, latest_observation: observed.at(-1) ?? null,
      historical_observations: rows.filter(r => r.freshness === 'historical').length },
    outcomes: { categories: results.categories, returned_categories: results.items.length / 2,
      families: results.families, incomplete: results.incomplete,
      unsupported: Object.keys(metricSchema.shape).filter(k => unsupported(rows, k)) },
    metrics,
  }};
}

function compare(current, prior) {
  const a = current.data, b = prior.data;
  if (a.currency !== b.currency || a.timezone !== b.timezone || a.coverage.partial || b.coverage.partial ||
      a.coverage.calendar_days !== b.coverage.calendar_days || !(a.from > b.to || b.from > a.to) ||
      [a, b].some(s => s.coverage.days_observed !== s.coverage.calendar_days || s.freshness !== 'fresh')) return;
  // Deltas are explanatory only. A recommendation cites the two underlying values.
  for (const m of a.metrics) {
    if (m.value === null || m.name === 'active_campaigns_now') continue;
    const previous = b.metrics.find(p => ['name', 'family', 'indicator', 'attribution', 'window'].every(k => p[k] === m[k]));
    if (previous?.value == null) continue;
    if (m.family && (!m.attribution || a.outcomes.incomplete || b.outcomes.incomplete ||
        m.observations !== a.coverage.observations || previous.observations !== b.coverage.observations)) continue;
    m.change_from_comparison = amount(units(m.value) - units(previous.value));
  }
}

export async function paidSection(input, read) {
  const platform = input.paid_platform ?? 'all';
  const connections = { meta: 'unavailable', apple: 'disconnected', google: 'disconnected' };
  const unavailable = reason => ({ status: 'unavailable', platform, connections,
    sources: [{ contract, status: 'unavailable', reason, data: null }] });
  if (platform === 'apple' || platform === 'google') {
    delete connections.meta;
    return unavailable('disconnected');
  }
  try {
    const ranges = [input.paid_from ? { p_period: 'custom', p_from: input.paid_from, p_to: input.paid_to } : { p_period: '30' }];
    if (input.paid_compare_from) ranges.push({ p_period: 'custom', p_from: input.paid_compare_from, p_to: input.paid_compare_to });
    const parents = {}, ids = {};
    const periods = () => Promise.all(ranges.map(async range => {
      const args = { ...range, ...ids };
      return indexPeriod(await read(args), args, parents);
    }));
    let reports = await periods();
    connections.meta = reports[0].data.connection;
    for (const key of ['campaign', 'adset']) {
      const ref = input['paid_' + key];
      if (!ref) break;
      const found = reports.map(r => r.entities.get(ref)).find(Boolean);
      if (!found) return unavailable('selection_not_in_report');
      ids['p_' + key] = found.id;
      parents[key + '_ref'] = ref;
      parents[key + '_name'] = found.name;
      reports = await periods();
      connections.meta = reports[0].data.connection;
    }
    const scope = input.paid_campaign ? 'children' : platform === 'all' ? 'consolidated' : 'platform';
    const refs = [...new Set(reports.flatMap(r => [...r.entities.keys()]))].sort();
    const page = input.paid_page ?? 1, offset = (page - 1) * pageSize;
    if (offset && offset >= refs.length) return unavailable('page_out_of_range');
    // Pair by provider identity, including entities present in just one period.
    // Summary always covers the full selection, independent of the detail page.
    const sources = [null, ...refs.slice(offset, offset + pageSize)].flatMap(ref => {
      const pair = reports.map((r, i) => source(r, i ? 'comparison' : 'current', scope, parents, ref));
      if (pair.length === 2) compare(...pair);
      // The evidence resolver can embed the same source up to twelve times.
      if (pair.some(s => Buffer.byteLength(JSON.stringify(s)) > 24 * 1024)) throw Error('source_too_large');
      return pair;
    });
    const partial = reports.some(r => !r.data.rows.length || r.data.freshness !== 'fresh' || r.data.connection !== 'connected') ||
      sources.some(s => s.data.coverage.partial || s.data.outcomes.incomplete);
    return { status: partial ? 'partial' : 'available', platform, connections, page, entities: refs.length,
      next_page: offset + pageSize < refs.length ? page + 1 : null,
      comparison: reports.length === 2 ? 'Paired by scope and identity. Change = current minus comparison in the same units (percentage points for CTR). Missing changes are not zero.' : null,
      sources };
  } catch {
    return unavailable('report_unavailable_or_incompatible_try_shorter_range');
  }
}
