import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers/marketing-director-harness.mjs';
import { hash } from '../../src/lib/marketing-director/gateway-security.mjs';
import * as security from '../../src/lib/marketing-director/gateway-security.mjs';
import { createOAuth } from '../../src/lib/marketing-director/oauth.mjs';
import { createGateway } from '../../src/lib/marketing-director/gateway.mjs';
import isolatedEntry from '../../services/marketing-director-mcp/api/index.mjs';
const env={EPPT_MCP_ENABLED:'false',EPPT_MCP_ORIGIN:'https://www.elitepocketpt.com',EPPT_MCP_RESOURCE:'https://mcp.elitepocketpt.com/mcp',
  EPPT_MCP_CLIENT_ID:'eppt-marketing-production',EPPT_MCP_REDIRECT_URIS:'["https://chatgpt.com/connector/oauth/production-test"]',
  EPPT_MCP_OWNER_SECRET_HASH:hash('synthetic-owner'),EPPT_MCP_CLIENT_SECRET_HASH:hash('synthetic-client'),EPPT_MCP_GATEWAY_KEY_HASH:hash('synthetic-gateway')};
function runtime(environment=env){let calls=0;const application=load('lib/marketing-director/runtime.mjs',{
  './rpc-store.mjs':{createHostedStore(){calls++;return {};}},'./gateway.mjs':{createGateway},'./oauth.mjs':{createOAuth},
  './gateway-security.mjs':security,'../marketing/trafficReport.ts':{readTrafficReport(){throw new Error('unexpected provider call');}},
},()=>{throw new Error('unexpected network call');},{process:{env:environment}});return {application,calls:()=>calls};}
test('website and isolated transport are disabled by default without initializing privileged clients',async()=>{
  const r=runtime();assert.equal((await r.application.handleMarketingDirectorGateway(new Request(`${env.EPPT_MCP_ORIGIN}/api/internal/marketing-director`))).status,503);
  assert.equal((await r.application.handleMarketingDirector(new Request(`${env.EPPT_MCP_ORIGIN}/.well-known/oauth-authorization-server`))).status,503);assert.equal(r.calls(),0);
  const previous=process.env.EPPT_MCP_ENABLED;process.env.EPPT_MCP_ENABLED='false';
  try{assert.equal((await isolatedEntry.fetch(new Request(env.EPPT_MCP_RESOURCE))).status,503);}finally{if(previous===undefined)delete process.env.EPPT_MCP_ENABLED;else process.env.EPPT_MCP_ENABLED=previous;}
});
test('trusted runtime rejects direct SQL credentials, ambiguous callback, resource drift and reused secrets',()=>{
  const {application:a}=runtime();assert.equal(a.hostedConfig(env).resource,env.EPPT_MCP_RESOURCE);
  for(const override of [{EPPT_MCP_DB_PASSWORD:'synthetic'},{EPPT_MCP_ORIGIN:'https://evil.test'},{EPPT_MCP_RESOURCE:'https://evil.test/mcp'},
    {EPPT_MCP_REDIRECT_URIS:'["https://chatgpt.com/*"]'},{EPPT_MCP_CLIENT_SECRET_HASH:env.EPPT_MCP_OWNER_SECRET_HASH}])assert.throws(()=>a.hostedConfig({...env,...override}));
});
test('authorization metadata binds distinct issuer and resource; former website MCP endpoint is not a transport',async()=>{
  const {application:a}=runtime({...env,EPPT_MCP_ENABLED:'true'});
  const metadata=await (await a.handleMarketingDirector(new Request(`${env.EPPT_MCP_ORIGIN}/.well-known/oauth-authorization-server`))).json();
  assert.equal(metadata.issuer,env.EPPT_MCP_ORIGIN);assert.equal(metadata.token_endpoint,`${env.EPPT_MCP_ORIGIN}/api/marketing-director/oauth/token`);
  // Exercise the route with a real audit stub; no former website MCP fallback exists.
  const oauth=createOAuth(a.hostedConfig(env),{audit:async()=>({ok:true})});
  assert.equal((await oauth(new Request(`${env.EPPT_MCP_ORIGIN}/api/marketing-director/mcp`))).status,404);
});
