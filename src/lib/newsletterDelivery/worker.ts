import type { Rpc, Json } from './service';
import { deliveryPayload } from './render';
export type ProviderResult = { data: { id: string } | null; error: { name: string; statusCode?: number | null } | null; headers?: Record<string, string> | null };
export type Provider = (payload: ReturnType<typeof deliveryPayload>, key: string) => Promise<ProviderResult>;
type Claim = { disabled?: boolean; held?: boolean; delivery?: { id: string; email: string; tracking_token: string; unsubscribe_token: string; lease_token: string; attempts: number; payload: ReturnType<typeof deliveryPayload> | null }; campaign: { id: string; kind: string; subject: string; template_html: string } };
export function classifyProvider(result: ProviderResult, attempt: number, random = Math.random): Json {
  if (result.data?.id && !result.error) return { outcome: 'accepted', provider_id: result.data.id, ...(result.headers?.['ratelimit-remaining'] === '0' && /^\d+$/.test(result.headers?.['ratelimit-reset'] || '') ? { cooldown_seconds: Number(result.headers?.['ratelimit-reset']) } : {}) };
  const name = result.error?.name || 'uncertain_response', status = result.error?.statusCode;
  const retryHeader = result.headers?.['retry-after'];
  const retrySeconds = retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : Math.min(3600, 30 * 2 ** Math.min(attempt, 7)) + Math.floor(random() * 15);
  if (['validation_error','invalid_to_address','missing_required_field'].includes(name) && status !== 429) return { outcome: 'permanent', error_code: name };
  if (name === 'invalid_idempotent_request') return { outcome: 'hold', error_code: name };
  if (status === 401 || status === 403 || ['monthly_quota_exceeded','daily_quota_exceeded','restricted_api_key','invalid_api_key','missing_api_key'].includes(name)) return { outcome: 'blocked', error_code: name, retry_seconds: 3600 };
  return { outcome: 'retry', error_code: status === 429 ? 'rate_limit_exceeded' : name, retry_seconds: retrySeconds };
}
/** All awaits finish inside the request. No browser loop, detached promises or in-memory queue. */
export async function runNewsletterWorker(rpc: Rpc, provider: Provider, options: { now?: () => number; sleep?: (ms: number) => Promise<void>; budgetMs?: number; limit?: number } = {}) {
  const now = options.now || Date.now, sleep = options.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const end = now() + Math.min(options.budgetMs ?? 40000, 40000); let processed = 0;
  for (let i = 0; i < Math.min(options.limit ?? 20, 20) && now() < end - 12000; i++) {
    const claim = await rpc<Claim>('claim');
    if (claim.disabled) return { disabled: true, processed };
    if (claim.held) continue;
    if (!claim.delivery) break;
    const d = claim.delivery, payload = d.payload || deliveryPayload(d, claim.campaign);
    let ready = await rpc('prepare', { id: d.id, lease: d.lease_token, payload });
    if (typeof ready.wait_ms === 'number' && ready.wait_ms < 2000 && now() + ready.wait_ms < end - 12000) {
      await sleep(ready.wait_ms); ready = await rpc('prepare', { id: d.id, lease: d.lease_token, payload });
    }
    if (!ready.send) { if (ready.wait_ms) break; continue; }
    let outcome: Json;
    try { outcome = classifyProvider(await provider(payload, String(ready.idempotency_key)), d.attempts); }
    catch { outcome = { outcome: 'retry', error_code: 'uncertain_transport', retry_seconds: 60 }; }
    // A persistence error aborts the invocation. The lease and identical payload/key recover it.
    await rpc('settle', { id: d.id, lease: d.lease_token, ...outcome }); processed++;
    if (outcome.outcome === 'blocked') break;
  }
  return { processed };
}
