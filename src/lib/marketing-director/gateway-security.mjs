import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
export const READ = 'marketing:read', SUBMIT = 'marketing:submit';
export const hash = value => createHash('sha256').update(value).digest('hex');
export const randomSecret = () => randomBytes(32).toString('base64url');
export const equalSecret = (value, expected) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(expected ?? '') && timingSafeEqual(Buffer.from(hash(value)), Buffer.from(expected));
export const bearer = request => /^Bearer [A-Za-z0-9_-]{43}$/.test(request.headers.get('authorization') ?? '') ? request.headers.get('authorization').slice(7) : '';
export const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...headers } });
export function errorResponse(error) {
  const status = { invalid_token: 401, insufficient_scope: 403, access_denied: 403, invalid_client: 401,
    rate_limited: 429, invalid_evidence: 422, idempotency_conflict: 409 }[error] ?? 400;
  return json({ error }, status);
}
export async function readBody(request, maximum = 16384) {
  if (Number(request.headers.get('content-length')) > maximum) throw new Error('body_too_large');
  const reader = request.body?.getReader(), chunks = []; let size = 0;
  if (reader) for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > maximum) { await reader.cancel(); throw new Error('body_too_large'); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}
export function canonicalHash(value) {
  const normalize = v => Array.isArray(v) ? v.map(normalize) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, normalize(v[k])])) : v;
  return hash(JSON.stringify(normalize(value)));
}
