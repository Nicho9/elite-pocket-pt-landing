// Compile the actual hosted routes and UI in a minimal temporary Next application.
// No .env files or credentials are copied. No deployment and no production calls.
import { mkdtempSync, mkdirSync, cpSync, writeFileSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const target=mkdtempSync(join(tmpdir(),'eppt-director-build-'));
for(const name of ['src/lib/marketing-director','src/lib/marketing/trafficReport.ts',
  'src/app/api/marketing-director','src/app/.well-known','src/app/api/admin/marketing/recommendations',
  'src/app/api/admin/newsletter/auth.ts','src/app/api/admin/newsletter/responses.ts',
  'src/app/admin/marketing/MarketingDirectorRecommendations.tsx']) {
  mkdirSync(dirname(join(target,name)),{recursive:true});cpSync(join(root,name),join(target,name),{recursive:true});
}
cpSync(join(root,'package.json'),join(target,'package.json'));
symlinkSync(join(root,'node_modules'),join(target,'node_modules'),'dir');
writeFileSync(join(target,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'ES2017',lib:['dom','dom.iterable','esnext'],allowJs:true,skipLibCheck:true,strict:true,noEmit:true,esModuleInterop:true,module:'esnext',moduleResolution:'bundler',jsx:'react-jsx'},include:['src/**/*','next-env.d.ts'],exclude:['node_modules']}));
writeFileSync(join(target,'next.config.mjs'),'export default { serverExternalPackages: ["pg"], experimental: { cpus: 1 } };');
writeFileSync(join(target,'src/app/layout.tsx'),'export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}');
writeFileSync(join(target,'src/app/page.tsx'),'"use client"; import Recommendations from "./admin/marketing/MarketingDirectorRecommendations"; const getToken=async()=>"synthetic-not-a-session"; export default function Page(){return <Recommendations getToken={getToken}/>;}');
const env={PATH:process.env.PATH,HOME:target,TMPDIR:tmpdir(),NEXT_TELEMETRY_DISABLED:'1',EPPT_MCP_ENABLED:'false'};
const build=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'build','--webpack'],{cwd:target,env,stdio:['ignore','pipe','pipe']});
let output='';for(const stream of [build.stdout,build.stderr])stream.on('data',chunk=>{output+=chunk;process.stdout.write(chunk);});
const [status]=await once(build,'exit');
if(status!==0)process.exit(status??1);
// Save a safe path marker for the follow-up local HTTP smoke test.
writeFileSync(new URL('../.local/hosted-build-path.txt',import.meta.url),target,{mode:0o600});
console.log('Hosted-route build passed without environment files, deployment, or production access.');
const server=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'start','-H','127.0.0.1','-p','3997'],
  {cwd:target,env:{...env,SB_URL:'https://fixture.invalid',SB_ANON_KEY:'synthetic-public-key'},stdio:['ignore','pipe','pipe']});
try {
  await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('Local Next startup timed out')),15000);
    server.stdout.on('data',chunk=>{if(String(chunk).includes('Ready')){clearTimeout(timeout);resolve();}});
    server.once('exit',()=>{clearTimeout(timeout);reject(new Error('Local Next server failed to start'));});
  });
  for(const path of ['/api/marketing-director/mcp','/.well-known/oauth-authorization-server','/.well-known/oauth-protected-resource/api/marketing-director/mcp']) {
    const response=await fetch(`http://127.0.0.1:3997${path}`);assert.equal(response.status,503);assert.equal((await response.json()).error,'not_enabled');
  }
  assert.equal((await fetch('http://127.0.0.1:3997/api/admin/marketing/recommendations')).status,401);
  console.log('Built Next routes: 3 disabled MCP/OAuth endpoints and unauthorized admin request verified over local HTTP.');
} finally { if (server.exitCode===null) { server.kill('SIGTERM'); await once(server,'exit'); } }
