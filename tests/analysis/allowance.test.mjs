import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { z } from "zod";

// Run the real server module with isolated settings and no provider clients.
const source = readFileSync(new URL("../../src/lib/analysis/analyze.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
function configured(cap, key = "fixture") {
  const exports = {};
  const env = { ANALYSIS48_AI_CAP: cap, OPENAI_API_KEY: key };
  const imports = { zod: { z }, "./diary": { meals: ["Breakfast"] } };
  Function("exports", "require", "process", outputText)(exports, id => imports[id] ?? {}, { env });
  return exports.aiCap();
}

test("an explicit campaign allowance reaches the RPC without a smaller internal ceiling", () => {
  for (const cap of [17, 10000, 10001, 170000, 2147483647]) {
    assert.equal(configured(String(cap)), cap);
  }
});

test("AI stays off without a key or a positive allowance in the RPC integer range", () => {
  assert.equal(configured("170000", ""), 0);
  for (const cap of [undefined, "", "0", "-1", "1.5", "invalid", "Infinity", "2147483648"]) {
    assert.equal(configured(cap), 0);
  }
});
