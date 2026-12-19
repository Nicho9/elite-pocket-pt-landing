// Accepted local synthetic staging adapter only. Hosted runtime uses oauth.mjs + gateway.mjs.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { sections } from './contracts.mjs';
import { readInput, submitInput } from './validation.mjs';
import { createReportingAdapter, databaseContracts, resolveEvidence } from './reporting.mjs';
import { transaction, audit, rateLimit } from './store.mjs';

export const READ = 'marketing:read';
export const SUBMIT = 'marketing:submit';
export const hash = value => createHash('sha256').update(value).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const equalHash = (value, expected) => timingSafeEqual(Buffer.from(hash(value)), Buffer.from(expected));
// The staging SQL role has no paid RPC permission. Preserve its original default selection.
const stagingRead = readInput.safeExtend({
  sections: readInput.shape.sections.default(sections.filter(s => s !== 'paid_advertising')),
});
const schemas = { get_marketing_report: stagingRead, submit_marketing_recommendation: submitInput };
const scopes = { get_marketing_report: READ, submit_marketing_recommendation: SUBMIT };
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers });
const fail = (error, status = 400, headers = {}) => json({ error }, status, headers);
const toolResult = data => ({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
const toolError = message => ({ isError: true, content: [{ type: 'text', text: message }] });
const escape = value => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function parseScopes(value, defaults = [READ]) {
  const result = value === null || value === undefined ? defaults : value.split(' ');
  if (!result.length || result.some(s => ![READ, SUBMIT].includes(s)) || new Set(result).size !== result.length) return null;
  return [...result].sort();
}

async function readBody(request) {
  if (Number(request.headers.get('content-length')) > 16384) throw new Error('body_too_large');
  const reader = request.body?.getReader();
  const chunks = [];
  let size = 0;
  if (reader) for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16384) { await reader.cancel(); throw new Error('body_too_large'); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function form(raw) {
  const params = new URLSearchParams(raw);
  for (const key of params.keys()) if (params.getAll(key).length !== 1) return null;
  return params;
}

export function createApp(config, pool, services = {}) {
  const basePath = config.basePath ?? '';
  if (!['', '/api/marketing-director'].includes(basePath)) throw new Error('Invalid MCP mount');
  const buildReport = services.report ?? createReportingAdapter({ queryContract: databaseContracts(pool),
    traffic: services.traffic ?? (async () => { throw new Error('Traffic not configured'); }),
    environment: config.environment ?? 'staging' });
  const origin = new URL(config.origin);
  if (origin.protocol !== 'https:' || origin.origin !== config.origin ||
      (config.environment !== 'production' && !['localhost', '127.0.0.1'].includes(origin.hostname)) ||
      (config.environment === 'production' && (!basePath || ['localhost', '127.0.0.1'].includes(origin.hostname))) ||
      !/^[a-f0-9]{64}$/.test(config.ownerSecretHash) ||
      !/^[a-f0-9]{64}$/.test(config.clientSecretHash) ||
      !/^[a-zA-Z0-9_-]{3,80}$/.test(config.clientId) || !config.redirectUris?.length) {
    throw new Error('Invalid isolated HTTPS staging configuration');
  }
  for (const redirect of config.redirectUris) {
    const u = new URL(redirect);
    if (u.protocol !== 'https:' || u.hash || u.username || u.password || u.search) throw new Error('Invalid redirect URI');
  }
  const resource = `${config.origin}${basePath}/mcp`;
  const metadataUrl = `${config.origin}/.well-known/oauth-protected-resource${basePath}/mcp`;
  const challenge = (scope, error) => `Bearer resource_metadata="${metadataUrl}", scope="${scope}"${error ? `, error="${error}"` : ''}`;
  const deny = (scope = READ, status = 401) => fail(status === 403 ? 'insufficient_scope' : 'invalid_token', status,
    { 'WWW-Authenticate': challenge(scope, status === 403 ? 'insufficient_scope' : 'invalid_token') });

  async function authenticate(db, token, scope, requestId) {
    const { rows } = await db.query(`SELECT g.*, t.scopes AS token_scopes FROM mcp.tokens t
      JOIN mcp.grants g ON g.id=t.grant_id WHERE t.hash=$1 AND t.kind='access'
      AND t.expires_at>now() AND g.expires_at>now() AND g.revoked_at IS NULL FOR UPDATE OF g`, [hash(token)]);
    const g = rows[0];
    if (!g || g.resource !== resource || g.client_id !== config.clientId) {
      await audit(db, requestId, 'authentication', 'denied');
      return { response: deny(scope) };
    }
    if (scope && !g.token_scopes.includes(scope)) {
      await audit(db, requestId, 'scope', 'denied', { subject: g.subject, grant_id: g.id });
      return { response: deny(scope, 403) };
    }
    return { grant: g };
  }

  async function mint(db, grant, tokenScopes) {
    const access = random(), refresh = random();
    await db.query(`INSERT INTO mcp.tokens(hash,grant_id,kind,scopes,expires_at) VALUES
      ($1,$3,'access',$4,least(now()+interval '5 minutes',$5)),
      ($2,$3,'refresh',$4,$5)`, [hash(access), hash(refresh), grant.id, tokenScopes, grant.expires_at]);
    return json({ access_token: access, token_type: 'Bearer', expires_in: Math.max(0,
      Math.min(300, Math.floor((new Date(grant.expires_at).getTime() - Date.now()) / 1000))),
      refresh_token: refresh, scope: tokenScopes.join(' ') });
  }

  function clientAuthorized(request, params) {
    let id = params.get('client_id'), secret = params.get('client_secret');
    const authorization = request.headers.get('authorization');
    if (authorization) {
      if (id || secret || !authorization.startsWith('Basic ')) return false;
      const decoded = Buffer.from(authorization.slice(6), 'base64').toString();
      const colon = decoded.indexOf(':');
      if (colon < 0) return false;
      try { id = decodeURIComponent(decoded.slice(0, colon)); secret = decodeURIComponent(decoded.slice(colon + 1)); }
      catch { return false; }
    }
    return id === config.clientId && typeof secret === 'string' && equalHash(secret, config.clientSecretHash);
  }

  async function oauth(request, url, requestId) {
    if (url.pathname === '/oauth/authorize' && request.method === 'GET') {
      const p = form(url.search.slice(1)), requested = p && parseScopes(p.get('scope'));
      if (!p || p.get('client_id') !== config.clientId || !config.redirectUris.includes(p.get('redirect_uri')) ||
          p.get('response_type') !== 'code' || p.get('resource') !== resource || !requested ||
          p.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(p.get('code_challenge') ?? '') ||
          !(p.get('state')?.length > 0 && p.get('state').length <= 512)) return fail('invalid_request');
      return transaction(pool, async db => {
        if (!await rateLimit(db, 'consent', 30, 600)) return fail('rate_limited', 429);
        const nonce = random();
        await db.query(`INSERT INTO mcp.consent(hash,request,expires_at) VALUES($1,$2,now()+interval '5 minutes')`,
          [hash(nonce), Object.fromEntries(p)]);
        await audit(db, requestId, 'consent', 'presented');
        const permissions = requested.map(s => s === READ ? 'Read aggregate reports' : 'Submit review-only recommendations').join('; ');
        return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>EPPT Marketing Director consent</title>
          <h1>EPPT Marketing Director</h1><p>Aggregate reporting and review-only recommendations. Environment: ${escape(config.environment ?? 'staging')}.</p><p>Client: ${escape(config.clientId)}</p>
          <p>Permissions: ${escape(permissions)}</p><p>This connection expires in 30 days and can be revoked.</p>
          <form method="post" action="${basePath}/oauth/authorize"><input type="hidden" name="nonce" value="${nonce}">
          <label>Owner authorization secret <input type="password" name="owner_secret" required autocomplete="off" maxlength="100"></label>
          <button name="decision" value="approve">Approve these permissions</button>
          <button name="decision" value="deny" formnovalidate>Deny</button></form></html>`,
        { headers: { 'Content-Type': 'text/html; charset=utf-8',
          // no-referrer makes browser form POSTs send Origin: null, breaking CSRF validation.
          // Keep the origin on this same-origin form; suppress referrers to external sites.
          'Referrer-Policy': 'same-origin',
          // Browsers can apply form-action to the 303 callback as well as the local POST.
          'Content-Security-Policy': `default-src 'none'; form-action 'self' ${new URL(p.get('redirect_uri')).href}; frame-ancestors 'none'; base-uri 'none'`,
          'Set-Cookie': `__Host-mcp-consent=${nonce}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=300` } });
      });
    }
    if (request.method !== 'POST') return fail('method_not_allowed', 405, { Allow: 'POST' });
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') return fail('invalid_request', 415);
    const p = form(await readBody(request));
    if (!p) return fail('invalid_request');
    if (url.pathname === '/oauth/authorize') {
      const nonce = p.get('nonce') ?? '';
      const cookie = request.headers.get('cookie')?.split(';').map(x => x.trim()).find(x => x.startsWith('__Host-mcp-consent='))?.split('=')[1];
      if (request.headers.get('origin') !== config.origin || !/^[A-Za-z0-9_-]{43}$/.test(nonce) || cookie !== nonce) return fail('invalid_request', 403);
      return transaction(pool, async db => {
        if (!await rateLimit(db, 'owner-login', 10, 600)) { await audit(db, requestId, 'owner_login', 'rate_limited'); return fail('rate_limited', 429); }
        const { rows } = await db.query('DELETE FROM mcp.consent WHERE hash=$1 AND expires_at>now() RETURNING request', [hash(nonce)]);
        if (!rows.length) return fail('invalid_request');
        const original = rows[0].request, redirect = new URL(original.redirect_uri);
        redirect.searchParams.set('state', original.state);
        redirect.searchParams.set('iss', config.origin);
        if (p.get('decision') === 'deny') {
          redirect.searchParams.set('error', 'access_denied');
          await audit(db, requestId, 'consent', 'denied');
        } else {
          if (p.get('decision') !== 'approve' || !equalHash(p.get('owner_secret') ?? '', config.ownerSecretHash)) {
            await audit(db, requestId, 'owner_login', 'denied');
            return fail('access_denied', 403);
          }
          const id = randomUUID(), code = random();
          await db.query(`INSERT INTO mcp.grants(id,subject,client_id,resource,scopes,expires_at)
            VALUES($1,$5,$2,$3,$4,now()+interval '30 days')`, [id, config.clientId, resource, parseScopes(original.scope), config.ownerSubject ?? 'staging-owner']);
          await db.query(`INSERT INTO mcp.codes(hash,grant_id,redirect_uri,challenge,expires_at)
            VALUES($1,$2,$3,$4,now()+interval '60 seconds')`, [hash(code), id, original.redirect_uri, original.code_challenge]);
          redirect.searchParams.set('code', code);
          await audit(db, requestId, 'consent', 'approved', { subject: config.ownerSubject ?? 'staging-owner', grant_id: id });
        }
        return new Response(null, { status: 303, headers: { Location: redirect.href,
          'Set-Cookie': '__Host-mcp-consent=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' } });
      });
    }
    return transaction(pool, async db => {
      if (!await rateLimit(db, 'token', 120, 60)) return fail('rate_limited', 429);
      if (!clientAuthorized(request, p)) { await audit(db, requestId, 'oauth_client', 'denied'); return fail('invalid_client', 401); }
      if (url.pathname === '/oauth/revoke') {
        const { rows } = await db.query(`UPDATE mcp.grants SET revoked_at=now() WHERE client_id=$1
          AND id IN (SELECT grant_id FROM mcp.tokens WHERE hash=$2) RETURNING id`, [config.clientId, hash(p.get('token') ?? '')]);
        await audit(db, requestId, 'revocation', rows.length ? 'revoked' : 'unknown', { grant_id: rows[0]?.id });
        return new Response(null, { status: 200 });
      }
      if (p.get('resource') !== resource) return fail('invalid_target');
      if (p.get('grant_type') === 'authorization_code') {
        const { rows } = await db.query(`SELECT c.*,g.expires_at AS grant_expiry,g.revoked_at,g.scopes,g.client_id,g.resource
          FROM mcp.codes c JOIN mcp.grants g ON g.id=c.grant_id WHERE c.hash=$1 FOR UPDATE OF c,g`, [hash(p.get('code') ?? '')]);
        const c = rows[0], verifier = p.get('code_verifier') ?? '';
        if (!c || c.client_id !== config.clientId || c.resource !== resource || c.redirect_uri !== p.get('redirect_uri') ||
            !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) ||
            createHash('sha256').update(verifier).digest('base64url') !== c.challenge) return fail('invalid_grant');
        if (c.used_at) {
          await db.query('UPDATE mcp.grants SET revoked_at=now() WHERE id=$1', [c.grant_id]);
          await audit(db, requestId, 'code_replay', 'revoked', { grant_id: c.grant_id });
          return fail('invalid_grant');
        }
        if (c.revoked_at || new Date(c.expires_at) <= new Date() || new Date(c.grant_expiry) <= new Date()) return fail('invalid_grant');
        await db.query('UPDATE mcp.codes SET used_at=now() WHERE hash=$1', [c.hash]);
        await audit(db, requestId, 'token', 'issued', { grant_id: c.grant_id });
        return mint(db, { id: c.grant_id, expires_at: c.grant_expiry }, c.scopes);
      }
      if (p.get('grant_type') === 'refresh_token') {
        const { rows } = await db.query(`SELECT t.*,g.expires_at AS grant_expiry,g.revoked_at,g.client_id,g.resource
          FROM mcp.tokens t JOIN mcp.grants g ON g.id=t.grant_id WHERE t.hash=$1 AND t.kind='refresh' FOR UPDATE OF t,g`, [hash(p.get('refresh_token') ?? '')]);
        const t = rows[0];
        if (!t || t.client_id !== config.clientId || t.resource !== resource) return fail('invalid_grant');
        if (t.used_at) {
          await db.query('UPDATE mcp.grants SET revoked_at=now() WHERE id=$1', [t.grant_id]);
          await audit(db, requestId, 'refresh_replay', 'revoked', { grant_id: t.grant_id });
          return fail('invalid_grant');
        }
        const wanted = parseScopes(p.get('scope'), t.scopes);
        if (!wanted || wanted.some(s => !t.scopes.includes(s))) return fail('invalid_scope');
        if (t.revoked_at || new Date(t.expires_at) <= new Date() || new Date(t.grant_expiry) <= new Date()) return fail('invalid_grant');
        await db.query('UPDATE mcp.tokens SET used_at=now() WHERE hash=$1', [t.hash]);
        await audit(db, requestId, 'token', 'refreshed', { grant_id: t.grant_id });
        return mint(db, { id: t.grant_id, expires_at: t.grant_expiry }, wanted);
      }
      return fail('unsupported_grant_type');
    });
  }

  async function callTool(name, input, token, requestId) {
    // Provider reads happen outside the grant transaction. Recheck authorization
    // before saving the projected snapshot so revocation wins over a slow read.
    const report = name === 'get_marketing_report' ? await buildReport(input) : null;
    return transaction(pool, async db => {
      const auth = await authenticate(db, token, scopes[name], requestId);
      if (auth.response) return { ...toolError('Authorization required'), _meta: { 'mcp/www_authenticate': [challenge(scopes[name], 'invalid_token')] } };
      const context = { subject: auth.grant.subject, grant_id: auth.grant.id };
      if (report) {
        await db.query('INSERT INTO mcp.report_snapshots(id,subject,body) VALUES($1,$2,$3)', [report.report_id, context.subject, report]);
        await audit(db, requestId, name, 'success', context);
        return toolResult(report);
      }
      const { idempotency_key, ...payload } = input;
      const payloadHash = hash(JSON.stringify(payload));
      // Check retries before revalidating evidence age: a saved recommendation remains retryable.
      const existing = (await db.query('SELECT * FROM mcp.drafts WHERE subject=$1 AND idempotency_key=$2', [context.subject, idempotency_key])).rows[0];
      let draft = existing, created = false;
      if (!existing) {
        let evidence;
        try { evidence = await resolveEvidence(db, payload.supporting_evidence, context.subject); }
        catch {
          await audit(db, requestId, name, 'invalid_evidence', context);
          return toolError('Evidence must reference an available scalar metric in your aggregate report from the last 30 days.');
        }
        const inserted = await db.query(`INSERT INTO mcp.drafts(id,subject,idempotency_key,payload_hash,payload,payload_version,evidence_snapshot)
          VALUES($1,$2,$3,$4,$5,2,$6) ON CONFLICT(subject,idempotency_key) DO NOTHING RETURNING *`,
          [randomUUID(), context.subject, idempotency_key, payloadHash, payload, JSON.stringify(evidence)]);
        created = inserted.rows.length > 0;
        draft = inserted.rows[0] ?? (await db.query('SELECT * FROM mcp.drafts WHERE subject=$1 AND idempotency_key=$2', [context.subject, idempotency_key])).rows[0];
      }
      if (draft.payload_hash !== payloadHash) {
        await audit(db, requestId, name, 'idempotency_conflict', context);
        return toolError('Idempotency key already belongs to different content. Use a new key for a new recommendation.');
      }
      await audit(db, requestId, name, created ? 'created' : 'replayed', { ...context, draft_id: draft.id });
      return toolResult({ recommendation_id: draft.id, status: 'draft', review_status: draft.review_status,
        environment: config.environment ?? 'staging', created_at: new Date(draft.created_at).toISOString(),
        requires_owner_review: true, executes_actions: false });
    });
  }

  async function mcp(request, requestId) {
    const bearer = request.headers.get('authorization') ?? '';
    const token = /^Bearer [A-Za-z0-9_-]{43}$/.test(bearer) ? bearer.slice(7) : '';
    const auth = await transaction(pool, db => authenticate(db, token, undefined, requestId));
    if (auth.response) return auth.response;
    if (request.method !== 'POST') return fail('method_not_allowed', 405, { Allow: 'POST' });
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return fail('invalid_request', 415);
    let parsed;
    try { parsed = JSON.parse(await readBody(request)); } catch (e) { if (e.message === 'body_too_large') throw e; return fail('invalid_json'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('invalid_request');
    if (parsed?.method === 'tools/call') {
      const name = parsed.params?.name, required = Object.hasOwn(scopes, name ?? '') ? scopes[name] : undefined;
      if (required && !auth.grant.token_scopes.includes(required)) {
        await audit(pool, requestId, 'scope', 'denied', { grant_id: auth.grant.id, subject: auth.grant.subject });
        return deny(required, 403);
      }
      if (!required || !schemas[name].safeParse(parsed.params?.arguments).success) {
        await audit(pool, requestId, 'tool_input', 'invalid', { grant_id: auth.grant.id, subject: auth.grant.subject });
        return json({ jsonrpc: '2.0', id: parsed.id ?? null, error: { code: -32602, message: 'Unknown tool or invalid arguments' } });
      }
    }
    const server = new McpServer({ name: 'eppt-marketing-director', version: '1.0.0' });
    for (const [name, inputSchema] of Object.entries(schemas)) {
      const securitySchemes = [{ type: 'oauth2', scopes: [scopes[name]] }];
      server.registerTool(name, { inputSchema,
        description: name === 'get_marketing_report' ? 'Read existing EPPT aggregate reporting contracts. Preserve each source period, currency, freshness and limitations. No customer-level data. Use the returned report_id and a scalar metric_path (for example /sources/0/data/accounts/paying) as supporting evidence.' :
          'Save a review-only Marketing Director recommendation with evidence, commercial rationale, proposed action, priority and success measurement. Cannot accept, publish, send, change spend or execute actions. Reuse the same UUID idempotency_key on retries.',
        annotations: { readOnlyHint: name === 'get_marketing_report', destructiveHint: false, idempotentHint: true, openWorldHint: false },
        _meta: { securitySchemes },
      }, async input => {
        try { return await callTool(name, input, token, requestId); }
        catch { return toolError('Reporting or storage unavailable. Retry submissions with the same idempotency key.'); }
      });
    }
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, sessionIdGenerator: undefined });
    await server.connect(transport);
    try {
      const response = await transport.handleRequest(request, { parsedBody: parsed });
      // The JSON response is complete before closing this stateless request's transport.
      let body = await response.text();
      if (parsed.method === 'tools/list' && response.ok) {
        const listed = JSON.parse(body);
        for (const tool of listed.result?.tools ?? []) tool.securitySchemes = tool._meta.securitySchemes;
        body = JSON.stringify(listed);
      }
      if (parsed?.method !== 'tools/call') await audit(pool, requestId, 'mcp_protocol', String(response.status), { grant_id: auth.grant.id });
      return new Response(body || null, { status: response.status, headers: response.headers });
    } finally { await server.close(); }
  }

  async function route(request, requestId) {
    const url = new URL(request.url);
    if (basePath && url.pathname.startsWith(basePath + '/')) url.pathname = url.pathname.slice(basePath.length);
    if (url.origin !== config.origin || (request.headers.get('host') && request.headers.get('host') !== origin.host)) return fail('invalid_host', 403);
    const requestOrigin = request.headers.get('origin');
    if (requestOrigin && ![config.origin, 'https://chatgpt.com'].includes(requestOrigin)) return fail('invalid_origin', 403);
    if (request.method === 'GET' && url.pathname === '/healthz') return json({ status: 'ok', environment: config.environment ?? 'staging' });
    if (request.method === 'GET' && ['/.well-known/oauth-protected-resource', new URL(metadataUrl).pathname].includes(url.pathname)) {
      return json({ resource, authorization_servers: [config.origin], scopes_supported: [READ, SUBMIT], bearer_methods_supported: ['header'] });
    }
    if (request.method === 'GET' && url.pathname === '/.well-known/oauth-authorization-server') {
      return json({ issuer: config.origin, authorization_endpoint: `${config.origin}${basePath}/oauth/authorize`,
        token_endpoint: `${config.origin}${basePath}/oauth/token`, revocation_endpoint: `${config.origin}${basePath}/oauth/revoke`,
        response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
        token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
        revocation_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
        code_challenge_methods_supported: ['S256'], scopes_supported: [READ, SUBMIT],
        authorization_response_iss_parameter_supported: true });
    }
    if (!await rateLimit(pool, 'requests', 300, 60)) return fail('rate_limited', 429, { 'Retry-After': '60' });
    if (['/oauth/authorize', '/oauth/token', '/oauth/revoke'].includes(url.pathname)) return oauth(request, url, requestId);
    if (url.pathname === '/mcp') return mcp(request, requestId);
    return fail('not_found', 404);
  }

  return async request => {
    const requestId = randomUUID();
    let response;
    try {
      response = await route(request, requestId);
      if (response.status >= 400) await audit(pool, requestId, 'http_rejection', String(response.status));
    }
    catch (error) {
      // Never log raw exceptions, request bodies, authorization headers or OAuth URLs.
      response = fail(error.message === 'body_too_large' ? 'body_too_large' : 'service_unavailable', error.message === 'body_too_large' ? 413 : 503);
    }
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    if (!response.headers.has('Referrer-Policy')) response.headers.set('Referrer-Policy', 'no-referrer');
    if (!response.headers.has('Content-Security-Policy')) response.headers.set('Content-Security-Policy', "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    response.headers.set('X-Request-Id', requestId);
    return response;
  };
}
