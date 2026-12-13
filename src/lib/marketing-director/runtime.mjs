import pg from 'pg';
import { createApp } from './mcp.mjs';
import { readTrafficReport } from '../marketing/trafficReport.ts';

let application;
export function hostedConfig(env) {
  const origin = env.EPPT_MCP_ORIGIN;
  if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://')) throw new Error('Invalid MCP origin');
  const redirectUris = JSON.parse(env.EPPT_MCP_REDIRECT_URIS ?? '[]');
  if (!Array.isArray(redirectUris) || redirectUris.length !== 1 || !/^https:\/\/chatgpt\.com\/(connector\/oauth\/[A-Za-z0-9_-]+|connector_platform_oauth_redirect)$/.test(redirectUris[0])) throw new Error('Exact ChatGPT callback required');
  const user = env.EPPT_MCP_DB_USER;
  if (!/^eppt_mcp_runtime\.[a-z0-9]+$/.test(user ?? '') ||
    !env.EPPT_MCP_DB_HOST?.endsWith('.pooler.supabase.com') || env.EPPT_MCP_DB_PORT !== '6543' ||
    env.EPPT_MCP_DB_NAME !== 'postgres' || !env.EPPT_MCP_DB_PASSWORD || !env.EPPT_MCP_DB_CA) throw new Error('Restricted TLS pooler configuration required');
  return { origin, basePath: '/api/marketing-director', environment: 'production', ownerSubject: 'marketing-director-owner',
    clientId: env.EPPT_MCP_CLIENT_ID, ownerSecretHash: env.EPPT_MCP_OWNER_SECRET_HASH, clientSecretHash: env.EPPT_MCP_CLIENT_SECRET_HASH,
    redirectUris, database: { host: env.EPPT_MCP_DB_HOST, port: 6543, database: 'postgres', user,
      password: env.EPPT_MCP_DB_PASSWORD, ssl: { rejectUnauthorized: true, ca: env.EPPT_MCP_DB_CA },
      max: 1, connectionTimeoutMillis: 3000, idleTimeoutMillis: 1000, allowExitOnIdle: true,
      statement_timeout: 10000, application_name: 'eppt-marketing-director' } };
}
export async function handleMarketingDirector(request) {
  // This feature cannot start merely because the existing website has production credentials.
  if (process.env.EPPT_MCP_ENABLED !== 'true') return Response.json({ error: 'not_enabled' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  try {
    if (!application) {
      const config = hostedConfig(process.env), pool = new pg.Pool(config.database);
      pool.on('error', () => { /* Idle connection failures are retried on the next request; never log credentials. */ });
      application = createApp(config, pool, { traffic: async period => {
        if (!process.env.VERCEL_ANALYTICS_TOKEN) throw new Error('traffic_not_configured');
        const response = await readTrafficReport(new Request(`${config.origin}/api/admin/marketing/traffic?period=${period}`), process.env.VERCEL_ANALYTICS_TOKEN);
        if (!response.ok) throw new Error('traffic_unavailable');
        return response.json();
      } });
    }
    return await application(request);
  } catch { return Response.json({ error: 'service_unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
