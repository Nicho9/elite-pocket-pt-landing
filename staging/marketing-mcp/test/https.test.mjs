import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request as httpsRequest } from 'node:https';
import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { recommendation } from './contracts-fixture.mjs';

test('real loopback HTTPS, OAuth and official MCP SDK interoperate with certificate verification', async () => {
  const local = new URL('../.local/', import.meta.url);
  const config = JSON.parse(readFileSync(new URL('config.json', local), 'utf8'));
  const secrets = JSON.parse(readFileSync(new URL('owner-credentials.json', local), 'utf8'));
  const ca = readFileSync(new URL('server-cert.pem', local));
  const origin = 'https://localhost:8790';
  const server = spawn(process.execPath, ['src/start.mjs'], { cwd: new URL('../', import.meta.url), env: { ...process.env, MCP_STAGING_TEST_PORT: '8790' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const fetchHttps = async (url, init = {}) => {
    const req = new Request(url, init);
    const body = req.body ? Buffer.from(await req.arrayBuffer()) : undefined;
    return new Promise((resolve, reject) => {
      const stream = httpsRequest(req.url, { method: req.method, headers: Object.fromEntries(req.headers),
        ca, rejectUnauthorized: true, family: 4, timeout: 5000 }, res => {
        const chunks = [];
        res.on('data', b => chunks.push(b));
        res.on('end', () => resolve(new Response(chunks.length ? Buffer.concat(chunks) : null,
          { status: res.statusCode, headers: res.headers })));
      });
      stream.on('error', reject);
      stream.on('timeout', () => stream.destroy(new Error('HTTPS request timed out')));
      stream.end(body);
    });
  };
  const post = (path, data, headers = {}) => fetchHttps(`${origin}${path}`, { method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(data).toString() });
  let client;
  try {
    await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw new Error('HTTPS server did not start'); })]);
    assert.equal((await fetchHttps(`${origin}/healthz`)).status, 200);
    const metadata = await (await fetchHttps(`${origin}/.well-known/oauth-protected-resource/mcp`)).json();
    assert.equal(metadata.resource, `${origin}/mcp`);
    const verifier = randomBytes(32).toString('base64url');
    const params = { client_id: config.clientId, redirect_uri: config.redirectUris[0], response_type: 'code',
      resource: metadata.resource, scope: 'marketing:read marketing:submit', state: randomUUID(),
      code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') };
    const consent = await fetchHttps(`${origin}/oauth/authorize?${new URLSearchParams(params)}`);
    assert.equal(consent.status, 200);
    const nonce = (await consent.text()).match(/name="nonce" value="([^"]+)"/)[1];
    const approval = await post('/oauth/authorize', { nonce, decision: 'approve', owner_secret: secrets.ownerSecret },
      { Origin: origin, Cookie: consent.headers.get('set-cookie').split(';')[0] });
    assert.equal(approval.status, 303);
    const tokens = await post('/oauth/token', { grant_type: 'authorization_code', client_id: config.clientId,
      client_secret: secrets.clientSecret, code: new URL(approval.headers.get('location')).searchParams.get('code'),
      code_verifier: verifier, redirect_uri: params.redirect_uri, resource: metadata.resource });
    assert.equal(tokens.status, 200);
    const access = await tokens.json();
    client = new Client({ name: 'real-https-acceptance', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(metadata.resource), {
      fetch: fetchHttps, requestInit: { headers: { Authorization: `Bearer ${access.access_token}` } },
    }));
    assert.equal((await client.listTools()).tools.length, 2);
    const report = await client.callTool({ name: 'get_marketing_report', arguments: {} });
    assert.equal(report.structuredContent.environment, 'staging');
    assert.equal(Object.keys(report.structuredContent.sections).length, 7);
    const result = await client.callTool({ name: 'submit_marketing_recommendation', arguments: {
      idempotency_key: randomUUID(), ...recommendation(report.structuredContent.report_id),
    } });
    assert.equal(result.structuredContent.status, 'draft');
    assert.equal((await post('/oauth/revoke', { client_id: config.clientId, client_secret: secrets.clientSecret, token: access.refresh_token })).status, 200);
  } finally {
    await client?.close();
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
});
