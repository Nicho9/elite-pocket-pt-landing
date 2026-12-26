import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const jsx = require("react/jsx-runtime");
const css = new Proxy({}, { get: (_, key) => String(key) });

// Run real source with explicit isolated dependencies. No environment files,
// Supabase connection, email, billing or network requests are permitted.
function load(path, imports = {}, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, {
    module, exports: module.exports, URL, AbortController, setTimeout, clearTimeout,
    setInterval, clearInterval, Response, Request,
    require(name) { assert.ok(Object.hasOwn(imports, name), `Unexpected dependency ${name}`); return imports[name]; },
    fetch() { assert.fail("Network is not allowed in these tests"); },
    ...globals,
  }, { filename: path });
  return module.exports;
}

function driver(create) {
  const slots = [];
  let cursor = 0;
  let effects = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((item, index) => Object.is(item, b[index]));
  const hooks = {
    ...React,
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: typeof initial === "function" ? initial() : initial };
      return [slots[index].value, (next) => { slots[index].value = typeof next === "function" ? next(slots[index].value) : next; }];
    },
    useEffect(callback, deps) {
      const index = cursor++;
      if (!slots[index] || !same(slots[index].deps, deps)) {
        const previous = slots[index]; slots[index] = { deps };
        effects.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); });
      }
    },
  };
  const component = create(hooks);
  return {
    render(props = {}) { cursor = 0; effects = []; const tree = component(props); effects.forEach((effect) => effect()); return tree; },
    async settle() { await new Promise(setImmediate); },
    unmount() { slots.forEach((slot) => slot.cleanup?.()); },
  };
}

function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, predicate));
  if (!React.isValidElement(tree)) return [];
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props.children, predicate)];
}
function Link({ href, children, prefetch: _prefetch, ...props }) { return React.createElement("a", { href, ...props }, children); }
function State({ error }) { return React.createElement("p", {}, error || "Checking access"); }
const navigation = load("src/lib/managementNavigation.ts");

for (const destination of [null, "", "/admin", "/admin/user/client-1", "/admin/newsletter/drafts/campaign-1", "/vip-webinars/lesson?mode=review#section-2"]) {
  test(`administrator always lands on the portal: ${destination}`, () => {
    const result = navigation.getPostLoginDestination("admin", destination);
    assert.equal(new URL(result, "https://example.test").pathname, "/admin/portal");
    assert.equal(new URL(result, "https://example.test").searchParams.get("continue"), destination || null);
  });
}
for (const destination of ["/account", "/vip-webinars/lesson?view=quiz#answer", "/admin"]) {
  test(`non-administrator retains original destination: ${destination}`, () => {
    assert.equal(navigation.getPostLoginDestination("member", destination), destination);
  });
}
for (const role of ["member", "vip", null, undefined]) {
  test(`non-administrator fallback remains account: ${role}`, () => {
    assert.equal(navigation.getPostLoginDestination(role, null), "/account");
    assert.equal(navigation.getPostLoginDestination(role, "https://outside.test"), "/account");
  });
}
for (const destination of [
  "https://outside.test", "//outside.test", "/\\outside.test", "/%5coutside.test", "/%2f%2foutside.test",
  "/%252f%252foutside.test", "javascript:alert(1)", "/\n/outside.test", "/%0d/outside.test", " /admin", "/admin ",
  "/api/newsletter/open/token.png", "/api/newsletter/click/token", "/safe/../api/admin/newsletter/queue",
  "/%61pi/admin/newsletter/queue", "/x/%2e%2e/api/tracking", "/login?redirect=/admin", "/reset-password",
  "/admin/portal", "/admin/portal/?continue=/admin", "/%256cogin", "/invalid%", "/" + "%25".repeat(3000),
]) {
  test(`unsafe or looping administrator continuation is rejected: ${destination.slice(0, 90)}`, () => {
    assert.equal(navigation.getAdminContinuation(destination), null);
    assert.equal(navigation.getPostLoginDestination("admin", destination), "/admin/portal");
  });
}
test("safe continuation preserves encoded queries and fragments without an automatic redirect", () => {
  assert.equal(navigation.getAdminContinuation("/admin?search=Mike%20Smith#users"), "/admin?search=Mike%20Smith#users");
  assert.equal(navigation.getAdminContinuation("/admin?next=https%3A%2F%2Fexample.test"), "/admin?next=https%3A%2F%2Fexample.test");
});

function authFixture({ role = "admin", session = true, sessionError = false, roleError = false, deferRole = false, expiresAt = Math.floor(Date.now()/1000) + 3600 } = {}) {
  const redirects = [], queries = [];
  let eventListener, resolveRole;
  const accessToken = "fixture-access-token";
  const roleResult = { data: role === null ? null : { role }, error: roleError ? new Error("role lookup failed") : null };
  const client = {
    auth: {
      async getSession() { return { data: { session: session ? { user: { id: "verified-user" }, access_token: accessToken, expires_at: expiresAt } : null }, error: sessionError ? new Error("session failed") : null }; },
      onAuthStateChange(callback) { eventListener = callback; return { data: { subscription: { unsubscribe() {} } } }; },
    },
    from(table) {
      queries.push([table]);
      const query = {
        select(value) { queries.at(-1).push(value); return query; },
        eq(key, value) { queries.at(-1).push(key, value); return query; },
        abortSignal() { return query; },
        single() { return deferRole ? new Promise((resolve) => { resolveRole = resolve; }) : Promise.resolve(roleResult); },
      };
      return query;
    },
  };
  const router = { replace: (href) => redirects.push(href) };
  let pathname = "/admin/portal";
  const d = driver((hooks) => load("src/app/admin/_components/useAdminAccess.ts", {
    react: hooks, "next/navigation": { usePathname: () => pathname, useRouter: () => router },
    "../../../lib/supabaseClient": { createBrowserSupabaseClient: () => client },
    "@supabase/supabase-js": { createClient(_url, _key, options) { assert.ok(options.accessToken); return client; } },
  }, { process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture" } } }).useAdminAccess);
  return { d, redirects, queries, client, setRole: role => { roleResult.data = {role}; }, setRoleError: error => { roleResult.error = error; }, setExpiry: value => { expiresAt = value; }, setDeferRole: value => { deferRole = value; }, setPath: (path) => { pathname = path; }, event: (...args) => eventListener(...args), resolveRole: () => resolveRole(roleResult) };
}
for (const [label, settings, expected, redirect] of [
  ["administrator", {}, "authorized", undefined],
  ["signed out", { session: false }, "redirecting", "/login"],
  ["member", { role: "member" }, "redirecting", "/account"],
  ["VIP membership is not administrator access", { role: "vip" }, "redirecting", "/account"],
  ["missing role", { role: null }, "redirecting", "/account"],
  ["session failure", { sessionError: true }, "error", undefined],
  ["role lookup failure", { roleError: true }, "error", undefined],
]) {
  test(`independent page access: ${label}`, async () => {
    const f = authFixture(settings);
    assert.equal(f.d.render().status, "checking");
    await f.d.settle();
    assert.equal(f.d.render().status, expected);
    assert.deepEqual(f.redirects, redirect ? [redirect] : []);
    assert.equal(f.d.render().client, expected === "authorized" ? f.client : null);
    assert.deepEqual(f.queries, settings.session === false || settings.sessionError ? [] : [["User", "role", "id", "verified-user"]]);
    f.d.unmount();
  });
}
test("sign-out invalidates an in-flight role lookup and never restores protected content", async () => {
  const f = authFixture({ deferRole: true }); f.d.render(); await f.d.settle();
  f.event("SIGNED_OUT", null); f.resolveRole(); await f.d.settle();
  assert.equal(f.d.render().status, "redirecting"); assert.equal(f.d.render().client, null);
  assert.deepEqual(f.redirects, ["/login"]); f.d.unmount();
});
test("navigation to another management route rechecks access before exposing content", async () => {
  const f = authFixture(); f.d.render(); await f.d.settle(); assert.equal(f.d.render().status, "authorized");
  f.setPath("/admin/newsletter"); assert.equal(f.d.render().status, "checking");
  await f.d.settle(); assert.equal(f.d.render().status, "authorized"); assert.equal(f.queries.length, 2); f.d.unmount();
});

test("actual login form uses portal routing only after successful password and role checks", async () => {
  for (const [role, failure, expected] of [["admin", null, "/admin/portal?continue=%2Fadmin%2Fnewsletter"], ["member", null, "/admin/newsletter"], ["admin", "password", null], ["admin", "role", null], ["admin", "session", null]]) {
    const pushed = [], calls = [], navigationKinds = [];
    const router = { push: (href) => { pushed.push(href); navigationKinds.push("router"); } };
    const client = {
      auth: { async signInWithPassword() { calls.push("password"); return { data: { session: failure === "session" ? null : { user: { id: "fixture-admin" } } }, error: failure === "password" ? new Error("Invalid credentials") : null }; } },
      from(table) { assert.equal(table, "User"); return { select(value) { assert.equal(value, "role"); return { eq(key, value) { assert.equal(key, "id"); assert.equal(value, "fixture-admin"); return { async single() { calls.push("role"); return { data: { role }, error: failure === "role" ? new Error("Role failed") : null }; } }; } }; } }; },
    };
    const d = driver((hooks) => load("src/app/login/LoginForm.tsx", {
      react: hooks, "react/jsx-runtime": jsx,
      "next/navigation": { useRouter: () => router, useSearchParams: () => new URLSearchParams("redirect=%2Fadmin%2Fnewsletter") },
      "../../lib/supabaseClient": { createBrowserSupabaseClient: () => client },
      "../../lib/managementNavigation": navigation,
    }, { window: { location: { assign: (href) => { pushed.push(href); navigationKinds.push("document"); } } } }).default);
    await nodes(d.render(), (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
    assert.deepEqual(pushed, expected ? [expected] : []);
    assert.deepEqual(navigationKinds, expected ? ["router"] : []);
    assert.deepEqual(calls, failure === "password" || failure === "session" ? ["password"] : ["password", "role"]);
  }
});

function portal(status = "authorized", continuation = "/admin/newsletter") {
  const Portal = load("src/app/admin/portal/PortalContent.tsx", {
    "react/jsx-runtime": jsx, "next/link": Link,
    "next/navigation": { useSearchParams: () => new URLSearchParams({ continue: continuation }) },
    "../../../lib/managementNavigation": navigation,
    "../_components/useAdminAccess": { useAdminAccess: () => ({ status, error: "", retry() {} }) },
    "../_components/ManagementIcon": () => null, "../_components/ManagementState": State,
    "../_components/Management.module.css": css,
  }).default;
  return Portal();
}
test("portal cards retain exact order and functioning destinations", () => {
  const cards = nodes(portal(), (node) => node.props["data-area"]);
  assert.deepEqual(cards.map((node) => node.props.href), ["/admin", "/admin/vip-clients/applications", "/admin/vip-clients", "/admin/newsletter", "/admin/webinars", "/admin/consultations", "/admin/marketing?section=overview"]);
  assert.deepEqual(cards.map((node) => nodes(node, (child) => child.type === "h2")[0].props.children), ["Admin", "VIP Applications", "VIP Clients", "Newsletter", "Webinars", "Consultations", "Marketing"]);
  const continueLink = nodes(portal(), (node) => node.props.children === "Continue to requested page")[0];
  assert.equal(continueLink.props.href, "/admin/newsletter"); assert.equal(continueLink.props.prefetch, false);
  assert.equal(nodes(portal("authorized", "//outside.test"), (node) => node.props.children === "Continue to requested page").length, 0);
});
test("portal never exposes management cards before access is verified", () => {
  for (const status of ["checking", "redirecting", "error"]) assert.equal(nodes(portal(status), (node) => node.props["data-area"]).length, 0);
});
test("management navigation matches nested routes without prefix collisions", () => {
  for (const [path, expected] of [["/admin", "admin"], ["/admin/user/id", "admin"], ["/admin/transformations", "admin"], ["/admin/vip-clients/applications", "vip-applications"], ["/admin/newsletter/drafts/id", "newsletter"], ["/admin/vip-clients", "vip"], ["/admin/webinars", "webinars"], ["/admin/portal", "portal"], ["/admin/newsletter-other", "admin"],
    ["/admin/marketing", "marketing"],
    ["/admin/marketing/campaigns", "marketing"],
    ["/admin/marketing-other", "admin"]]) assert.equal(navigation.activeManagementArea(path), expected);
});

function shellFixture({ failure = false, accessStatus = "authorized", consultationStatus = "authorized", path = "/admin/newsletter/drafts/id" } = {}) {
  const locations = [], calls = [], authorities = [];
  const client = { auth: { async signOut() { calls.push("signOut"); return { error: failure ? new Error("Offline") : null }; } } };
  const d = driver((hooks) => {
    const Shell = load("src/app/admin/_components/ManagementShell.tsx", {
    react: hooks, "react/jsx-runtime": jsx, "next/link": Link,
    "next/image": ({ src: _src, ...props }) => React.createElement("img", { ...props, alt: "" }),
    "../../icon.png": { src: "/icon.png" }, "next/navigation": { usePathname: () => path },
    "../../../lib/managementNavigation": navigation,
    "./useAdminAccess": { useAdminAccess: () => { authorities.push("shared"); return { status: accessStatus, client, error: "", retry() {} }; } },
    "../../consultations/_components/useConsultationAccess": { useConsultationAccess: (admin) => { assert.equal(admin, true); authorities.push("consultation"); return { status: consultationStatus, client, error: "", retry() {} }; } },
    "../../consultations/_components/ConsultationSignIn": () => React.createElement("p", {}, "Consultation account sign-in"),
    "@/lib/vipCoaching/access": { VipCoachingAccessProvider: ({children}) => children, useVipCoachingAccess: () => { authorities.push("vip"); return { status:accessStatus,client,error:"",retry(){} }; } },
    "./ManagementState": State, "./Management.module.css": css,
    }, { window: { location: { replace: (path) => locations.push(path) } } }).default;
    // Evaluate the selected authority component and shared visual frame with the
    // same isolated hook driver; preserve Link/Image elements for assertions.
    return (props) => {
      let tree = Shell(props);
      while (React.isValidElement(tree) && typeof tree.type === "function") tree = tree.type(tree.props);
      return tree;
    };
  });
  return { d, locations, calls, authorities };
}
test("shared navigation includes portal return, all areas and current nested section", () => {
  const f = shellFixture(), tree = f.d.render({ children: React.createElement("main", {}, "Existing page") });
  const nav = nodes(tree, (node) => node.type === "nav")[0];
  assert.deepEqual(nodes(nav, (node) => node.type === Link).map((node) => node.props.href), ["/admin/portal", "/admin", "/admin/vip-clients/applications", "/admin/vip-clients", "/admin/newsletter", "/admin/webinars", "/admin/consultations", "/admin/marketing?section=overview"]);
  assert.equal(nodes(nav, (node) => node.props["aria-current"] === "page")[0].props.href, "/admin/newsletter");
  assert.equal(nodes(tree, (node) => node.props.children === "Return to portal")[0].props.href, "/admin/portal");
});
test("shell hides children when signed out or access verification fails", () => {
  for (const accessStatus of ["checking", "redirecting", "error"]) {
    const f = shellFixture({ accessStatus });
    assert.doesNotMatch(renderToStaticMarkup(f.d.render({ children: "Protected client data" })), /Protected client data|Sign out/);
  }
});
test("successful sign-out calls Supabase then performs a full login navigation", async () => {
  const f = shellFixture(); await nodes(f.d.render(), (node) => node.type === "button")[0].props.onClick();
  assert.deepEqual(f.calls, ["signOut"]); assert.deepEqual(f.locations, ["/login"]);
});
test("failed sign-out reports an error, retains the page and permits retry", async () => {
  const f = shellFixture({ failure: true }); await nodes(f.d.render(), (node) => node.type === "button")[0].props.onClick();
  const tree = f.d.render(); assert.deepEqual(f.locations, []);
  assert.equal(nodes(tree, (node) => node.type === "button")[0].props.disabled, false);
  assert.match(renderToStaticMarkup(tree), /Couldn’t sign out/);
});
test("consultation routes use independently provisioned authority without shared app role lookup", () => {
  for (const path of ["/admin/consultations", "/admin/consultations/assessments/synthetic-id"]) {
    const f = shellFixture({ path, accessStatus: "error" });
    assert.match(renderToStaticMarkup(f.d.render({ children: "Consultation workspace" })), /Consultation workspace/);
    assert.deepEqual(f.authorities, ["consultation"]);
  }
});
test("shared app administrator authority cannot grant consultation access", () => {
  for (const consultationStatus of ["signed-out", "checking", "error"]) {
    const f = shellFixture({ path: "/admin/consultations", consultationStatus });
    assert.doesNotMatch(renderToStaticMarkup(f.d.render({ children: "Protected assessment" })), /Protected assessment|Sign out/);
    assert.deepEqual(f.authorities, ["consultation"]);
  }
});
test("consultation sign-out returns to its own sign-in and route prefixes cannot switch authority", async () => {
  const consultation = shellFixture({ path: "/admin/consultations/assessments/synthetic-id" });
  await nodes(consultation.d.render(), (node) => node.type === "button")[0].props.onClick();
  assert.deepEqual(consultation.locations, ["/admin/consultations"]);
  const shared = shellFixture({ path: "/admin/consultations-other" });
  await nodes(shared.d.render(), (node) => node.type === "button")[0].props.onClick();
  assert.deepEqual(shared.authorities, ["shared"]);
  assert.deepEqual(shared.locations, ["/login"]);
});

const data = load("src/lib/managementData.ts");
function readClient(pages, fail = false) {
  const calls = [];
  return {
    calls,
    from(source) {
      const call = { source }; calls.push(call);
      const query = {
        select(columns) { call.columns = columns; return query; },
        eq(column, value) { call.filter = [column, value]; return query; },
        order(column, options) { call.order = [column, options.ascending]; return query; },
        range(from, to) { call.range = [from, to]; return query; },
        abortSignal(signal) { call.signal = signal; return Promise.resolve({ data: pages[calls.length - 1] || [], error: fail ? new Error("Denied") : null }); },
      };
      return query;
    },
  };
}
test("webinar catalogue loads every page without silently truncating records", async () => {
  const rows = Array.from({ length: 500 }, (_, index) => ({ id: String(index), title: `Webinar ${index}`, is_published: true }));
  const client = readClient([rows, [{ id: "last", title: "Last webinar", is_published: true }]]);
  const result = await data.loadManagementWebinars(client, new AbortController().signal);
  assert.equal(result.length, 501);
  assert.deepEqual(client.calls.map((call) => call.range), [[0, 499], [500, 999]]);
  for (const call of client.calls) { assert.equal(call.source, "vip_webinars"); assert.deepEqual(call.filter, ["is_published", true]); assert.deepEqual(call.order, ["id", true]); }
});
test("webinar overview reads only published catalogue entries without child-table or write calls", async () => {
  const client = readClient([[{ id: "webinar", is_published: true }]]);
  await data.loadManagementWebinars(client, new AbortController().signal);
  assert.equal(client.calls.length, 1); assert.equal(client.calls[0].source, "vip_webinars");
  assert.deepEqual(client.calls[0].filter, ["is_published", true]);
});
test("read failures surface as errors and aborted reads cannot query", async () => {
  await assert.rejects(data.loadManagementWebinars(readClient([], true), new AbortController().signal), /could not be loaded/);
  const controller = new AbortController(); controller.abort(); const client = readClient([]);
  await assert.rejects(data.loadManagementWebinars(client, controller.signal)); assert.equal(client.calls.length, 0);
});

test("personal coaching mounts its server-backed directory only after administrator authorization", async () => {
  const client = { from() { assert.fail("The page must not infer personal coaching from profiles or subscriptions"); } };
  const Directory = () => null;
  const d = driver((hooks) => load("src/app/admin/vip-clients/page.tsx", {
    react: hooks, "react/jsx-runtime": jsx,
    "@/lib/vipCoaching/access": { useVipCoachingAccess: () => ({ status: "authorized", client, actorId: "fixture-admin" }) },
    "../_components/ManagementState": State, "../_components/ManagementIcon": () => null, "../_components/Management.module.css": css,
    "./VipClientDirectory": Directory,
  }).default);
  const tree = d.render(); await d.settle();
  assert.equal(tree.type, Directory);
  assert.equal(tree.props.client, client);
  d.unmount();
});

test("the VIP portal card describes coaching independently of subscription access", () => {
  const area = navigation.managementAreas.find((area) => area.id === "vip");
  assert.match(area.description, /Personal coaching/);
  assert.doesNotMatch(area.description, /subscription|entitlement/i);
});

for (const kind of ["vip-clients", "webinars"]) {
  test(`${kind} page independently blocks data loading before administrator authorization`, async () => {
    for (const status of ["checking", "redirecting", "error"]) {
      let reads = 0;
      const d = driver((hooks) => load(`src/app/admin/${kind}/page.tsx`, {
        react: hooks, "react/jsx-runtime": jsx, "next/link": Link,
        "../../../lib/managementData": { ...data, loadManagementWebinars() { reads++; } },
        "../../../lib/webinarDraftStore": { listDrafts() { assert.fail("No drafts before authorization"); } },
        "./_components/WebinarEditor.module.css": css,
        "./VipClientDirectory": () => { reads++; return null; },
        "@/lib/vipCoaching/access": { useVipCoachingAccess: () => ({ status, client: null, error: "", retry() {} }) },
        "../_components/useAdminAccess": { useAdminAccess: () => ({ status, client: { from() { reads++; } }, error: "", retry() {} }) },
        "../_components/ManagementState": State, "../_components/ManagementIcon": () => null, "../_components/Management.module.css": css,
      }).default);
      const tree = d.render(); await d.settle(); assert.equal(reads, 0);
      assert.equal(nodes(tree, (node) => node.type === "main" || node.type === "button").length, 0);
      d.unmount();
    }
  });
}

test("existing server administrator helper independently rejects missing, expired and non-admin tokens", async () => {
  for (const [token, role, invalid, expected] of [[null, "admin", false, 401], ["expired", "admin", true, 401], ["member", "member", false, 403], ["admin", "admin", false, 200]]) {
    const calls = [];
    const responses = load("src/app/api/admin/newsletter/responses.ts");
    const helper = load("src/app/api/admin/newsletter/auth.ts", {
      "./responses": responses,
      "@supabase/supabase-js": { createClient(_url, _key, options) {
        return {
          auth: { async getUser(value) { calls.push(["getUser", value]); return { data: { user: invalid ? null : { id: "verified-user", email: "admin@example.test" } }, error: invalid ? new Error("Expired") : null }; } },
          from(table) { assert.equal(table, "User"); assert.equal(options.global.headers.Authorization, `Bearer ${token}`); return { select(value) { assert.equal(value, "role"); return { eq(key, id) { assert.equal(key, "id"); assert.equal(id, "verified-user"); return { async maybeSingle() { calls.push(["role"]); return { data: { role }, error: null }; } }; } }; } }; },
        };
      } },
    }, { process: { env: { SB_URL: "https://fixture.invalid", SB_ANON_KEY: "fixture-anon", SB_SERVICE_ROLE_KEY: "fixture-service" } }, console: { error() {} } });
    const result = await helper.requireNewsletterAdmin(new Request("https://fixture.invalid/api/admin/newsletter/summary", { headers: token ? { authorization: `Bearer ${token}` } : {} }), { routeName: "isolated-test" });
    assert.equal(result.error?.status || 200, expected);
    if (expected !== 200) assert.equal(result.serviceRoleKey, undefined);
    assert.deepEqual(calls, !token ? [] : invalid ? [["getUser", token]] : [["getUser", token], ["role"]]);
  }
});


test("newsletter same-session sign-in and refresh preserve authorization while independently rechecking role", async () => {
  const f=authFixture(),options={preserveNewsletterEditor:true};f.d.render(options);await f.d.settle();assert.equal(f.d.render(options).status,"authorized");
  for(const event of ["SIGNED_IN","TOKEN_REFRESHED"]){
    f.event(event,{user:{id:"verified-user"}});assert.equal(f.d.render(options).status,"authorized");
    await new Promise(r=>setTimeout(r,10));await f.d.settle();assert.equal(f.d.render(options).status,"authorized");
  }
  assert.equal(f.queries.length,3);f.d.unmount();
});
test("newsletter transient role lookup failure retains an unexpired editor; confirmed revocation removes access",async()=>{
  const f=authFixture(),options={preserveNewsletterEditor:true};f.d.render(options);await f.d.settle();f.setRoleError(new Error("Offline"));f.event("SIGNED_IN",{user:{id:"verified-user"}});
  await new Promise(r=>setTimeout(r,10));assert.equal(f.d.render(options).status,"authorized");
  f.setRoleError(null);f.setRole("member");f.event("TOKEN_REFRESHED",{user:{id:"verified-user"}});await new Promise(r=>setTimeout(r,10));assert.equal(f.d.render(options).status,"redirecting");assert.ok(f.redirects.includes("/account"));f.d.unmount();
});
test("newsletter sign-out, changed identity and genuine expiry cannot retain the authorized editor",async()=>{
  for(const loss of ["signout","identity","expiry"]){
    const f=authFixture(),options={preserveNewsletterEditor:true};f.d.render(options);await f.d.settle();
    if(loss==="signout")f.event("SIGNED_OUT",null);
    if(loss==="identity")f.event("SIGNED_IN",{user:{id:"another-admin"}});
    if(loss==="expiry"){f.setExpiry(Math.floor(Date.now()/1000)-1);f.event("SIGNED_IN",{user:{id:"verified-user"}});await new Promise(r=>setTimeout(r,10));}
    assert.notEqual(f.d.render(options).status,"authorized");f.d.unmount();
  }
});
test("sign-out wins against a delayed background newsletter role response",async()=>{
  const f=authFixture(),options={preserveNewsletterEditor:true};f.d.render(options);await f.d.settle();f.setDeferRole(true);f.event("SIGNED_IN",{user:{id:"verified-user"}});await new Promise(r=>setTimeout(r,10));
  assert.equal(f.d.render(options).status,"authorized");f.event("SIGNED_OUT",null);f.resolveRole();await f.d.settle();assert.equal(f.d.render(options).status,"redirecting");f.d.unmount();
});

test("late INITIAL_SESSION does not invalidate successful access or start redundant checks",async()=>{
 const f=authFixture();f.d.render();await f.d.settle();assert.equal(f.d.render().status,"authorized");
 f.event("INITIAL_SESSION",{user:{id:"verified-user"},access_token:"fixture-access-token",expires_at:Math.floor(Date.now()/1000)+3600});
 await f.d.settle();assert.equal(f.d.render().status,"authorized");assert.equal(f.queries.length,1);f.d.unmount();
});
