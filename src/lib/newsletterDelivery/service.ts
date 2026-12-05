import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';
export type Json = Record<string, unknown>;
export type Rpc = <T = Json>(action: string, payload?: Json) => Promise<T>;
export function serviceClient() {
  const url = process.env.SB_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SB_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('newsletter_service_unconfigured');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
export function newsletterRpc(client = serviceClient()): Rpc {
  return async <T>(action: string, payload: Json = {}) => {
    const { data, error } = await client.rpc('newsletter_service_v1', { p_action: action, p: payload });
    if (error) throw new Error(`newsletter_database:${error.code || 'unknown'}:${error.message}`);
    if (data === null) throw new Error('newsletter_database:missing_result');
    return data as T;
  };
}
export function workerAuthorized(request: Request, secret = process.env.NEWSLETTER_WORKER_SECRET) {
  const input = request.headers.get('authorization') || '';
  if (!secret || secret.length < 43 || input.length > 512) return false;
  const expected = Buffer.from(`Bearer ${secret}`), actual = Buffer.from(input);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export function serviceError(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  const code = ['revision_conflict','render_source_conflict','audience_changed','already_approved','request_key_conflict','empty_audience','newsletter_disabled','invalid_campaign_transition'].find(x => message.includes(x));
  // No recipient, URL, content or credential values in operational logs.
  console.error('newsletter_operation_failed', { code: code || 'service_unavailable' });
  return json({ success: false, error: code ? `Campaign not submitted: ${code.replaceAll('_', ' ')}. Refresh and review before retrying.` : 'Newsletter service is unavailable. No successful delivery is assumed.' }, code === 'newsletter_disabled' ? 503 : code ? 409 : 503);
}
export async function readObject(request: Request, limit = 65536): Promise<Json> {
  const reader = request.body?.getReader(); if (!reader) throw new Error('missing_body');
  let size = 0, text = ''; const decoder = new TextDecoder();
  try { for (;;) { const chunk = await reader.read(); if (chunk.done) break; size += chunk.value.length; if (size > limit) { await reader.cancel(); throw new Error('body_too_large'); } text += decoder.decode(chunk.value, { stream: true }); } text += decoder.decode(); }
  finally { reader.releaseLock(); }
  const value: unknown = JSON.parse(text); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_body'); return value as Json;
}
