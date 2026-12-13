export function assertIsolatedEnvironment(env) {
  // Defense in depth. Deployment review must also prohibit linked team secrets.
  if (Object.entries(env).some(([k, v]) => v && /^(?:EPPT_MCP_DB_|SB_|SUPABASE_|NEXT_PUBLIC_SUPABASE_|PG(?:HOST|PORT|USER|PASSWORD|DATABASE)|DATABASE_URL$|STRIPE_|RESEND_|META_|ZERNIO_|VERCEL_ANALYTICS_TOKEN$|EPPT_MCP_(?:OWNER_SECRET|CLIENT_SECRET|GATEWAY_KEY_HASH))/.test(k))) throw new Error('Non-transport credential in MCP environment');
}
export function transportConfig(env) {
  assertIsolatedEnvironment(env);
  if (env.EPPT_MCP_RESOURCE !== 'https://mcp.elitepocketpt.com/mcp' ||
    env.EPPT_MCP_AUTHORIZATION_SERVER !== 'https://www.elitepocketpt.com' ||
    env.EPPT_MCP_GATEWAY_URL !== 'https://www.elitepocketpt.com/api/internal/marketing-director' ||
    !/^[A-Za-z0-9_-]{43}$/.test(env.EPPT_MCP_GATEWAY_KEY ?? '')) throw new Error('Invalid pinned gateway configuration');
  return { resource: env.EPPT_MCP_RESOURCE, issuer: env.EPPT_MCP_AUTHORIZATION_SERVER,
    gateway: env.EPPT_MCP_GATEWAY_URL, gatewayKey: env.EPPT_MCP_GATEWAY_KEY };
}
