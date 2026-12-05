import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const module = { exports: {} };
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/publicNavigation.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module, exports: module.exports });
const navigation = (...args) => JSON.parse(JSON.stringify(module.exports.publicNavigation(...args)));
const labels = ['How It Works', 'System', 'Pricing', 'VIP Webinars', 'Consultations', 'Newsletter', 'Login', 'Get Started'];
for (const home of [false, true]) test(`public navigation order and destinations (${home ? 'homepage' : 'other pages'})`, () => {
  const links = navigation(home);
  assert.deepEqual(links.map(link => link.label), labels);
  assert.deepEqual(links.map(link => link.href), [`${home ? '' : '/'}#how-it-works`, `${home ? '' : '/'}#integrated-system`, `${home ? '' : '/'}#pricing`, '/vip-webinars', '/consultations', '/newsletter', '/login', `${home ? '' : '/'}#get-started`]);
});
test('existing newsletter System destination is retained', () => {
  assert.equal(navigation(false, 'system')[1].href, '/#system');
});
test('every public navigation anchor exists on the homepage', () => {
  const home = readFileSync(new URL('../src/app/page.tsx', import.meta.url), 'utf8');
  for (const id of ['how-it-works', 'integrated-system', 'system', 'pricing', 'get-started']) {
    assert.ok(home.includes(`id="${id}"`), `Missing destination #${id}`);
  }
});
