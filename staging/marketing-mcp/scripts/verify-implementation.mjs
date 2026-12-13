// Focused verification only. This script cannot deploy or connect to production.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const staging=fileURLToPath(new URL('../',import.meta.url));
const out=join(root,'output/marketing-director-34-35');mkdirSync(out,{recursive:true});
const checks=[
  ['oauth-adapter-workflow',process.execPath,['--test','--test-concurrency=1','test/https.test.mjs','test/security.test.mjs','test/workflow.test.mjs'],staging],
  ['dashboard-traffic',process.execPath,['--test','tests/marketing-director-dashboard.test.mjs','tests/marketing-traffic.test.mjs'],root],
  ['typescript',process.execPath,['node_modules/typescript/bin/tsc','--noEmit','--incremental','false','--pretty','false'],root],
  ['lint',process.execPath,['node_modules/eslint/bin/eslint.js','src/app/admin/marketing/MarketingDirectorRecommendations.tsx','src/app/api/admin/marketing/recommendations/route.ts','src/app/api/marketing-director','src/app/.well-known','src/lib/marketing/trafficReport.ts','src/lib/marketing-director'],root],
  ['hosted-build-http',process.execPath,['scripts/check-hosted-build.mjs'],staging],
];
const summary={captured_at:new Date().toISOString(),scope:'Local isolated synthetic staging only; no production SQL/deployments',checks:[]};
for(const [name,command,args,cwd] of checks){
  let output='';const child=spawn(command,args,{cwd,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','pipe']});
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>output+=chunk);
  const code=await new Promise((resolve,reject)=>{child.on('exit',resolve);child.on('error',reject);});
  writeFileSync(join(out,`${name}.log`),output);
  summary.checks.push({name,exit_code:code,log:`${name}.log`});console.log(`${name}: ${code===0?'PASS':'FAIL'}`);
  if(code!==0){console.log(output);break;}
}
writeFileSync(join(out,'verification.json'),JSON.stringify(summary,null,2)+'\n');
if(summary.checks.length!==checks.length || summary.checks.some(c=>c.exit_code!==0))process.exitCode=1;
