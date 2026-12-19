import { readBody } from './gateway-security.mjs';
// Server-only, fixed command adapter. No SQL text or client-selected RPC names.
const names = Object.freeze({
  consentBegin: 'marketing_director_consent_begin_internal_v1', consentFinish: 'marketing_director_consent_finish_internal_v1',
  exchange: 'marketing_director_code_exchange_internal_v1', refresh: 'marketing_director_refresh_internal_v1',
  revoke: 'marketing_director_revoke_internal_v1', authenticate: 'marketing_director_authenticate_internal_v1',
  paid: 'marketing_paid_report_v1',
  source: 'marketing_director_report_source_internal_v1', commitReport: 'marketing_director_report_commit_internal_v1',
  submit: 'marketing_director_submit_internal_v1', audit: 'marketing_director_audit_internal_v1',
});
export function createRpcStore(rpc) {
  return Object.freeze(Object.fromEntries(Object.entries(names).map(([operation, name]) => [operation, async args => {
    const { data, error } = await rpc(name, args);
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) throw new Error('storage_unavailable');
    return data;
  }])));
}
// Restrict the production HTTP client to the existing project's RPC endpoint.
// Every command is one PostgREST transaction. Never retry mutations automatically.
export function createHostedStore(env, fetcher = fetch) {
  const origin = env.SB_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  if (origin !== 'https://bbxhhjyvzwkddazcioqr.supabase.co') throw new Error('Unexpected reporting project');
  const key = env.SB_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Missing existing backend credential');
  return createRpcStore(async (name, args) => {
    const response = await fetcher(`${origin}/rest/v1/rpc/${name}`, { method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(10000), headers: { apikey: key, ...(key.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${key}` }),
        'Content-Type': 'application/json', 'Accept-Profile': 'public', 'Content-Profile': 'public' }, body: JSON.stringify(args) });
    if (!response.ok) throw new Error('storage_unavailable');
    const raw = await readBody(response, 4 * 1024 * 1024);
    return { data: JSON.parse(raw), error: null };
  });
}
