import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../../src/lib/analysis/live.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
});
class Socket extends EventEmitter {
  static OPEN = 1;
  sent = [];
  readyState = 1;
  send(payload) { this.sent.push(JSON.parse(payload)); }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3;
      this.emit("close");
    }
  }
  message(data) { this.emit("message", Buffer.from(JSON.stringify(data)), false); }
}
async function start({ cap = 17, denied = false, scope = "scope" } = {}) {
  const calls = [], client = new Socket(), exports = {};
  const connections = [];
  class Provider extends Socket {
    constructor(url) {
      super();
      assert.equal(url, "wss://api.openai.com/v1/realtime?intent=transcription");
      connections.push(this);
    }
  }
  const imports = {
    ws: Provider, "./analyze": { aiCap: () => cap },
    "./server": { rpc: async (...args) => {
      calls.push(args);
      if (denied) throw Error("limit");
      return { remaining: 15 };
    } },
  };
  Function("exports", "require", "process", outputText)(exports, name => imports[name] ?? {}, { env: {} });
  exports.relay(client, "diary", "scope");
  client.emit("message", Buffer.from(scope), false);
  await new Promise(resolve => setImmediate(resolve));
  const [provider] = connections;
  if (provider) {
    provider.emit("open");
    const session = provider.sent[0].session;
    assert.equal(session.audio.input.transcription.model, "gpt-live-transcribe");
    assert.equal(session.audio.input.turn_detection, null);
    provider.message({ type: "session.updated", session });
    assert.deepEqual(client.sent, [{ remaining: 15 }, { ready: true }]);
  }
  return { calls, client, provider, audio: () => client.emit("message", Buffer.alloc(2400, 1), true) };
}

test("scope, disabled campaign and exhausted quota stop before opening any provider session", async () => {
  for (const options of [{ scope: "mismatch" }, { cap: 0 }, { denied: true }]) {
    const { calls, client, provider } = await start(options);
    assert.equal(calls.length, options.denied ? 1 : 0);
    assert.equal(client.readyState, 3);
    assert.equal(provider, undefined);
  }
});
test("one reservation and one turn, live deltas replaced by authoritative final", async () => {
  const { client, provider, calls, audio } = await start();
  const item = { item_id: "test", type: "conversation.item.input_audio_transcription.delta" };
  audio();
  provider.message({ ...item, delta: "two" });
  assert.equal(client.sent.at(-1).partial, "two");
  audio();
  provider.message({ ...item, delta: " egg" });
  assert.equal(client.sent.at(-1).partial, "two egg");
  client.emit("message", Buffer.from("stop"), false);
  assert.deepEqual(provider.sent.map(x => x.type), ["session.update", "input_audio_buffer.append",
    "input_audio_buffer.append", "input_audio_buffer.commit"]);
  provider.message({ ...item, type: "conversation.item.input_audio_transcription.completed", transcript: "Two eggs." });
  assert.deepEqual(client.sent.at(-1), { final: "Two eggs." });
  assert.equal(client.readyState, 3);
  assert.deepEqual(calls, [["ai", {id: "diary", cap: 17}]]);
});
test("60-second server limit, invalid frame rejection and disconnect close the upstream", async () => {
  const { client, provider, audio } = await start();
  for (let i = 0; i < 1200; i++) audio();
  assert.equal(client.readyState, 1);
  audio();
  assert.equal(provider.sent.length, 1201);
  assert.equal(provider.readyState, 3);
  for (const kind of ["abort", "wrong-size", "bad-command", "service-error"]) {
    const s = await start();
    if (kind === "abort") s.client.close();
    if (kind === "wrong-size") s.client.emit("message", Buffer.alloc(2401), true);
    if (kind === "bad-command") s.client.message({ type: "session.update" });
    if (kind === "service-error") s.provider.message({ type: "error" });
    assert.equal(s.provider.readyState, 3);
    assert.equal(s.client.readyState, 3);
  }
});
