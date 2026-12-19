// Synthetic contract rows only. The gateway PostgreSQL test also runs the installed RPC source.
export const result = (value, window = 'default') => ({
  indicator: 'actions:lead', values: [{ value, attribution_windows: [window] }],
});
export function paidFixture({ p_campaign, p_adset, p_from = '2026-03-09', p_to = '2026-03-10' } = {}) {
  const grain = p_adset ? 'ad' : p_campaign ? 'adset' : 'campaign';
  const id = { campaign: '812345678901', adset: '812345678902', ad: '812345678903' }[grain];
  const name = { campaign: 'Spring workshop', adset: 'Local audience', ad: 'Short video' }[grain];
  const entity = { id, name, status: 'ACTIVE', objective: 'OUTCOME_LEADS' };
  return {
    version: 1, from: p_from, to: p_to, today: '2026-12-19', grain,
    connection: 'connected', completed: '2026-12-19T02:45:00+00:00', freshness: 'fresh',
    currency: 'AED', timezone: 'Asia/Dubai', partial: false, active: 1,
    account: 'DO_NOT_RETURN', path: ['DO_NOT_RETURN'], inventory: grain === 'campaign' ? [entity] : [],
    rows: [...new Set([p_from, p_to])].map((day, i) => ({
      ...entity, day, currency: 'AED', definition: 'v26.0/unified/impression/daily',
      observed: '2026-12-18T18:05:01.123456+00:00', freshness: 'historical', updating: false, availability: {},
      metrics: {
        spend: i ? '20.10' : '10.20', clicks: '3', impressions: '50', inline_link_clicks: '2',
        reach: '40', frequency: '1.25', attribution_setting: '7d_click, 1d_view',
        actions: [{ action_type: 'landing_page_view', value: '0' }, { action_type: 'lead', value: '2' }],
        conversions: [{ action_type: 'lead', value: '1' }],
        results: [result(i ? '3' : '1')], cost_per_result: [result(i ? '7' : '9')],
        payload: 'DO_NOT_RETURN',
      },
    })),
  };
}
