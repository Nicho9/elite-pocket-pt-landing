import { transportConfig } from '../lib/config.mjs';
import { createTransport } from '../lib/transport.mjs';
let handler;
export default { async fetch(request) {
  if (process.env.EPPT_MCP_ENABLED !== 'true') return Response.json({ error: 'not_enabled' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  try { handler ??= createTransport(transportConfig(process.env)); return await handler(request); }
  catch { return Response.json({ error: 'service_unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
} };
