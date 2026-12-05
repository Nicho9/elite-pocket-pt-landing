import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {loadConsultation} from '../scripts/load-consultation-module.mjs';
const {newSyntheticAssessment}=loadConsultation('fixtures');
const {buildSyntheticReport}=loadConsultation('report');
const {massLabel,minutesLabel,metabolicComparisonChart,rerReference,reportLogoPath}=loadConsultation('reportPresentation');
const report=()=>buildSyntheticReport(newSyntheticAssessment());
test('mass display is consistent at one decimal without rounding raw calculations',()=>{
  const r=report(),before=structuredClone(r.body.value);
  assert.equal(massLabel(r.body.value.fatKg),'11.7 kg');assert.equal(massLabel(r.body.value.fatFreeKg),'68.3 kg');
  assert.deepEqual(structuredClone(r.body.value),before);assert.equal(massLabel(null),'Unavailable');
});
test('all metabolic points use the same zero-based kcal/day axis',()=>{
  const chart=metabolicComparisonChart(report());assert.equal(chart.minimum,0);assert.equal(chart.maximum,2500);
  assert.deepEqual(Array.from(chart.ticks),[0,500,1000,1500,2000,2500]);
  assert.equal(chart.rows[0].value,1800);assert.equal(chart.rows[0].fraction,.72);assert.equal(chart.rows[0].measured,true);
  assert.equal(chart.rows[1].value,1780);assert.equal(chart.rows[1].fraction,.712);
  assert.ok(Math.abs(chart.rows[2].value-1853.632)<1e-8);
  for(const row of chart.rows)assert.equal(row.fraction,row.value/2500);
});
test('unverified or invalid RMR is never plotted as zero or used to fabricate a result',()=>{
  for(const value of [null,NaN,Infinity,-1]){const r=report();r.rmr.value=value;const chart=metabolicComparisonChart(r);assert.equal(chart.rows[0].fraction,null);assert.equal(chart.rows[0].value,null);}
});
test('RER plot labels the individual value and preserves out-of-range results',()=>{
  const s=rerReference(.82);assert.ok(Math.abs(s.fraction-.4)<1e-12);assert.equal(s.label,'0.82');
  assert.equal(rerReference(.7).fraction,0);assert.ok(Math.abs(rerReference(1).fraction-1)<1e-12);
  for(const value of [.69,1.01]){assert.equal(rerReference(value).fraction,null);assert.equal(rerReference(value).label,value.toFixed(2));}
  assert.equal(rerReference(null).label,'Unavailable');
});
test('recording duration and selected-window duration are independently presented in minutes',()=>{
  assert.equal(minutesLabel(1800),'30 min');assert.equal(minutesLabel(300),'5 min');assert.equal(minutesLabel(600),'10 min');assert.equal(minutesLabel(900),'15 min');assert.equal(minutesLabel(66),'1.1 min');
  for(const value of [null,-1,Infinity,NaN])assert.equal(minutesLabel(value),'Unavailable');
});
test('PDF uses the same standalone official wordmark as the existing main website',()=>{
  assert.equal(reportLogoPath,'/elite-pocket-pt-hero-overlay-cropped.png');assert.ok(fs.existsSync(new URL('../public'+reportLogoPath,import.meta.url)));
  const page=fs.readFileSync(new URL('../src/app/page.tsx',import.meta.url),'utf8');assert.ok(page.includes(reportLogoPath));
});
test('showcase provenance points to the current final PDF and complete rendered pages',()=>{
  const manifest=JSON.parse(fs.readFileSync(new URL('../tests/fixtures/consultation-showcase/provenance.json',import.meta.url)));
  const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(new URL('../'+file,import.meta.url))).digest('hex');
  assert.equal(manifest.sourceSha256,hash(manifest.source));assert.deepEqual(manifest.pages.map(p=>p.page),[3,5,6]);
  for(const p of manifest.pages){assert.equal(p.sha256,hash(p.file));assert.equal(p.width,1440);assert.equal(p.height,2037);}
});
