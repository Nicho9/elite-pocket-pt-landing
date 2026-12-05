import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const adminId = "00000000-0000-4000-8000-000000000001";
const memberId = "00000000-0000-4000-8000-000000000002";
const clientId = "00000000-0000-4000-8000-000000000003";
function load(path, imports, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, { module, exports: module.exports, Request, Response, URL,
    require(name) { assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`); return imports[name]; },
    fetch() { assert.fail("Network forbidden in unit tests"); }, ...globals,
  }, { filename: path });
  return module.exports;
}

function fixture({ userId = adminId, role = true, invalid = false, allowlist = adminId, rpcError = false, databaseError = null } = {}) {
  const calls = [], clients = new Map(), users = new Map([
    [clientId, { user_id: clientId, full_name: "Avery Taylor", email: "avery@example.test" }],
    [memberId, { user_id: memberId, full_name: "Robin Member", email: "robin@example.test" }],
  ]);
  const db = {
    auth: { async getUser(token) { calls.push(["getUser", token]); return { data: { user: invalid ? null : { id: userId } }, error: invalid ? {} : null }; } },
    async rpc(name, args) {
      calls.push([name, args]);
      if (name === "is_admin") return { data: role, error: rpcError ? {} : null };
      if (databaseError) return { data: null, error: databaseError };
      if (name === "vip_coaching_list_clients_v1") return {
        data: [...clients.values()].filter((x) => !args.p_user_id || x.user_id === args.p_user_id).slice(args.p_offset, args.p_offset + args.p_limit), error: null,
      };
      assert.equal(name, "vip_coaching_search_users_v1");
      return { data: [...users.values()].filter((u) => `${u.full_name} ${u.email}`.toLowerCase().includes(args.p_query.toLowerCase()))
        .slice(args.p_offset, args.p_offset + args.p_limit).map((u) => ({ ...u, is_designated: clients.has(u.user_id) })), error: null };
    },
    from(table) {
      assert.equal(table, "vip_coaching_clients", "No account/programme/history writes are allowed");
      return {
        async upsert(row, options) {
          calls.push(["upsert", row, options]);
          assert.equal(options.ignoreDuplicates, true);
          if (databaseError) return { error: databaseError };
          if (!users.has(row.user_id)) return { error: { code: "23503" } };
          if (!clients.has(row.user_id)) clients.set(row.user_id, { ...users.get(row.user_id), designated_at: "2026-11-28T12:00:00Z" });
          return { error: null };
        },
        delete() { return { async eq(key, id) { assert.equal(key, "user_id"); calls.push(["delete", id]); if (!databaseError) clients.delete(id); return { error: databaseError }; } }; },
      };
    },
  };
  const { handleVipCoaching } = load("src/lib/vipCoaching/server.ts", {
    "server-only": {}, "@supabase/supabase-js": { createClient(url, key, options) {
      assert.equal(url, "https://fixture.invalid"); assert.equal(key, "fixture-service-key");
      assert.equal(options.auth.persistSession, false); return db;
    } },
  }, { process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY: "fixture-service-key", VIP_COACHING_ADMIN_IDS: allowlist } } });
  function request(action, { id, query = "", body, token = "verified-token", origin, contentType = "application/json" } = {}) {
    const method = action === "add" ? "POST" : action === "remove" ? "DELETE" : "GET";
    return handleVipCoaching(new Request(`https://portal.example.test/api/admin/vip-clients${query}`, {
      method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": contentType, ...(origin ? { origin } : {}) },
      ...(method === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body ?? { userId: clientId }) } : {}),
    }), action, id);
  }
  return { request, calls, clients, users };
}

for (const action of ["list", "search", "add", "get", "remove"]) {
  for (const [label, settings, status] of [
    ["expired token", { invalid: true }, 401],
    ["ordinary user", { userId: memberId, role: false }, 403],
    ["self-promoted but unallowlisted user", { userId: memberId, role: true }, 403],
    ["allowlisted non-admin", { role: false }, 403],
    ["missing configuration", { allowlist: "" }, 503],
    ["invalid configuration", { allowlist: "admin@example.test" }, 503],
    ["helper unavailable", { rpcError: true }, 503],
  ]) test(`${action}: reject ${label} before accessing client data`, async () => {
    const f = fixture(settings), result = await f.request(action, { id: clientId, query: "?q=Avery" });
    assert.equal(result.status, status);
    assert.ok(f.calls.every(([name]) => ["getUser", "is_admin"].includes(name)));
  });
  test(`${action}: reject missing credentials`, async () => {
    const f = fixture(); assert.equal((await f.request(action, { token: null })).status, 401); assert.equal(f.calls.length, 0);
  });
}

test("verified administrator searches, designates, selects and removes; duplicates are idempotent", async () => {
  const f = fixture();
  assert.equal((await (await f.request("list")).json()).items.length, 0);
  for (const q of ["aVeRy", "avery@example.test"]) {
    const result = await f.request("search", { query: `?q=${encodeURIComponent(q)}` });
    assert.equal(result.status, 200); assert.equal((await result.json()).items[0].user_id, clientId);
  }
  assert.equal((await f.request("get", { id: clientId })).status, 404);
  assert.equal((await f.request("add", { body: { userId: clientId, designated_by: memberId } })).status, 200);
  const before = JSON.stringify([...f.clients.values()]);
  assert.equal((await f.request("add")).status, 200); assert.equal(f.clients.size, 1);
  assert.equal(JSON.stringify([...f.clients.values()]), before);
  assert.equal(f.calls.find(([name]) => name === "upsert")[1].designated_by, adminId);
  assert.equal((await (await f.request("search", { query: "?q=Avery" })).json()).items[0].is_designated, true);
  const detail = await f.request("get", { id: clientId });
  assert.equal(detail.headers.get("cache-control"), "private, no-store");
  assert.equal((await detail.json()).client.email, "avery@example.test");
  assert.equal((await f.request("remove", { id: clientId })).status, 200);
  assert.equal((await f.request("remove", { id: clientId })).status, 200);
  assert.equal((await f.request("get", { id: clientId })).status, 404);
  assert.equal(f.users.size, 2); assert.equal(f.clients.size, 0);
});

test("validation, literal searches, pagination and safe database errors", async () => {
  const f = fixture();
  for (const query of ["?q=x", `?q=${"a".repeat(101)}`, "?q=Avery&page=-1", "?q=Avery&page=1.2"]) {
    assert.equal((await f.request("search", { query })).status, 400);
  }
  assert.equal((await (await f.request("search", { query: "?q=%25%25" })).json()).items.length, 0);
  for (const body of ["{broken", {}, { userId: "bad" }, null]) assert.equal((await f.request("add", { body: body === null ? "null" : body })).status, 400);
  assert.equal((await f.request("add", { body: "x".repeat(4097) })).status, 413);
  assert.equal((await f.request("add", { contentType: "text/plain" })).status, 415);
  assert.equal((await f.request("add", { origin: "https://elsewhere.example.test" })).status, 403);
  assert.equal((await f.request("remove", { id: clientId, origin: "https://elsewhere.example.test" })).status, 403);
  assert.equal((await f.request("get", { id: "bad" })).status, 400);
  assert.equal((await f.request("add", { body: { userId: adminId } })).status, 404);
  for (let i = 0; i < 22; i++) f.clients.set(`page-${i}`, { user_id: `page-${i}` });
  const first = await (await f.request("list")).json(), second = await (await f.request("list", { query: "?page=2" })).json();
  assert.equal(first.items.length, 20); assert.equal(first.hasMore, true); assert.equal(second.items.length, 2); assert.equal(second.hasMore, false);
  const broken = fixture({ databaseError: { code: "PGRST202", message: "secret internal diagnostic" } });
  const response = await broken.request("list"); assert.equal(response.status, 503); assert.doesNotMatch(await response.text(), /secret|PGRST202/);
});

test("route adapters await dynamic params and dispatch each HTTP method", async () => {
  const calls = [], imports = { "@/lib/vipCoaching/server": { handleVipCoaching(...args) { calls.push(args); return "ok"; } } };
  const collection = load("src/app/api/admin/vip-clients/route.ts", imports);
  const users = load("src/app/api/admin/vip-clients/users/route.ts", imports);
  const detail = load("src/app/api/admin/vip-clients/[userId]/route.ts", imports);
  collection.GET("request"); collection.POST("request"); users.GET("request");
  await detail.GET("request", { params: Promise.resolve({ userId: clientId }) });
  await detail.DELETE("request", { params: Promise.resolve({ userId: clientId }) });
  assert.deepEqual(calls.map((x) => x.slice(1)), [["list"], ["add"], ["search"], ["get", clientId], ["remove", clientId]]);
});
