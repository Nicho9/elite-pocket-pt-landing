import { createHash, randomUUID } from 'node:crypto';
import { READ, SUBMIT, hash, randomSecret, equalSecret, json, errorResponse, readBody } from './gateway-security.mjs';
const escape = value => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function form(raw) {
  const p = new URLSearchParams(raw);
  for (const k of p.keys()) if (p.getAll(k).length !== 1) return null;
  return p;
}
function scopes(value) {
  const wanted = value === null ? [READ] : value.split(' ');
  return wanted.length && wanted.every(s => [READ, SUBMIT].includes(s)) && new Set(wanted).size === wanted.length ? wanted.sort() : null;
}
function clientAuthorized(request, p, config) {
  let id = p.get('client_id'), secret = p.get('client_secret');
  const basic = request.headers.get('authorization');
  if (basic) {
    if (id || secret || !basic.startsWith('Basic ')) return false;
    const decoded = Buffer.from(basic.slice(6), 'base64').toString(), index = decoded.indexOf(':');
    if (index < 0) return false;
    try { id = decodeURIComponent(decoded.slice(0, index)); secret = decodeURIComponent(decoded.slice(index + 1)); } catch { return false; }
  }
  return id === config.clientId && equalSecret(secret, config.clientSecretHash);
}
export function createOAuth(config, store) {
  const base = '/api/marketing-director';
  async function route(request, requestId) {
    const url = new URL(request.url), origin = request.headers.get('origin');
    if (url.origin !== config.origin || (request.headers.get('host') && request.headers.get('host') !== new URL(config.origin).host) ||
      (origin && ![config.origin, 'https://chatgpt.com'].includes(origin))) return json({ error: 'invalid_origin' }, 403);
    if (url.pathname === '/.well-known/oauth-authorization-server' && request.method === 'GET') return json({
      issuer: config.origin, authorization_endpoint: `${config.origin}${base}/oauth/authorize`, token_endpoint: `${config.origin}${base}/oauth/token`,
      revocation_endpoint: `${config.origin}${base}/oauth/revoke`, response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'], revocation_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
      code_challenge_methods_supported: ['S256'], scopes_supported: [READ, SUBMIT], authorization_response_iss_parameter_supported: true,
    });
    if (!['authorize', 'token', 'revoke'].some(name => url.pathname === `${base}/oauth/${name}`)) return json({ error: 'not_found' }, 404);
    if (url.pathname === `${base}/oauth/authorize` && request.method === 'GET') {
      const p = form(url.search.slice(1)), wanted = p && scopes(p.get('scope'));
      if (!p || p.get('client_id') !== config.clientId || !config.redirectUris.includes(p.get('redirect_uri')) || p.get('response_type') !== 'code' ||
        p.get('resource') !== config.resource || !wanted || p.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(p.get('code_challenge') ?? '') ||
        !(p.get('state')?.length > 0 && p.get('state').length <= 512)) return json({ error: 'invalid_request' }, 400);
      const nonce = randomSecret();
      // Persist validated fields only, never arbitrary query parameters or secrets.
      const original = Object.fromEntries(['client_id','redirect_uri','response_type','resource','code_challenge_method','code_challenge','state'].map(k => [k, p.get(k)]));
      original.scope = wanted.join(' ');
      const result = await store.consentBegin({ p_hash: hash(nonce), p_request: original, p_request_id: requestId });
      if (result.error) return errorResponse(result.error);
      const permissions = wanted.map(s => s === READ ? 'Read aggregate reports' : 'Submit review-only recommendations').join('; ');
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>EPPT Marketing Director consent</title>
        <h1>EPPT Marketing Director</h1><p>Aggregate reporting and review-only recommendations. Environment: ${escape(config.environment ?? 'production')}.</p>
        <p>Client: ${escape(config.clientId)}</p><p>Permissions: ${escape(permissions)}</p><p>This connection expires in 30 days and can be revoked.</p>
        <form method="post" action="${base}/oauth/authorize"><input type="hidden" name="nonce" value="${nonce}">
        <label>Owner authorization secret <input type="password" name="owner_secret" required autocomplete="off" maxlength="100"></label>
        <button name="decision" value="approve">Approve these permissions</button><button name="decision" value="deny" formnovalidate>Deny</button></form></html>`, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'same-origin',
          'Content-Security-Policy': `default-src 'none'; form-action 'self' ${p.get('redirect_uri')}; frame-ancestors 'none'; base-uri 'none'`,
          'Set-Cookie': `__Host-mcp-consent=${nonce}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=300` },
      });
    }
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') return json({ error: 'invalid_request' }, 415);
    const p = form(await readBody(request));
    if (!p) return json({ error: 'invalid_request' }, 400);
    if (url.pathname === `${base}/oauth/authorize`) {
      const nonce = p.get('nonce') ?? '', cookies = request.headers.get('cookie')?.split(';').map(x => x.trim()) ?? [];
      if (origin !== config.origin || !/^[A-Za-z0-9_-]{43}$/.test(nonce) || cookies.filter(x => x.startsWith('__Host-mcp-consent=')).length !== 1 ||
        !cookies.includes(`__Host-mcp-consent=${nonce}`)) return json({ error: 'invalid_request' }, 403);
      const code = randomSecret();
      const result = await store.consentFinish({ p_hash: hash(nonce), p_decision: p.get('decision'), p_owner_valid: equalSecret(p.get('owner_secret'), config.ownerSecretHash),
        p_client: config.clientId, p_resource: config.resource, p_subject: 'marketing-director-owner', p_code_hash: hash(code), p_request_id: requestId });
      if (result.error) return errorResponse(result.error);
      if (!config.redirectUris.includes(result.original.redirect_uri)) throw new Error('invalid_redirect');
      const redirect = new URL(result.original.redirect_uri);
      redirect.searchParams.set('state', result.original.state); redirect.searchParams.set('iss', config.origin);
      redirect.searchParams.set(result.denied ? 'error' : 'code', result.denied ? 'access_denied' : code);
      return new Response(null, { status: 303, headers: { Location: redirect.href,
        'Set-Cookie': '__Host-mcp-consent=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' } });
    }
    if (!clientAuthorized(request, p, config)) {
      const r = await store.audit({ p_request_id: requestId, p_event: 'oauth_client', p_outcome: 'denied' });
      return r.error ? errorResponse(r.error) : json({ error: 'invalid_client' }, 401);
    }
    if (url.pathname === `${base}/oauth/revoke`) {
      const r = await store.revoke({ p_hash: hash(p.get('token') ?? ''), p_client: config.clientId, p_request_id: requestId });
      return r.error ? errorResponse(r.error) : new Response(null, { status: 200 });
    }
    if (p.get('resource') !== config.resource) return json({ error: 'invalid_target' }, 400);
    const access = randomSecret(), refresh = randomSecret();
    const args = { p_client: config.clientId, p_resource: config.resource, p_access: hash(access), p_refresh: hash(refresh), p_request_id: requestId };
    let r;
    if (p.get('grant_type') === 'authorization_code') {
      const verifier = p.get('code_verifier') ?? '';
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return json({ error: 'invalid_grant' }, 400);
      r = await store.exchange({ ...args, p_hash: hash(p.get('code') ?? ''), p_redirect: p.get('redirect_uri'), p_challenge: createHash('sha256').update(verifier).digest('base64url') });
    } else if (p.get('grant_type') === 'refresh_token') {
      const wanted = p.has('scope') ? scopes(p.get('scope')) : null;
      if (p.has('scope') && !wanted) return json({ error: 'invalid_scope' }, 400);
      r = await store.refresh({ ...args, p_hash: hash(p.get('refresh_token') ?? ''), p_scopes: wanted });
    } else return json({ error: 'unsupported_grant_type' }, 400);
    return r.error ? errorResponse(r.error) : json({ access_token: access, token_type: 'Bearer', expires_in: r.expires_in, refresh_token: refresh, scope: r.scopes.join(' ') });
  }
  return async request => {
    const requestId = randomUUID(); let response;
    try {
      response = await route(request, requestId);
      if (response.status >= 400 && response.status !== 429) {
        const r = await store.audit({ p_request_id: requestId, p_event: 'http_rejection', p_outcome: String(response.status) });
        if (r.error) response = errorResponse(r.error);
      }
    } catch (error) { response = json({ error: error.message === 'body_too_large' ? 'body_too_large' : 'service_unavailable' }, error.message === 'body_too_large' ? 413 : 503); }
    response.headers.set('Cache-Control', 'no-store'); response.headers.set('Pragma', 'no-cache'); response.headers.set('X-Content-Type-Options', 'nosniff');
    if (!response.headers.has('Referrer-Policy')) response.headers.set('Referrer-Policy', 'no-referrer');
    if (!response.headers.has('Content-Security-Policy')) response.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    response.headers.set('X-Request-Id', requestId); return response;
  };
}
