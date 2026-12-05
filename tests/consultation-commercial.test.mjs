import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {loadConsultation} from '../scripts/load-consultation-module.mjs';
const require=createRequire(import.meta.url);
const {newSyntheticAssessment}=loadConsultation('fixtures');
const {buildSyntheticReport}=loadConsultation('report');
const {renderResultsEmail}=loadConsultation('email');
const {consultationService}=loadConsultation('contracts');
function component(name,imports={}) {
  const module={exports:{}};
  const source=fs.readFileSync(new URL(`../src/app/consultations/_components/${name}.tsx`,import.meta.url),'utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{module,exports:module.exports,require(id){
    if(id==='react/jsx-runtime')return require(id);
    if(id.endsWith('.module.css'))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
    if(id==='next/link')return ({children,...props})=>React.createElement('a',props,children);
    if(id.includes('/lib/consultations/'))return loadConsultation(id.split('/').at(-1));
    if(Object.hasOwn(imports,id))return imports[id];
    throw new Error(`Unexpected component dependency ${id}`);
  }});return module.exports;
}
const Report=component('ReportView',{'./Fields':component('Fields')}).default;
const legacy=()=>({nutrition:{prescribedKcal:987654,protein:999,nutritionNotes:'LEGACY_NUTRITION_LEAK',trainingNotes:'LEGACY_TRAINING_LEAK'},advice:{nutrition:'LEGACY_NUTRITION_LEAK',training:'LEGACY_TRAINING_LEAK'},prescription:{value:{prescribed:987654,macroKcal:987654,proteinG:999}}});
test('commercial contract keeps assessment price, durations, channels and separate paid next step',()=>{
  assert.equal(consultationService.standardPriceFils,49900);assert.equal(consultationService.appointmentMinutes,40);assert.equal(consultationService.recordingMinutes,30);
  assert.equal(consultationService.deliverables.length,3);assert.match(consultationService.paidNextStep,/separate paid/);assert.match(consultationService.journey,/Assess → Understand → Take action with Elite Pocket PT/);
});
test('new consultation fixture contains interpretation but no prescription data',()=>{
  const a=newSyntheticAssessment();assert.ok(a.interpretation);assert.equal('nutrition' in a,false);assert.equal('prescription' in a,false);
});
test('report projection excludes legacy prescriptions and unknown interpretation fields without mutating raw inputs',()=>{
  const a=Object.assign(newSyntheticAssessment(),legacy());a.interpretation.trainingNotes='LEGACY_TRAINING_LEAK';
  const before=structuredClone(a);const r=buildSyntheticReport(a);
  assert.deepEqual(structuredClone(a),before);assert.doesNotMatch(JSON.stringify(r),/LEGACY_|987654|prescribedKcal|proteinG/);
  assert.equal('prescription' in r,false);assert.equal('advice' in r,false);assert.equal('nutrition' in r.versions,false);
  assert.equal(r.templateVersion,'consultation-assessment-only-v2');assert.equal(r.rmr.value,1800);assert.equal(r.skinfold.value.sumMm,100);assert.equal(r.comparisons.length,3);assert.equal(r.device.averageRespiratoryRate,13);
});
test('legacy draft without interpretation remains readable without inventing notes or importing prescriptions',()=>{
  const a=Object.assign(newSyntheticAssessment(),legacy());delete a.interpretation;
  const r=buildSyntheticReport(a);assert.ok(Object.values(r.interpretation).every(value=>value===''));assert.equal(r.rmr.value,1800);
});
test('client dashboard ignores legacy prescription payloads and retains scientific interpretation',()=>{
  const r=Object.assign(buildSyntheticReport(newSyntheticAssessment()),legacy());
  const html=renderToStaticMarkup(React.createElement(Report,{report:r}));
  assert.doesNotMatch(html,/LEGACY_|987654|Prescribed daily intake|Macronutrient energy|Training recommendations/);
  for(const text of ['Professional Interpretation','Metabolic Fuel Utilisation','Average respiratory rate','1,800','100.0','Take action with Elite Pocket PT','separate paid'])assert.ok(html.includes(text),text);
});
for(const sensitiveSummary of [false,true])test(`email never includes prescriptions (sensitive summary ${sensitiveSummary})`,()=>{
  const r=Object.assign(buildSyntheticReport(newSyntheticAssessment()),legacy());
  for(const marketing of [false,true]){
    const html=renderResultsEmail(r,{sensitiveSummary,marketing,encryptedAttachment:false});
    assert.doesNotMatch(html,/LEGACY_|987654|Coach-prescribed intake|Protein target|Training recommendations/);
    assert.equal(html.includes('Estimated body fat:'),sensitiveSummary);
    assert.equal(html.includes('Explore the app</a>'),marketing);
    if(marketing)assert.match(html,/separate paid app or VIP coaching services/);
  }
});
