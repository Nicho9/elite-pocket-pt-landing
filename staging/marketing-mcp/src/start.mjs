import { createServer } from 'node:https';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createApp } from './app.mjs';
import { openDatabase } from './store.mjs';
import { trafficFixture } from '../test/contracts-fixture.mjs';

const local = new URL('../.local/', import.meta.url);
const config = JSON.parse(readFileSync(new URL('config.json', local), 'utf8'));
// A second loopback port lets TLS regression tests leave the accepted tunnel alone.
if (process.env.MCP_STAGING_TEST_PORT === '8790') config.origin = 'https://localhost:8790';
config.environment = 'staging';
const pool = openDatabase(config.database);
const app = createApp(config, pool, { traffic: async period => trafficFixture(period) });
const server = createServer({ key: readFileSync(new URL('server-key.pem', local)),
  cert: readFileSync(new URL('server-cert.pem', local)), minVersion: 'TLSv1.2',
  maxHeaderSize: 8192, requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
  try {
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) { res.writeHead(400).end(); return; }
    const request = new Request(`${config.origin}${req.url}`, { method: req.method, headers: req.headers,
      ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Readable.toWeb(req), duplex: 'half' }) });
    const response = await app(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch { res.writeHead(503, { 'Cache-Control': 'no-store' }).end('{"error":"service_unavailable"}'); }
});
server.listen(Number(new URL(config.origin).port), '127.0.0.1', () => console.log(`Contract-adapter MCP staging (synthetic fixtures) ready at ${config.origin}/mcp`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(async () => { await pool.end(); process.exit(0); }));
