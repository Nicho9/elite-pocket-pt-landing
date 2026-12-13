import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp, hash, READ, SUBMIT } from '../src/app.mjs';
import { openDatabase } from '../src/store.mjs';
import { recommendation, reportId } from './contracts-fixture.mjs';
import { createReportingAdapter, databaseContracts } from '../../../src/lib/marketing-director/reporting.mjs';

const config = JSON.parse(readFileSync(new URL('../.local/config.json', import.meta.url), 'utf8'));
const credentials = JSON.parse(readFileSync(new URL('../.local/owner-credentials.json', import.meta.url), 'utf8'));
const pool = openDatabase(config.database), app = createApp(config, pool), origin = config.origin;
const resource = `${origin}/mcp`;
const password = execFileSync('/usr/bin/security', ['find-generic-password', '-s', 'elite-pocket-pt-organic-staging-db', '-a', 'nicho', '-w'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const admin = new pg.Client({ ...config.database, user: 'nicho', password });
before(async () => {
  await admin.connect();
  assert.equal((await admin.query('SELECT current_database() AS name')).rows[0].name, 'eppt_marketing_mcp_staging');
  const body = await createReportingAdapter({ queryContract: databaseContracts(pool), environment: 'staging' })({ sections: ['commercial'] });
  await admin.query('INSERT INTO mcp.report_snapshots(id,subject,body) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET created_at=now(),body=excluded.body', [reportId, 'staging-owner', { ...body, report_id: reportId }]);
});
beforeEach(async () => { await admin.query('DELETE FROM mcp.limits'); });
after(async () => { await pool.end(); await admin.end(); });
const post = (path, body, headers = {}) => app(new Request(`${origin}${path}`, { method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body).toString() }));
const tokenPost = params => post('/oauth/token', { client_id: config.clientId, client_secret: credentials.clientSecret, resource, ...params });
const rpc = (token, name, args) => app(new Request(resource, { method: 'POST', headers: {
  Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
  'MCP-Protocol-Version': '2025-11-25',
}, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }));
const report = { sections: ['commercial'] };
const draft = () => ({ idempotency_key: randomUUID(), ...recommendation() });

async function begin(scope = READ, overrides = {}) {
  const verifier = randomBytes(32).toString('base64url');
  const params = { response_type: 'code', client_id: config.clientId, redirect_uri: config.redirectUris[0], resource,
    scope, state: randomUUID(), code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'), ...overrides };
  const response = await app(new Request(`${origin}/oauth/authorize?${new URLSearchParams(params)}`));
  const html = await response.text();
  return { verifier, params, response, nonce: html.match(/name="nonce" value="([^"]+)"/)?.[1], cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function consent(scope = READ) {
  const pending = await begin(scope);
  assert.equal(pending.response.status, 200);
  const approved = await post('/oauth/authorize', { nonce: pending.nonce, owner_secret: credentials.ownerSecret, decision: 'approve' },
    { Origin: origin, Cookie: pending.cookie });
  assert.equal(approved.status, 303);
  const location = new URL(approved.headers.get('location'));
  assert.equal(location.searchParams.get('state'), pending.params.state);
  assert.equal(location.searchParams.get('iss'), origin);
  return { ...pending, code: location.searchParams.get('code') };
}
async function login(scope = READ) {
  const c = await consent(scope);
  const params = { grant_type: 'authorization_code', code: c.code, code_verifier: c.verifier, redirect_uri: c.params.redirect_uri };
  const response = await tokenPost(params);
  assert.equal(response.status, 200);
  return { ...await response.json(), params };
}

test('configuration refuses non-local databases, HTTP and untrusted redirects', () => {
  assert.throws(() => openDatabase({ ...config.database, database: 'postgres' }));
  assert.throws(() => openDatabase({ ...config.database, host: 'production.example' }));
  assert.throws(() => createApp({ ...config, origin: 'http://localhost:8789' }, pool));
  assert.throws(() => createApp({ ...config, redirectUris: ['https://chatgpt.com/#bad'] }, pool));
});
test('OAuth metadata, no anonymous tool access, no caching', async () => {
  const md = await app(new Request(`${origin}/.well-known/oauth-protected-resource/mcp`));
  assert.deepEqual((await md.json()).scopes_supported, [READ, SUBMIT]);
  const as = await (await app(new Request(`${origin}/.well-known/oauth-authorization-server`))).json();
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.equal(as.registration_endpoint, undefined);
  const response = await rpc('', 'get_marketing_report', report);
  assert.equal(response.status, 401);
  assert.match(response.headers.get('www-authenticate'), /resource_metadata=/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});
test('unknown scopes, target, client, redirect and weak PKCE fail without redirects', async () => {
  for (const overrides of [{ scope: 'marketing:admin' }, { scope: '' }, { resource: 'https://wrong.example/mcp' },
    { client_id: 'intruder' }, { redirect_uri: 'https://evil.example/' }, { code_challenge_method: 'plain' }, { code_challenge: 'weak' }]) {
    const c = await begin(READ, overrides);
    assert.equal(c.response.status, 400);
    assert.equal(c.response.headers.get('location'), null);
  }
});
test('consent requires same-origin cookie, nonce, owner secret and explicit approval', async () => {
  const c = await begin();
  assert.equal(c.response.headers.get('referrer-policy'), 'same-origin');
  assert.equal(c.response.headers.get('content-security-policy'),
    `default-src 'none'; form-action 'self' ${config.redirectUris[0]}; frame-ancestors 'none'; base-uri 'none'`);
  for (const headers of [{}, { Origin: 'null', Cookie: c.cookie }, { Origin: 'https://evil.example', Cookie: c.cookie }, { Origin: origin }]) {
    assert.equal((await post('/oauth/authorize', { nonce: c.nonce, decision: 'approve', owner_secret: credentials.ownerSecret }, headers)).status, 403);
  }
  assert.equal((await post('/oauth/authorize', { nonce: c.nonce, decision: 'approve', owner_secret: 'wrong' }, { Origin: origin, Cookie: c.cookie })).status, 403);
  assert.equal((await post('/oauth/authorize', { nonce: c.nonce, decision: 'approve', owner_secret: credentials.ownerSecret }, { Origin: origin, Cookie: c.cookie })).status, 400);
  const denied = await begin();
  const response = await post('/oauth/authorize', { nonce: denied.nonce, decision: 'deny' }, { Origin: origin, Cookie: denied.cookie });
  assert.equal(new URL(response.headers.get('location')).searchParams.get('error'), 'access_denied');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
});
test('expired consent and authorization codes fail', async () => {
  const c = await begin();
  await admin.query("UPDATE mcp.consent SET expires_at=now()-interval '1 second' WHERE hash=$1", [hash(c.nonce)]);
  assert.equal((await post('/oauth/authorize', { nonce: c.nonce, owner_secret: credentials.ownerSecret, decision: 'approve' }, { Origin: origin, Cookie: c.cookie })).status, 400);
  const code = await consent();
  await admin.query("UPDATE mcp.codes SET expires_at=now()-interval '1 second' WHERE hash=$1", [hash(code.code)]);
  assert.equal((await tokenPost({ grant_type: 'authorization_code', code: code.code, code_verifier: code.verifier, redirect_uri: code.params.redirect_uri })).status, 400);
});
test('code exchange binds PKCE, redirect, resource and confidential client', async () => {
  const c = await consent();
  const args = { grant_type: 'authorization_code', code: c.code, code_verifier: c.verifier, redirect_uri: c.params.redirect_uri };
  for (const bad of [{ code_verifier: 'a'.repeat(43) }, { redirect_uri: 'https://evil.example/' }, { resource: 'https://other.example/mcp' }, { client_secret: 'invalid' }]) {
    assert.ok((await tokenPost({ ...args, ...bad })).status >= 400);
  }
  assert.equal((await tokenPost(args)).status, 200);
});
test('authorization code replay revokes the issued grant', async () => {
  const l = await login();
  assert.equal((await tokenPost(l.params)).status, 400);
  assert.equal((await rpc(l.access_token, 'get_marketing_report', report)).status, 401);
});
test('SDK client initializes, discovers exactly two tools and calls report', async () => {
  const l = await login();
  const client = new Client({ name: 'staging-test-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(resource), {
    requestInit: { headers: { Authorization: `Bearer ${l.access_token}` } },
    fetch: (url, init) => app(new Request(url, init)),
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name).sort(), ['get_marketing_report', 'submit_marketing_recommendation']);
    assert.equal(tools.find(t => t.name === 'submit_marketing_recommendation').annotations.readOnlyHint, false);
    assert.equal(tools[0]._meta.securitySchemes[0].type, 'oauth2');
    const result = await client.callTool({ name: 'get_marketing_report', arguments: report });
    assert.equal(result.structuredContent.environment, 'staging');
    assert.equal(result.structuredContent.sections.commercial.sources.length, 3);
  } finally { await client.close(); }
});
test('read and submit scopes are enforced independently', async () => {
  const read = await login(READ), submit = await login(SUBMIT);
  assert.equal((await rpc(read.access_token, 'submit_marketing_recommendation', draft())).status, 403);
  assert.equal((await rpc(submit.access_token, 'get_marketing_report', report)).status, 403);
  const result = await (await rpc(submit.access_token, 'submit_marketing_recommendation', draft())).json();
  assert.equal(result.result.structuredContent.status, 'draft');
});
test('unknown fields, invalid data, executable actions and unknown tools fail validation', async () => {
  const l = await login(`${READ} ${SUBMIT}`);
  for (const args of [{ ...draft(), status: 'published' }, { ...draft(), idempotency_key: 'bad' },
    { ...draft(), recommendation: 'x'.repeat(2001) }, { ...draft(), rationale: 'bad\u0000content' }, { ...draft(), report_id: 'real-report' }]) {
    const result = await (await rpc(l.access_token, 'submit_marketing_recommendation', args)).json();
    assert.equal(result.error.code, -32602);
  }
  assert.equal((await (await rpc(l.access_token, 'publish_campaign', {})).json()).error.code, -32602);
  assert.equal((await (await rpc(l.access_token, 'constructor', {})).json()).error.code, -32602);
});
test('concurrent duplicate requests yield one persistent draft; changed payload conflicts', async () => {
  const l = await login(SUBMIT), input = draft();
  const results = await Promise.all(Array.from({ length: 6 }, async () =>
    (await (await rpc(l.access_token, 'submit_marketing_recommendation', input)).json()).result));
  assert.equal(new Set(results.map(r => r.structuredContent.recommendation_id)).size, 1);
  const rows = await admin.query('SELECT count(*)::int AS n FROM mcp.drafts WHERE idempotency_key=$1', [input.idempotency_key]);
  assert.equal(rows.rows[0].n, 1);
  const conflict = await (await rpc(l.access_token, 'submit_marketing_recommendation', { ...input, title: 'Changed staging recommendation' })).json();
  assert.equal(conflict.result.isError, true);
  // New process/application instance has the same durable token and idempotency state.
  const second = createApp(config, pool);
  const response = await second(new Request(resource, { method: 'POST', headers: { Authorization: `Bearer ${l.access_token}`,
    'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 2,
    method: 'tools/call', params: { name: 'submit_marketing_recommendation', arguments: input } }) }));
  assert.equal((await response.json()).result.structuredContent.recommendation_id, results[0].structuredContent.recommendation_id);
});
test('refresh survives access expiry; scope escalation fails; rotation reuse revokes family', async () => {
  const l = await login();
  await admin.query("UPDATE mcp.tokens SET expires_at=now()-interval '1 second' WHERE hash=$1", [hash(l.access_token)]);
  assert.equal((await rpc(l.access_token, 'get_marketing_report', report)).status, 401);
  assert.equal((await tokenPost({ grant_type: 'refresh_token', refresh_token: l.refresh_token, scope: SUBMIT })).status, 400);
  const refreshed = await (await tokenPost({ grant_type: 'refresh_token', refresh_token: l.refresh_token })).json();
  assert.equal((await rpc(refreshed.access_token, 'get_marketing_report', report)).status, 200);
  assert.equal((await tokenPost({ grant_type: 'refresh_token', refresh_token: l.refresh_token })).status, 400);
  assert.equal((await rpc(refreshed.access_token, 'get_marketing_report', report)).status, 401);
  assert.equal((await tokenPost({ grant_type: 'refresh_token', refresh_token: refreshed.refresh_token })).status, 400);
});
test('refresh downscoping persists and expired refresh/grants fail', async () => {
  const l = await login(`${READ} ${SUBMIT}`);
  const down = await (await tokenPost({ grant_type: 'refresh_token', refresh_token: l.refresh_token, scope: READ })).json();
  assert.equal(down.scope, READ);
  assert.equal((await rpc(down.access_token, 'submit_marketing_recommendation', draft())).status, 403);
  assert.equal((await tokenPost({ grant_type: 'refresh_token', refresh_token: down.refresh_token, scope: SUBMIT })).status, 400);
  await admin.query("UPDATE mcp.tokens SET expires_at=now()-interval '1 second' WHERE hash=$1", [hash(down.refresh_token)]);
  assert.equal((await tokenPost({ grant_type: 'refresh_token', refresh_token: down.refresh_token })).status, 400);
});
test('revocation invalidates access and refresh immediately; unknown tokens return success', async () => {
  const l = await login();
  const revoke = token => post('/oauth/revoke', { client_id: config.clientId, client_secret: credentials.clientSecret, token });
  assert.equal((await revoke(l.access_token)).status, 200);
  assert.equal((await rpc(l.access_token, 'get_marketing_report', report)).status, 401);
  assert.equal((await tokenPost({ grant_type: 'refresh_token', refresh_token: l.refresh_token })).status, 400);
  assert.equal((await revoke('unknown')).status, 200);
});
test('Basic client authentication supported; duplicate form parameters rejected', async () => {
  const c = await consent();
  const basic = Buffer.from(`${config.clientId}:${credentials.clientSecret}`).toString('base64');
  assert.equal((await post('/oauth/token', { grant_type: 'authorization_code', code: c.code, code_verifier: c.verifier,
    redirect_uri: c.params.redirect_uri, resource }, { Authorization: `Basic ${basic}` })).status, 200);
  const r = await app(new Request(`${origin}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'client_id=x&client_id=y' }));
  assert.equal(r.status, 400);
});
test('DNS rebinding, foreign Origin, invalid protocol, oversized body and batches rejected', async () => {
  const l = await login();
  const request = (body, extra = {}) => new Request(resource, { method: 'POST', headers: { Authorization: `Bearer ${l.access_token}`,
    'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...extra }, body });
  assert.equal((await app(request('{}', { Host: 'evil.example' }))).status, 403);
  assert.equal((await app(request('{}', { Origin: 'https://evil.example' }))).status, 403);
  assert.equal((await app(request('x'.repeat(16385)))).status, 413);
  assert.equal((await app(request('{'))).status, 400);
  assert.equal((await app(request('[]'))).status, 400);
  assert.equal((await app(request('{"jsonrpc":"2.0","id":1,"method":"ping"}', { 'MCP-Protocol-Version': 'invalid' }))).status, 400);
});
test('owner login throttling is durable', async () => {
  for (let i = 0; i < 11; i++) {
    const c = await begin();
    const response = await post('/oauth/authorize', { nonce: c.nonce, owner_secret: 'wrong', decision: 'approve' }, { Origin: origin, Cookie: c.cookie });
    assert.equal(response.status, i < 10 ? 403 : 429);
  }
});
test('runtime role cannot alter drafts, read/alter audit or create tables', async () => {
  for (const query of ["UPDATE mcp.drafts SET status='draft'", 'DELETE FROM mcp.drafts', 'SELECT * FROM mcp.audit',
    'DELETE FROM mcp.audit', 'CREATE TABLE mcp.unwanted(id int)', 'CREATE TABLE public.unwanted(id int)']) {
    await assert.rejects(pool.query(query), e => e.code === '42501');
  }
});
test('audit failure rolls back draft; no success without durable audit', async () => {
  const l = await login(SUBMIT), input = draft();
  await admin.query('REVOKE INSERT ON mcp.audit FROM eppt_mcp_runtime');
  try {
    const response = await (await rpc(l.access_token, 'submit_marketing_recommendation', input)).json();
    assert.equal(response.result.isError, true);
    assert.equal((await admin.query('SELECT 1 FROM mcp.drafts WHERE idempotency_key=$1', [input.idempotency_key])).rowCount, 0);
  } finally { await admin.query('GRANT INSERT ON mcp.audit TO eppt_mcp_runtime'); }
});
test('audit and stored tokens contain no plaintext credentials or recommendation text', async () => {
  const l = await login(), input = draft();
  const events = (await admin.query('SELECT * FROM mcp.audit')).rows;
  assert.ok(events.some(e => e.event === 'scope' && e.outcome === 'denied'));
  assert.ok(events.some(e => e.event === 'refresh_replay' && e.outcome === 'revoked'));
  assert.ok(events.some(e => e.event === 'submit_marketing_recommendation' && e.outcome === 'replayed'));
  const serialized = JSON.stringify(events);
  for (const secret of [credentials.ownerSecret, credentials.clientSecret, password, l.access_token, l.refresh_token, input.recommendation]) assert.equal(serialized.includes(secret), false);
  const tokens = await admin.query('SELECT hash FROM mcp.tokens');
  assert.ok(tokens.rows.every(t => /^[a-f0-9]{64}$/.test(t.hash)));
});
