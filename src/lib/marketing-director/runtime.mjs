import { createHostedStore } from './rpc-store.mjs';
import { createGateway } from './gateway.mjs';
import { createOAuth } from './oauth.mjs';
import { json } from './gateway-security.mjs';
import { readTrafficReport } from '../marketing/trafficReport.ts';

let application;
export function hostedConfig(env) {
  // This backend is the trusted boundary; the isolated MCP project holds no DB key.
  if (env.EPPT_MCP_ORIGIN !== 'https://www.elitepocketpt.com' || env.EPPT_MCP_RESOURCE !== 'https://mcp.elitepocketpt.com/mcp') throw new Error('Invalid production resource');
  if (Object.keys(env).some(k => k.startsWith('EPPT_MCP_DB_') && env[k])) throw new Error('Direct MCP database configuration is prohibited');
  const redirectUris = JSON.parse(env.EPPT_MCP_REDIRECT_URIS ?? '[]');
  if (!Array.isArray(redirectUris) || redirectUris.length !== 1 || !/^https:\/\/chatgpt\.com\/(connector\/oauth\/[A-Za-z0-9_-]+|connector_platform_oauth_redirect)$/.test(redirectUris[0])) throw new Error('Exact ChatGPT callback required');
  if (env.EPPT_MCP_CLIENT_ID !== 'eppt-marketing-production' ||
    [env.EPPT_MCP_OWNER_SECRET_HASH, env.EPPT_MCP_CLIENT_SECRET_HASH, env.EPPT_MCP_GATEWAY_KEY_HASH].some(h => !/^[a-f0-9]{64}$/.test(h ?? '')) ||
    new Set([env.EPPT_MCP_OWNER_SECRET_HASH, env.EPPT_MCP_CLIENT_SECRET_HASH, env.EPPT_MCP_GATEWAY_KEY_HASH]).size !== 3) throw new Error('Separate production credential hashes required');
  return { origin: env.EPPT_MCP_ORIGIN, resource: env.EPPT_MCP_RESOURCE, environment: 'production',
    clientId: env.EPPT_MCP_CLIENT_ID, ownerSecretHash: env.EPPT_MCP_OWNER_SECRET_HASH, clientSecretHash: env.EPPT_MCP_CLIENT_SECRET_HASH,
    gatewayKeyHash: env.EPPT_MCP_GATEWAY_KEY_HASH, redirectUris };
}
function getApplication() {
  if (!application) {
    const config = hostedConfig(process.env), store = createHostedStore(process.env);
    application = { oauth: createOAuth(config, store), gateway: createGateway(config, store, { traffic: async period => {
      if (!process.env.VERCEL_ANALYTICS_TOKEN) throw new Error('traffic_not_configured');
      const r = await readTrafficReport(new Request(`${config.origin}/api/admin/marketing/traffic?period=${period}`), process.env.VERCEL_ANALYTICS_TOKEN);
      if (!r.ok) throw new Error('traffic_unavailable'); return r.json();
    } }) };
  }
  return application;
}
async function handle(request, operation) {
  if (process.env.EPPT_MCP_ENABLED !== 'true') return json({ error: 'not_enabled' }, 503);
  try { return await getApplication()[operation](request); }
  catch { return json({ error: 'service_unavailable' }, 503); }
}
export const handleMarketingDirector = request => handle(request, 'oauth');
export const handleMarketingDirectorGateway = request => handle(request, 'gateway');
