import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {loadIntegration} from '../scripts/load-consultation-integration.mjs';

test('server PDF asset loader reads only the existing Geist font and branded report logo',async()=>{
  const root=process.cwd(),reads=[],renders=[];
  const {reportLogoPath}=loadIntegration('reportPresentation');
  const {consultationRuntime}=loadIntegration('runtime',{
    'node:fs/promises':{readFile:async file=>{reads.push(path.relative(root,file));return fs.readFile(file);}},
    'node:path':{default:path},
    '@supabase/supabase-js':{createClient(){throw new Error('No provider access permitted in asset test');}},
    resend:{Resend:class{}},
    './server':{Failure:class extends Error{}},
    './delivery':{reportBucket:'consultation-reports',reportDeliveryService:d=>d},
    './pdf':{generateApprovedPdf:(report,assets,hash)=>{renders.push({report,assets,hash});return new Uint8Array([1]);}},
    './newsletter':{consultationNewsletterStatus(){throw new Error('No marketing access permitted');}},
  },{process:{cwd:()=>root,env:{}}});
  const snapshot={synthetic:false},hash='a'.repeat(64),runtime=consultationRuntime();
  await Promise.all([runtime.delivery.render(snapshot,hash),runtime.delivery.render(snapshot,hash)]);
  const logo=path.join('public',reportLogoPath);
  assert.deepEqual(reads.toSorted(),['public/fonts/Geist-Regular.ttf',logo].toSorted());
  assert.equal(renders[0].assets.fontBase64,(await fs.readFile(path.join(root,'public/fonts/Geist-Regular.ttf'))).toString('base64'));
  assert.equal(renders[0].assets.logoDataUrl,'data:image/png;base64,'+(await fs.readFile(path.join(root,logo))).toString('base64'));
  assert.equal(renders[0].report,snapshot);assert.equal(renders[0].hash,hash);
  assert.equal(renders[1].assets,renders[0].assets);
});
