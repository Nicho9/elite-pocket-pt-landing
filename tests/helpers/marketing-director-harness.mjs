import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import ts from "typescript";

const require = createRequire(import.meta.url);
const jsx = require("react/jsx-runtime");

// Exercise the real presentation and event handlers with isolated synthetic data.
// No credentials, production customers, database calls or browser sessions are used.
export function load(file, imports, fetch, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../../src/${file}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const loaded = { exports: {} };
  vm.runInNewContext(outputText, {
    module: loaded, exports: loaded.exports, AbortController, AbortSignal, URL, URLSearchParams, Request, Response, fetch, ...globals,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`);
      return imports[name];
    },
  });
  return loaded.exports;
}

export function driver(create) {
  const slots = [];
  let cursor = 0, effects = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const hooks = {
    ...React,
    useState(initial) {
      const i = cursor++;
      slots[i] ??= { value: typeof initial === "function" ? initial() : initial };
      return [slots[i].value, value => { slots[i].value = typeof value === "function" ? value(slots[i].value) : value; }];
    },
    useRef(initial) { const i = cursor++; slots[i] ??= { current: initial }; return slots[i]; },
    useCallback(callback, deps) {
      const i = cursor++;
      if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, value: callback };
      return slots[i].value;
    },
    useEffect(callback, deps) {
      const i = cursor++;
      if (!slots[i] || !same(slots[i].deps, deps)) {
        const previous = slots[i]; slots[i] = { deps };
        effects.push(() => { previous?.cleanup?.(); slots[i].cleanup = callback(); });
      }
    },
  };
  const component = create(hooks);
  return {
    render(props = {}) { cursor = 0; effects = []; const tree = component(props); effects.forEach(fn => fn()); return tree; },
    async settle() { await new Promise(setImmediate); },
  };
}
export function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(n => nodes(n, predicate));
  if (!React.isValidElement(tree) || tree.props.hidden) return [];
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props.children, predicate)];
}
export function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join(" ").replace(/\s+/g, " ");
  if (React.isValidElement(tree)) return tree.props.hidden ? "" : text(tree.props.children);
  return tree == null || typeof tree === "boolean" ? "" : String(tree);
}
export const button = (tree, label) => nodes(tree, n => n.type === "button" && text(n).trim() === label)[0];
export const token = async () => "synthetic-admin";
