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
const labels = ["Ways to Work With Us", "Webinars", "How It Works", "About Mike", "Login", "App Tutorials", "System", "Client Results", "Consultations", "Corporate Packages", "Newsletter", "Elite Band", "Support"];
for (const home of [false, true]) test("public navigation order and destinations (" + (home ? "homepage" : "other pages") + ")", () => {
  const links = navigation(home);
  const anchor = name => (home ? "" : "/") + "#" + name;
  assert.deepEqual(links.map(link => link.label), labels);
  assert.deepEqual(links.map(link => link.href), [anchor("pricing"), "/vip-webinars", anchor("how-it-works"), anchor("coach-mike"), "/login", "/how-to", anchor("integrated-system"), anchor("testimonials"), "/consultations", anchor("corporate"), "/newsletter", "/elite-band", "/support"]);
  assert.equal(new Set(links.map(link => link.key)).size, links.length);
});
test("existing newsletter System destination is retained", () => {
  assert.equal(navigation(false, "system").find(link => link.key === "system").href, "/#system");
});
test("every public navigation anchor exists on the homepage", () => {
  const home = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  for (const id of ["how-it-works", "integrated-system", "system", "pricing", "testimonials", "coach-mike", "corporate", "live-nutrition-score"]) {
    assert.ok(home.includes('id="' + id + '"'), "Missing destination #" + id);
  }
  assert.match(readFileSync(new URL("../src/app/_components/OfferComparison.tsx", import.meta.url), "utf8"), /"get-started"/);
});

test("homepage webinar links all lead to the shared library", () => {
  const home = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  const destinations = [...home.matchAll(/href="(\/vip-webinars[^"]*)"/g)].map(match => match[1]);
  assert.ok(destinations.length > 0);
  assert.ok(destinations.every(href => href === "/vip-webinars"));
  assert.doesNotMatch(home, /Free educational webinars|Free Webinars/);
});
