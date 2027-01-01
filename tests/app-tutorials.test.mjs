import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = (file) => readFileSync(new URL("../src/app/how-to/" + file, import.meta.url), "utf8");
const page = source("page.tsx");
const section = source("TutorialSection.tsx");

test("every tutorial has steps and its own numbered recording, including both food videos", () => {
  const file = ts.createSourceFile("page.tsx", page, ts.ScriptTarget.Latest, true);
  const list = file.statements.flatMap(s => s.declarationList?.declarations ?? [])
    .find(d => d.name.getText() === "tutorials").initializer;
  const property = (row, name) => row.properties.find(p => p.name.getText() === name)?.initializer;
  assert.equal(list.elements.length, 14);
  list.elements.forEach((entry, i) => {
    const number = String(i + 1).padStart(2, "0");
    const clips = property(entry, "clips").elements;
    assert.ok(property(entry, "title").text);
    assert.equal(clips.length, i === 1 ? 2 : 1);
    clips.forEach((clip, j) => {
      const part = i === 1 ? "AB"[j] : "";
      assert.match(property(clip, "file").text, new RegExp("^" + number + part + "_[a-z-]+$"));
      assert.ok(property(clip, "steps").text);
      if (part) assert.ok(property(clip, "title").text.startsWith(part + ". "));
    });
  });
  assert.doesNotMatch(page + section, /coming soon/i);
});

test("closed tutorials defer media and players keep native controls and the source ratio", () => {
  assert.match(section, /opened && \(\s*<video/);
  assert.match(section, /controls\s+playsInline\s+preload="none"/);
  assert.match(section, /aria-label=\{label\}/);
  assert.match(section, /aria-describedby=\{description\}/);
  assert.match(section, /aspect-\[110\/239\]/);
  assert.match(section, /poster=\{url \+ ".jpg"\}/);
  assert.match(section, /src=\{url \+ ".mp4"\}/);
  assert.doesNotMatch(section, /autoPlay|nofullscreen|object-cover/i);
});
