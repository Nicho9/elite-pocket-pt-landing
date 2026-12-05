// Inspect actual Next traces and Vercel Build Output API functions. No exclusions.
// Usage: node scripts/check-consultation-bundles.mjs BUILD_ROOT REPORT_JSON [--baseline]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const root=path.resolve(process.argv[2]||'.'),destination=process.argv[3],baseline=process.argv.includes('--baseline');
const assets=['public/fonts/Geist-Regular.ttf','public/elite-pocket-pt-hero-overlay-cropped.png'];
const walk=(dir,ancestors=new Set())=>{
  if(!fs.existsSync(dir))return [];
  const real=fs.realpathSync(dir);assert.ok(!ancestors.has(real),`Directory cycle: ${dir}`);
  const next=new Set([...ancestors,real]);
  return fs.readdirSync(dir).flatMap(name=>{const file=path.join(dir,name);return fs.statSync(file).isDirectory()?walk(file,next):[file];});
};
const relative=(base,file)=>path.relative(base,file).split(path.sep).join('/');
function summarize(name,files,base){
  const rows=[...new Set(files)].map(file=>({path:relative(base,file),bytes:fs.statSync(file).size}));
  const groups=new Map();
  for(const row of rows){
    const name=row.path.replace(/^.*?(?=public\/|node_modules\/|\.next\/)/,'');
    const parts=name.split('/');let group;
    if(parts[0]==='public')group=parts.length>2?parts.slice(0,2).join('/'):'public (root assets)';
    else if(parts[0]==='node_modules')group=parts.slice(0,parts[1].startsWith('@')?3:2).join('/');
    else group=parts[0];
    groups.set(group,(groups.get(group)||0)+row.bytes);
  }
  return {name,bytes:rows.reduce((n,x)=>n+x.bytes,0),fileCount:rows.length,groups:[...groups].sort((a,b)=>b[1]-a[1]),files:rows.sort((a,b)=>b.bytes-a.bytes)};
}
const traces=[];
const traceRoot=path.join(root,'.next/server/app/api/consultations');
for(const file of walk(traceRoot).filter(p=>p.endsWith('.nft.json'))){
  const paths=JSON.parse(fs.readFileSync(file,'utf8')).files.map(p=>path.resolve(path.dirname(file),p));
  for(const p of paths)assert.ok(fs.existsSync(p),`Missing traced dependency: ${p}`);
  traces.push(summarize(relative(root,file),paths,root));
}
const functionRoot=path.join(root,'.vercel/output/functions'),functions=[];
function collectFunctions(dir){
  if(!fs.existsSync(dir))return;
  for(const name of fs.readdirSync(dir)){
    const target=path.join(dir,name);
    if(!fs.statSync(target).isDirectory())continue;
    if(name.endsWith('.func'))functions.push(summarize(relative(functionRoot,target),walk(target),target));
    else collectFunctions(target);
  }
}
collectFunctions(functionRoot);
assert.ok(traces.length||functions.length,'No production traces or function bundles found');
const consultationFunctions=functions.filter(x=>x.name.startsWith('api/consultations/'));
for(const report of [...traces,...consultationFunctions]){
  const publicFiles=report.files.filter(x=>/(^|\/)public\//.test(x.path));
  if(!baseline){
    assert.ok(report.bytes<200_000_000,`Consultation exceeds 200 MB target: ${report.name}`);
    assert.deepEqual(publicFiles.map(x=>x.path.slice(x.path.indexOf('public/'))).sort(),assets.toSorted(),`Unexpected public assets: ${report.name}`);
    const leaked=report.files.filter(x=>!x.path.includes('node_modules/')&&/(^|\/)(tests|scripts|docs|output|tmp)\//.test(x.path));
    assert.deepEqual(leaked,[],`Development files in ${report.name}`);
  }
}
if(!baseline)for(const fn of functions)assert.ok(fn.bytes<250_000_000,`Function exceeds 250 MB: ${fn.name}`);
const assetHashes=Object.fromEntries(assets.map(name=>[name,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex')]));
const result={root,measuredAt:new Date().toISOString(),units:'bytes (decimal MB = bytes / 1e6; MiB = bytes / 1048576)',baseline,assetHashes,traces,functions};
if(destination)fs.writeFileSync(destination,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({traces:traces.map(({name,bytes,fileCount})=>({name,bytes,fileCount})),functions:functions.map(({name,bytes,fileCount})=>({name,bytes,fileCount})),assetHashes},null,2));
