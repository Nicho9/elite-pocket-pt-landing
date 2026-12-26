import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
function load(){
 const source=readFileSync(new URL('../../src/lib/marketing/navigation.ts',import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}},calls=[],stored=new Map(),window={location:{pathname:'/admin/marketing',search:'?unrelated=keep',hash:'#dashboard'},sessionStorage:{setItem:(k,v)=>stored.set(k,v)},dispatchEvent:()=>{},history:{}};
 for(const method of ['pushState','replaceState'])window.history[method]=(state,unused,url)=>{calls.push({method,state,url});window.location.search=new URL(url,'http://local').search;};
 window.sessionStorage.getItem=k=>stored.get(k)??null;
 const hooks={useEffect:run=>run(),useSyncExternalStore:(_,read)=>read(),useSearchParams:()=>new URLSearchParams(window.location.search)};
 vm.runInNewContext(code,{module:m,exports:m.exports,URLSearchParams,Event,window,require:name=>['react','next/navigation'].includes(name)?hooks:assert.fail(name)});
 return {...m.exports,window,calls,stored};
}
test('URL selections round-trip without touching unrelated parameters',()=>{
 const h=load(),selection={section:'social',socialTab:'content',socialAccount:'51fa7116-09d0-4ae5-a5d0-beb9a269a55d',socialPeriod:'custom',socialFrom:'2026-11-01',socialTo:'2026-12-12',socialSearch:'rowing & strength',socialSort:'oldest',socialFormat:'video',socialUndated:false,socialPage:2,socialPost:'51fa7116-09d0-4ae5-a5d0-beb9a269a55d'};
 const q=h.writeMarketingNavigation('unrelated=keep',selection);assert.deepEqual(JSON.parse(JSON.stringify(h.readMarketingNavigation(q))),selection);assert.equal(new URLSearchParams(q).get('unrelated'),'keep');
});
test('default Overview remains explicit rather than restoring a different saved section',()=>{
 const h=load(),q=h.writeMarketingNavigation('',{});assert.equal(q,'section=overview');assert.equal(h.readMarketingNavigation(q).section,'overview');
});
test('management Overview keeps saved social filters without restoring Social or adding a history entry',()=>{
 const h=load();
 h.stored.set('eppt.marketing.navigation.v1','section=social&socialTab=content&socialPeriod=90&socialSearch=running');
 h.window.location.search='?section=overview';
 h.useMarketingNavigation();
 assert.equal(h.window.location.search,'?section=overview&socialTab=content&socialPeriod=90&socialSearch=running');
 assert.deepEqual(h.calls.map(c=>c.method),['replaceState']);
 h.window.location.search='?section=social&socialPeriod=7';
 const {navigation}=h.useMarketingNavigation();
 assert.equal(navigation.section,'social');assert.equal(navigation.socialPeriod,'7');assert.equal(navigation.socialSearch,'');
 assert.equal(h.calls.length,1);
});
test('invalid dates, accounts, page numbers and enum values fail to safe UI defaults',()=>{
 const h=load(),s=h.readMarketingNavigation('section=invalid&socialTab=bad&socialPeriod=365&socialAccount=javascript:bad&socialFrom=2026-02-30&socialSort=bad&socialFormat=bad&socialPage=-1&socialPost=bad');
 assert.equal(s.section,'overview');assert.equal(s.socialTab,'overview');assert.equal(s.socialPeriod,'30');assert.equal(s.socialAccount,'');assert.equal(s.socialFrom,'');assert.equal(s.socialPage,1);assert.equal(s.socialPost,'');
});
test('section navigation preserves social account, period and content filters',()=>{
 const h=load(),q=h.writeMarketingNavigation('',{section:'social',socialTab:'content',socialSearch:'creatine',socialPeriod:'90'});
 const away=h.writeMarketingNavigation(q,{section:'newsletter'}),back=h.writeMarketingNavigation(away,{section:'social'});
 assert.equal(h.readMarketingNavigation(back).socialSearch,'creatine');assert.equal(h.readMarketingNavigation(back).socialPeriod,'90');assert.equal(h.readMarketingNavigation(back).socialTab,'content');
});
test('history uses push for selections, replace for a continuing search edit, no redundant entries',()=>{
 const h=load();h.updateMarketingNavigation({section:'social'});h.updateMarketingNavigation({socialSearch:'a'});h.updateMarketingNavigation({socialSearch:'ab'},true);h.updateMarketingNavigation({socialSearch:'ab'},true);
 assert.deepEqual(h.calls.map(x=>x.method),['pushState','pushState','replaceState']);assert(h.calls.every(x=>x.state===null&&x.url.endsWith('#dashboard')));
 const saved=h.stored.get('eppt.marketing.navigation.v1');assert.equal(new URLSearchParams(saved).has('unrelated'),false);assert.equal(h.readMarketingNavigation(saved).socialSearch,'ab');
});
test('blocked preference storage does not break URL navigation',()=>{
 const h=load();h.window.sessionStorage.setItem=()=>{throw Error('blocked');};assert.doesNotThrow(()=>h.updateMarketingNavigation({section:'social'}));assert.equal(h.calls.length,1);
});
test('Social opens the original posts and still supports direct account and content links',()=>{
 const h=load();
 assert.equal(h.readMarketingNavigation('section=social').socialTab,'posts');
 const legacy='section=social&socialAccount=51fa7116-09d0-4ae5-a5d0-beb9a269a55d';
 assert.equal(h.readMarketingNavigation(legacy).socialTab,'overview');
 assert.equal(h.readMarketingNavigation(h.writeMarketingNavigation(legacy,{socialTab:'posts'})).socialTab,'posts');
 for(const socialTab of ['overview','content','posts']){
  const socialPost='51fa7116-09d0-4ae5-a5d0-beb9a269a55d';
  const q=h.writeMarketingNavigation('section=social',{socialTab,socialPost});
  assert.equal(h.readMarketingNavigation(q).socialTab,socialTab);
  assert.equal(h.readMarketingNavigation(q).socialPost,socialPost);
 }
});
