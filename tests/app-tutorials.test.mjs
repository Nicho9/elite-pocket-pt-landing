import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = (file) => readFileSync(new URL("../src/app/how-to/" + file, import.meta.url), "utf8");
const tutorials = JSON.parse(source("tutorials.json"));
const clips = tutorials.flatMap(tutorial => tutorial.clips);
const section = source("TutorialSection.tsx");

test("14 sections retain all 15 recordings and 73 instructions, including both food tutorials", () => {
  assert.equal(tutorials.length, 14);
  assert.deepEqual(clips.map(clip => clip.steps.length), [5, 8, 5, 5, 5, 5, 5, 5, 4, 4, 5, 4, 5, 4, 4]);
  tutorials.forEach(({ title, clips }, index) => {
    const number = String(index + 1).padStart(2, "0");
    assert.ok(title);
    assert.equal(clips.length, index === 1 ? 2 : 1);
    clips.forEach((clip, j) => {
      const part = index === 1 ? "AB"[j] : "";
      assert.match(clip.file, new RegExp("^" + number + part + "_[a-z-]+$"));
      assert.match(clip.duration, /^\d+:[0-5]\d$/);
      for (const key of ["category", "title", "intro", "benefit", "guide", "tip"]) {
        assert.ok(clip[key].trim(), clip.file + " " + key);
      }
      assert.ok(clip.steps.every(step => step.title.trim() && step.text.trim()));
    });
  });
  assert.doesNotMatch(JSON.stringify(tutorials) + section, /coming soon/i);
});

test("the Log Food menu follows the recording in order", () => {
  assert.deepEqual(clips[1].steps.map(step => step.title), [
    "Take Food Photo", "Tell Me Your Meal", "Log Previous Meal", "Log From Recipe",
    "Scan Packaging", "Search Food", "Manual Entry", "Log From Meal Plan",
  ]);
});

test("only the first panel loads a player initially and every guide works without JavaScript", () => {
  const code = ts.transpileModule(section, {
    fileName: "TutorialSection.tsx",
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const require = createRequire(import.meta.url);
  const exports = {};
  vm.runInNewContext(code, {
    exports, require: name => name.endsWith(".css") ? { default: {} } : require(name),
  });
  const html = tutorials.map((tutorial, index) => renderToStaticMarkup(createElement(exports.default, {
    tutorial, number: String(index + 1).padStart(2, "0"),
  }))).join("");
  assert.equal(html.match(/<details open/g)?.length, 1);
  assert.equal(html.match(/<video /g)?.length, 1);
  assert.equal(html.match(/<li>/g)?.length, 73);
  assert.equal(html.match(/Why it helps/g)?.length, 15);
  assert.equal(html.match(/Coach Mike’s tip/g)?.length, 15);
  for (const clip of clips) {
    assert.ok(html.includes("/" + clip.file + '.mp4" target="_blank" rel="noopener"'));
  }
  assert.match(html, /<video [^>]*controls=""[^>]*playsInline=""[^>]*preload="none"/i);
  assert.match(html, /poster="[^"]+\/01_getting-started.jpg"/);
  assert.match(html, /src="[^"]+\/01_getting-started.mp4"/);
  assert.match(html, /aria-label="Getting started with Elite Pocket PT"/);
  assert.match(html, /aria-describedby="intro-01"/);
  assert.match(source("Tutorials.module.css"), /aspect-ratio: 880 \/ 1912/);
  assert.doesNotMatch(section, /autoPlay|nofullscreen|object-cover/i);
});
