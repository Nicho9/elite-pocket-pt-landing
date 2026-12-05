import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
function load(path, imports = {}, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL("../" + path, import.meta.url), "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  vm.runInNewContext(outputText, { module, exports: module.exports, Request, Response, URL, AbortController, AbortSignal, TextDecoder, structuredClone, crypto, setTimeout, clearTimeout, require: name => { assert.ok(name in imports, name); return imports[name]; }, ...globals }, { filename: path });
  return module.exports;
}
const typed = load("src/lib/vipCoaching/typedPrescriptions.ts");
const training = load("src/lib/vipCoaching/training.ts", { "./typedPrescriptions": typed });
const manual = load("src/lib/vipCoaching/manualPrescriptions.ts", { "./training": training, "./typedPrescriptions": typed });
const schema = load("src/lib/vipCoaching/programmingSchema.ts");
const model = load("src/lib/vipCoaching/programming.ts", { "./training": training, "./manualPrescriptions": manual, "./typedPrescriptions": typed, "./programmingSchema": schema });
const admin = "00000000-0000-4000-8000-000000000001", client = "00000000-0000-4000-8000-000000000003";
const squat = { id: "00000000-0000-4000-8000-000000000004", name: "Barbell Back Squat", display_name: null, load_prescription_type: "barbell_load", bilateral_unilateral: "bilateral", instructions: "Keep stable", video_url: null, thumbnail_url: null, exercise_family: "squat", movement_pattern: "squat" };
const rower = { ...squat, id: "00000000-0000-4000-8000-000000000005", name: "Row Ergometer", load_prescription_type: "distance" };
const plank = { ...squat, id: "00000000-0000-4000-8000-000000000006", name: "Plank", load_prescription_type: "time" };
const instruction = "Barbell Back Squat 4 sets of 6 reps, RPE 8, rest 120 seconds, 80 kg total. Row Ergometer 200 m for 5 intervals, 60 seconds work, 30 seconds rest, target RPE 7. Keep all other exercises.";
const field = (key, value, source = "instruction", evidence = instruction) => ({ key, value, source, evidence });
const change = (overrides = {}) => ({ action: "add", kind: "exercise", row_ref: null, exercise_name: squat.name, block_order: null, exercise_order: null, block_type: "strength", block_name: "Strength", name: null, format: null, fields: [field("sets", 4), field("reps", 6), field("rpe", 8), field("rest_seconds", 120), field("load", "80 kg total")], movements: null, ...overrides });
const plan = (changes = [change()], extra = {}) => ({ summary: "Add the prescribed squat", session_name: null, unsupported: [], changes, ...extra });
const preview = p => ({ plan: p, matches: model.exerciseNames(p).map(name => model.matchExercise(name, [squat, rower, plank])) });
function doc() {
  const d = training.newDocument(); d.profile.total_weeks = 2; d.profile.days_per_week = 1; d.enrollment.training_days = ["mon"];
  d.exercises = [training.exerciseRow(squat, 1, 1, 1, "strength", "Lower", 1), training.exerciseRow(squat, 2, 1, 1, "strength", "Lower", 1)];
  return d;
}
function draft(document = doc()) { return { ...training.emptyDraft(), document, snapshot: { ...structuredClone(document), version: "a".repeat(32), locked: [], editable: true, draft_editable: true, publishing_protocol: 3, manual: true, reason: null } }; }
const build = (p, d = doc()) => model.buildProgrammingPreview(d, 1, 1, preview(p), instruction);

test("valid interpretation preserves exact prescriptions and leaves other weeks untouched", () => {
  const d = doc(), original = JSON.stringify(d), out = build(plan(), d);
  assert.equal(out.errors.length, 0); assert.equal(out.missing.length, 0); assert.equal(out.defaults.length, 0);
  const added = out.document.exercises.at(-1); assert.equal(added.exercise_id, squat.id);
  assert.equal(added.prescription_json.sets, 4); assert.equal(added.prescription_json.reps, 6); assert.equal(added.prescription_json.load, "80 kg total");
  assert.equal(JSON.stringify(out.document.exercises[1]), JSON.stringify(d.exercises[1])); assert.equal(JSON.stringify(d), original);
});
test("new empty session uses real catalogue identities and no inherited helper defaults", () => {
  const d = doc(); d.exercises = d.exercises.filter(r => r.week_number === 2);
  const out = build(plan([change({ fields: [] })]), d), rx = out.document.exercises.at(-1).prescription_json;
  assert.equal(Object.keys(rx).length, 0); assert.equal(out.missing.length, 4); assert.equal(out.errors.length, 0);
});
test("both initial programme types supported and specialised types rejected", () => {
  for (const kind of ["strength_conditioning", "bodybuilding"]) { const d = draft(); d.document.profile.program_type = kind; assert.equal(model.assistantAvailability(d), null); }
  for (const kind of ["functional_longevity", "fat_loss"]) { const d = draft(); d.document.profile.program_type = kind; assert.match(model.assistantAvailability(d), /only/); assert.throws(() => build(plan(), d.document), /Specialised/); }
});
test("matching is exact only when unique; partial names and duplicates need resolution", () => {
  assert.equal(model.matchExercise("barbell_back_squat", [squat]).selectedId, squat.id);
  assert.equal(model.matchExercise("squat", [squat]).selectedId, null);
  const duplicate = { ...squat, id: rower.id }; assert.equal(model.matchExercise(squat.name, [squat, duplicate]).status, "ambiguous");
  assert.equal(model.matchExercise("invented movement", [squat]).status, "unmatched");
  const alias = { ...squat, display_name: "Back squat" }; assert.equal(model.matchExercise("BACK SQUAT", [alias]).selectedId, squat.id);
});
test("unresolved and fabricated selected UUIDs cannot be applied", () => {
  const d = draft(), base = model.previewBase(d, client), p = preview(plan()); p.matches[0].selectedId = crypto.randomUUID();
  assert.throws(() => model.applyProgrammingPreview(d, client, base, p, instruction, true, true), /Resolve/);
  assert.throws(() => schema.parseProgrammingPlan(plan([change({ exercise_id: crypto.randomUUID() })])), /invalid/);
});
test("missing values and proposed defaults require separate explicit approvals", () => {
  const d = draft(), base = model.previewBase(d, client), p = preview(plan([change({ fields: [field("sets", 3, "default", "")] })]));
  assert.throws(() => model.applyProgrammingPreview(d, client, base, p, instruction, false, true), /defaults/);
  assert.throws(() => model.applyProgrammingPreview(d, client, base, p, instruction, true, false), /missing/);
  const next = model.applyProgrammingPreview(d, client, base, p, instruction, true, true);
  assert.equal(next.document.exercises.at(-1).prescription_json.reps, undefined); assert.equal(next.savedRevision, d.savedRevision);
});
test("unsubstantiated values are surfaced even if AI labels them as prescribed", () => {
  const out = build(plan([change({ fields: [field("sets", 4, "instruction", "not in the instructions")] })])); assert.equal(out.defaults.length, 1);
});
test("existing session edits patch one field and retain other contracts, rows and ranges", () => {
  const d = doc(); d.exercises[0].prescription_json = { sets: 3, reps_range: [8, 12], rpe: 7, rest_seconds: 90, load: "per hand", future: { contract: true } };
  const out = build(plan([change({ action: "update", row_ref: "r0", exercise_name: null, block_name: null, block_type: null, fields: [field("sets", 4)] })]), d);
  assert.match(out.errors.join(), /current mobile publishing contract/); assert.equal(out.document.exercises[0].id, d.exercises[0].id);
  assert.equal(JSON.stringify(out.document.exercises[0].prescription_json), JSON.stringify({ ...d.exercises[0].prescription_json, sets: 4 }));
  assert.equal(JSON.stringify(out.document.exercises[1]), JSON.stringify(d.exercises[1]));
});
test("repetition ranges survive and replacing ranges removes the fixed quantity", () => {
  const out = build(plan([change({ fields: [field("reps_range", [6, 8])] })])); assert.deepEqual([...out.document.exercises.at(-1).prescription_json.reps_range], [6, 8]);
  assert.equal(out.document.exercises.at(-1).prescription_json.reps, undefined);
  assert.match(out.errors.join(), /no midpoint/);
});
for (const key of ["sets_range", "reps_range", "rpe_range", "rest_seconds_range", "duration_seconds_range", "distance_meters_range"]) test(`${key} stays reviewable but cannot silently change through the mobile resolver`, () => {
  const exercise = key === "duration_seconds_range" ? plank : key === "distance_meters_range" ? rower : squat;
  const p = preview(plan([change({ exercise_name: exercise.name, fields: [field(key, [6, 8])] })]));
  const d = draft(), original = JSON.stringify(d);
  const out = model.buildProgrammingPreview(d.document, 1, 1, p, instruction);
  assert.deepEqual([...out.document.exercises.at(-1).prescription_json[key]], [6, 8]);
  assert.throws(() => model.applyProgrammingPreview(d, client, model.previewBase(d, client), p, instruction, true, true), /current mobile publishing contract/);
  assert.equal(JSON.stringify(d), original);
});
test("time and distance contracts retain the prescribed quantity and reject generic reps", () => {
  for (const [exercise, key, value] of [[plank, "duration_seconds", 45], [rower, "distance_meters", 500]]) {
    const out = build(plan([change({ exercise_name: exercise.name, fields: [field("sets", 3), field(key, value), field("rpe", 7), field("rest_seconds", 60)] })]));
    assert.equal(out.errors.length, 0); assert.equal(out.document.exercises.at(-1).prescription_json[key], value); assert.equal(out.document.exercises.at(-1).prescription_json.reps, undefined);
    assert.match(build(plan([change({ exercise_name: exercise.name })])).errors.join(), /incompatible/);
  }
});
test("edits cannot leave conflicting higher-priority mobile logging aliases or assessed loads", () => {
  for (const [exercise, key, alias, previous, value] of [[squat, "rpe", "target_rpe", 7, 8], [plank, "duration_seconds", "seconds", 30, 45], [rower, "distance_meters", "distance", 200, 500], [squat, "load", "suggested_load_value", "60 kg", "80 kg total"]]) {
    const d = doc(); d.exercises[0] = training.exerciseRow(exercise, 1, 1, 1, "strength", "Lower", 1); d.exercises[0].prescription_json[alias] = previous;
    const state = draft(d), p = preview(plan([change({ action: "update", row_ref: "r0", exercise_name: null, fields: [field(key, value)] })]));
    assert.throws(() => model.applyProgrammingPreview(state, client, model.previewBase(state, client), p, instruction, true, true), /would override/);
    assert.equal(d.exercises[0].prescription_json[alias], previous);
  }
});
test("unsupported RPE precision cannot be silently rounded by the retained resolver", () => {
  const d = draft(), p = preview(plan([change({ fields: [field("rpe", 7.25)] })]));
  assert.throws(() => model.applyProgrammingPreview(d, client, model.previewBase(d, client), p, instruction, true, true), /rounds RPE/);
  assert.equal(build(plan([change({ fields: [field("rpe", 7.5)] })])).errors.length, 0);
});
test("identity changes, conflicting row edits and other-session references are rejected", () => {
  assert.match(build(plan([change({ action: "update", row_ref: "r0", exercise_name: rower.name })])).errors.join(), /Replace/);
  const update = change({ action: "update", row_ref: "r0", exercise_name: null }); assert.match(build(plan([update, update])).errors.join(), /conflicting/);
  assert.match(build(plan([change({ action: "remove", row_ref: "r99" })])).errors.join(), /unknown/);
});
test("explicit removal preserves unaffected sessions and never removes the last exercise silently", () => {
  const d = doc(); d.exercises.push(training.exerciseRow(plank, 1, 1, 2, "core", "Lower", 1));
  const out = build(plan([change({ action: "remove", row_ref: "r0", fields: [] })]), d);
  assert.equal(out.errors.length, 0); assert.equal(out.document.exercises.length, 2); assert.equal(out.document.exercises[0].week_number, 2);
  assert.match(build(plan([change({ action: "remove", row_ref: "r0", fields: [] })])).errors.join(), /at least one/);
});
const conditioning = () => change({ kind: "conditioning", exercise_name: null, block_type: null, block_name: "Intervals", name: "Row intervals", format: "intervals", fields: [field("rounds", 5), field("work_seconds", 60), field("rest_seconds", 30), field("target_rpe", 7), field("_vip_coach_instructions", "Five intervals; row 200 m, recover 30 seconds after each effort. Keep pacing even.")], movements: [{ exercise_name: rower.name, target: "200 m", calories: null }] });
test("conditioning preserves intervals, recovery, movement order, instructions and actual exercise IDs", () => {
  const out = build(plan([conditioning()])); assert.equal(out.errors.length, 0); assert.equal(out.missing.length, 0);
  const row = out.document.conditioning[0], rx = row.prescription_json;
  assert.equal(row.format_type, "intervals"); assert.equal(rx.structure.rounds, 5); assert.equal(rx.work_seconds, 60); assert.equal(rx.rest_seconds, 30);
  assert.equal(rx.structure.movements[0].exercise_id, rower.id); assert.equal(rx.structure.movements[0].reps, "200 m"); assert.match(rx.prescription_line, /pacing/);
});
test("conditioning edits preserve unknown structure and movement contracts", () => {
  const d = build(plan([conditioning()])).document; d.conditioning[0].prescription_json.structure.recovery_placement = "after_effort";
  const out = build(plan([conditioning({})].map(c => ({ ...c, action: "update", row_ref: "r1", movements: null, fields: [field("rest_seconds", 45)], format: null, block_name: null }))), d);
  assert.equal(out.errors.length, 0); assert.equal(out.document.conditioning[0].prescription_json.structure.recovery_placement, "after_effort"); assert.equal(out.document.conditioning[0].prescription_json.structure.movements[0].exercise_id, rower.id);
});
test("mobile conditioning summary includes the complete structured dose without requiring prose", () => {
  const c = conditioning(); c.fields = c.fields.filter(f => f.key !== "_vip_coach_instructions");
  const out = build(plan([c])); assert.equal(out.errors.length, 0);
  const line = out.document.conditioning[0].prescription_json.prescription_line;
  for (const text of ["5 intervals", "Row Ergometer: 200 m", "Work 60 s", "Rest 30 s", "RPE 7"]) assert.ok(line.includes(text), text);
});
test("conditioning edits refresh the mobile summary and require review of retained prose", () => {
  const d = build(plan([conditioning()])).document;
  const out = build(plan([{ ...conditioning(), action: "update", row_ref: "r1", movements: null, fields: [field("rest_seconds", 45)] }]), d);
  assert.match(out.document.conditioning[0].prescription_json.prescription_line, /Rest 45 s/);
  assert.ok(out.defaults.some(s => /review retained conditioning instructions/.test(s)));
  const state = draft(d), p = preview(plan([{ ...conditioning(), action: "update", row_ref: "r1", movements: null, fields: [field("rest_seconds", 45)] }]));
  assert.throws(() => model.applyProgrammingPreview(state, client, model.previewBase(state, client), p, instruction, false, true), /defaults/);
});
test("conditioning cap edits update the nested cap preferred by mobile details", () => {
  const c = { ...conditioning(), format: "amrap" }, d = build(plan([c])).document;
  d.conditioning[0].prescription_json.structure.duration_minutes = 10;
  d.conditioning[0].prescription_json.structure.recovery_placement = "after_effort";
  const out = build(plan([{ ...c, action: "update", row_ref: "r1", movements: null, fields: [field("duration_minutes", 12)] }]), d);
  assert.equal(out.errors.length, 0);
  const rx = out.document.conditioning[0].prescription_json;
  assert.equal(rx.duration_minutes, 12); assert.equal(rx.structure.duration_minutes, 12);
  assert.equal(rx.structure.recovery_placement, "after_effort"); assert.match(rx.prescription_line, /Duration \/ cap 12 min/);
});
test("editing an AI-generated summary does not retain its previous targets as coach prose", () => {
  const c = conditioning(); c.fields = c.fields.filter(f => f.key !== "_vip_coach_instructions");
  const d = build(plan([c])).document;
  const out = build(plan([{ ...c, action: "update", row_ref: "r1", movements: null, fields: [field("rest_seconds", 45)] }]), d);
  const rx = out.document.conditioning[0].prescription_json;
  assert.equal(rx._vip_coach_instructions, undefined); assert.match(rx.prescription_line, /Rest 45 s/); assert.doesNotMatch(rx.prescription_line, /Rest 30 s/);
  assert.ok(out.defaults.every(s => !s.includes("retained conditioning instructions")));
});
test("calorie movements preserve a single exact dose and reject conflicting amounts or units", () => {
  for (const [target, amount, valid] of [["12 calories", 12, true], ["12 cal", 12, true], ["12 calories", 20, false], ["12 reps", 12, false], ["12–15 calories", 12, false]]) {
    const c = conditioning(); c.movements = [{ exercise_name: rower.name, target, calories: amount }];
    const p = preview(plan([c])), d = draft(), out = model.buildProgrammingPreview(d.document, 1, 1, p, instruction);
    if (valid) { assert.equal(out.errors.length, 0); assert.equal(out.document.conditioning[0].prescription_json.structure.movements[0].amount, amount); }
    else assert.throws(() => model.applyProgrammingPreview(d, client, model.previewBase(d, client), p, instruction, true, true), /calorie/);
  }
});
test("unsupported operations block the entire preview", () => { assert.match(build(plan([change()], { unsupported: ["Multi-stage conditioning is unsupported."] })).errors.join(), /Multi-stage/); });
test("locked/completed sessions cannot apply, including after generation", () => {
  const d = draft(), base = model.previewBase(d, client); d.snapshot.locked = [{ week_number: 1, session_number: 1, reason: "Completed" }];
  assert.throws(() => model.applyProgrammingPreview(d, client, base, preview(plan()), instruction, true, true), /locked/);
  assert.throws(() => model.assertFreshActivity(d, d.snapshot), /locked/);
});
test("draft revisions, content changes, navigation, client identity and saves all make previews stale", () => {
  for (const mutate of [d => d.revision++, d => d.document.exercises[0].prescription_json.reps++, d => d.week++, d => d.savedRevision++, d => d.snapshot.version = "b".repeat(32), d => d.replacing = true]) {
    const d = draft(), base = model.previewBase(d, client); mutate(d); const before = JSON.stringify(d);
    assert.throws(() => model.applyProgrammingPreview(d, client, base, preview(plan()), instruction, true, true), /stale/); assert.equal(JSON.stringify(d), before);
  }
  const d = draft(); assert.equal(model.previewIsCurrent(d, admin, model.previewBase(d, client)), false);
});
test("applying changes only the local revision; never publishes or mutates baseline", () => {
  const d = draft(), original = JSON.stringify(d.snapshot), next = model.applyProgrammingPreview(d, client, model.previewBase(d, client), preview(plan()), instruction, true, true);
  assert.equal(next.revision, 1); assert.equal(next.savedRevision, 0); assert.equal(JSON.stringify(next.snapshot), original);
  assert.match(next.document.exercises.at(-1).id, /^[a-f0-9-]{36}$/); assert.equal(d.document.exercises.length, 2);
});
for (const bad of [null, {}, plan([change({ fields: [field("reps", "many")] })]), plan([change({ fields: [field("reps_range", [10, 4])] })]), plan([change({ fields: [field("sets", 101)] })]), plan([change({ fields: [field("sets", 4), field("sets", 5)] })]), plan([change({ fields: [field("reps", 4), field("reps_range", [4, 6])] })])]) test("malformed AI output rejected: " + JSON.stringify(bad).slice(0, 55), () => assert.throws(() => schema.parseProgrammingPlan(bad)));

function fixture(options = {}) {
  const calls = [], provider = [], selects = []; let reads = 0;
  const state = draft(); const snapshots = options.snapshots || [state.snapshot];
  const db = {
    auth: { getUser: async () => ({ data: { user: options.token === false ? null : { id: admin } }, error: null }) },
    rpc: async (name, args) => { calls.push([name, args]); if (name === "is_admin") return { data: options.role !== false }; if (name === "vip_coaching_list_clients_v1") return { data: options.designated === false ? [] : [{ user_id: client, email: "secret-client@example.test" }] }; if (name === "vip_training_library_v2") return { data: [squat] }; if (name === "vip_training_document_v2") return { data: snapshots[Math.min(reads++, snapshots.length - 1)] }; throw new Error("Forbidden write/RPC: " + name); },
    from: table => { assert.equal(table, "Exercise"); const query = { select(columns) { selects.push(columns); return query; }, eq: () => query, order: () => query, or(value) { calls.push(["filter", value]); return query; }, range: async () => ({ data: [squat, rower, plank], error: options.libraryError ? {} : null }), in: async () => ({ data: options.inactive ? [options.inactive] : [], error: null }), limit: async () => ({ data: [squat] }) }; return query; },
  };
  const server = load("src/lib/vipCoaching/server.ts", { "server-only": {}, "@supabase/supabase-js": { createClient: () => db } }, { process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY: "fixture-service", VIP_COACHING_ADMIN_IDS: options.allow === false ? client : admin } } });
  const library = load("src/lib/vipCoaching/programmingLibrary.ts", { "server-only": {}, "./server": server });
  const api = load("src/lib/vipCoaching/programmingServer.ts", { "server-only": {}, "./server": server, "./programmingLibrary": library, "./programmingSchema": schema, "./programming": model, "./typedPrescriptions": typed, "./training": training }, { process: { env: options.noKey ? {} : { OPENAI_API_KEY: "fixture-openai-secret" } }, fetch: async (url, init) => {
    provider.push([url, init]); if (options.failure) throw Error("private upstream error");
    if (options.status) return Response.json({ error: "private upstream details" }, { status: options.status });
    return Response.json(options.payload || { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(options.plan || plan()) }] }] });
  } });
  const trainingApi = load("src/lib/vipCoaching/trainingServer.ts", { "server-only": {}, "./server": server, "./training": training, "./programmingLibrary": library });
  const body = { instructions: instruction, version: state.snapshot.version, replacing: false, programType: "strength_conditioning", week: 1, session: 1, rows: training.sessionRows(state.document, 1, 1) };
  return { calls, provider, selects, body, api, library, db, request: (patch = {}, headers = {}, id = client) => api.handleProgrammingAssistant(new Request(`https://local.test/api/admin/vip-clients/${id}/training/assistant`, { method: "POST", headers: { Authorization: "Bearer token", "Content-Type": "application/json", ...headers }, body: JSON.stringify({ ...body, ...patch }) }), id), search: (kind = "strength_conditioning") => trainingApi.handleVipTraining(new Request(`https://local.test/api/admin/vip-clients/${client}/exercises?q=squat${kind === null ? "" : `&program_type=${kind}`}`, { headers: { Authorization: "Bearer token" } }), client, "exercises") };
}
for (const [label, options, status] of [["expired token", { token: false }, 401], ["unallowlisted admin", { allow: false }, 403], ["ordinary subscriber", { role: false }, 403], ["undesignated VIP client", { designated: false }, 404]]) test(`AI endpoint rejects ${label} before provider or programme access`, async () => {
  const f = fixture(options); assert.equal((await f.request()).status, status); assert.equal(f.provider.length, 0); assert.ok(f.calls.every(([name]) => ["is_admin", "vip_coaching_list_clients_v1"].includes(name)));
});
test("AI endpoint uses current structured Responses contract, privacy projection and no database writes", async () => {
  const f = fixture(); f.body.rows[0].user_email = "private-client@example.test"; f.body.rows[0].client_notes = "personal medical data";
  const r = await f.request(); assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "private, no-store"); const p = await r.json(); assert.equal(p.preview.matches[0].selectedId, squat.id);
  const [url, init] = f.provider[0], body = JSON.parse(init.body); assert.equal(url, "https://api.openai.com/v1/responses"); assert.equal(body.model, "gpt-6.1-terra"); assert.equal(body.store, false); assert.equal(body.text.format.type, "json_schema"); assert.equal(body.text.format.strict, true);
  assert.doesNotMatch(body.input, /private-client|client_notes|medical data|00000000-|fixture-openai-secret/); assert.equal(JSON.parse(body.input).rows[0].ref, "r0");
  assert.ok(f.calls.every(([name]) => ["is_admin", "vip_coaching_list_clients_v1", "vip_training_document_v2"].includes(name))); assert.equal(f.calls.filter(([n]) => n === "vip_training_document_v2").length, 2);
});
test("ordinary exercise searches bypass all specialised library expansion", async () => { const f = fixture(); assert.equal((await f.search()).status, 200); assert.ok(!f.calls.some(([n]) => /library_v2/.test(n))); assert.ok(f.selects.every(c => !/fl_|fat_loss/.test(c))); });
test("assistant rejects origin mismatch, malformed client IDs, oversized and specialised input before provider", async () => {
  for (const [patch, headers, id, status] of [[{}, { Origin: "https://evil.test" }, client, 403], [{}, {}, "bad-id", 400], [{ instructions: "x".repeat(12001) }, {}, client, 400], [{ programType: "fat_loss" }, {}, client, 422], [{ rows: [{ user_email: "unneeded" }] }, {}, client, 400], [{ instructions: "x".repeat(200001) }, {}, client, 413]]) { const f = fixture(); assert.equal((await f.request(patch, headers, id)).status, status); assert.equal(f.provider.length, 0); }
});
test("server rejects locked workout before generation", async () => { const s = draft().snapshot; s.locked = [{ week_number: 1, session_number: 1, reason: "Completed" }]; const f = fixture({ snapshots: [s] }); assert.equal((await f.request()).status, 409); assert.equal(f.provider.length, 0); });
test("server detects workout completion and saved changes during generation", async () => {
  for (const mutate of [s => s.locked.push({ week_number: 1, session_number: 1, reason: "Workout open" }), s => s.version = "b".repeat(32)]) {
    const s = draft().snapshot, changed = structuredClone(s); mutate(changed); const f = fixture({ snapshots: [s, changed] }); assert.equal((await f.request()).status, 409); assert.equal(f.provider.length, 1);
  }
});
for (const [label, options, status] of [["rate limit", { status: 429 }, 429], ["upstream error", { status: 500 }, 502], ["timeout", { failure: true }, 504], ["missing key", { noKey: true }, 503], ["library unavailable", { libraryError: true }, 503], ["incomplete", { payload: { status: "incomplete", output: [] } }, 502], ["refusal", { payload: { status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "No" }] }] } }, 502], ["invalid JSON", { payload: { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "bad json" }] }] } }, 502], ["invented UUID", { plan: plan([change({ exercise_id: crypto.randomUUID() })]) }, 502], ["unknown row", { plan: plan([change({ action: "update", row_ref: "r77" })]) }, 502]]) test(`${label} returns a safe error without publishing or losing draft input`, async () => {
  const f = fixture(options), before = JSON.stringify(f.body), response = await f.request(); assert.equal(response.status, status); assert.equal(JSON.stringify(f.body), before); const output = await response.text(); assert.doesNotMatch(output, /fixture-openai|private upstream/); assert.match(output, /draft|Workout/); assert.ok(!f.calls.some(([n]) => /save|insert|update/.test(n)));
});
test("conditioning movement edits retain per-movement loading and logging metadata", () => {
  const d = build(plan([conditioning()])).document;
  d.conditioning[0].prescription_json.structure.movements[0].load_convention = 'kg_total';
  d.conditioning[0].prescription_json.structure.movements[0].instructions = 'Controlled pace';
  const update = { ...conditioning(), action: 'update', row_ref: 'r1', movements: [{ exercise_name: rower.name, target: '300 m', calories: null }], fields: [] };
  const out = build(plan([update]), d), movement = out.document.conditioning[0].prescription_json.structure.movements[0];
  assert.equal(out.errors.length, 0); assert.equal(movement.reps, '300 m'); assert.equal(movement.load_convention, 'kg_total'); assert.equal(movement.instructions, 'Controlled pace');
});
test("removing conditioning also removes its generated placeholder without touching another week", () => {
  const d = build(plan([conditioning()])).document;
  const block = d.conditioning[0].block_order;
  d.exercises.push({ ...structuredClone(d.exercises[0]), id: crypto.randomUUID(), block_type: 'conditioning', block_order: block });
  const out = build(plan([{ ...conditioning(), action: 'remove', row_ref: 'r1', fields: [], movements: null }]), d);
  assert.equal(out.errors.length, 0); assert.equal(out.document.conditioning.length, 0); assert.ok(!out.document.exercises.some(r => r.block_type === 'conditioning')); assert.equal(out.document.exercises.find(r => r.week_number === 2).id, d.exercises[1].id);
});
test("conditioning templates are materialized from their effective prescription on edit", () => {
  const d = build(plan([conditioning()])).document, row = d.conditioning[0];
  row.conditioning_piece_template_id = crypto.randomUUID(); row.resolved = structuredClone(row.prescription_json); row.prescription_json = { template_override: true };
  const out = build(plan([{ ...conditioning(), action: 'update', row_ref: 'r1', fields: [field('rest_seconds', 45)], movements: null }]), d);
  assert.equal(out.errors.length, 0); const next = out.document.conditioning[0]; assert.equal(next.conditioning_piece_template_id, null); assert.equal(next.resolved, undefined); assert.equal(next.prescription_json.structure.rounds, 5); assert.equal(next.prescription_json.rest_seconds, 45);
});

test("default and Bodybuilding searches stay lightweight; specialised searches retain binding RPC", async () => {
  for (const kind of [null, 'bodybuilding', 'functional_longevity', 'fat_loss']) {
    const f = fixture(), response = await f.search(kind); assert.equal(response.status, 200);
    const specialised = ['functional_longevity', 'fat_loss'].includes(kind);
    assert.equal(f.calls.some(([name]) => name === 'vip_training_library_v2'), specialised);
    assert.equal(f.selects.length > 0, !specialised);
  }
  assert.equal((await fixture().search('invented')).status, 400);
});
test("an entirely new programme with no saved profile can generate a preview", async () => {
  const snapshot = { ...draft().snapshot, profile: null, enrollment: null, exercises: [], conditioning: [] };
  const f = fixture({ snapshots: [snapshot] }); assert.equal((await f.request({ rows: [] })).status, 200);
});

test("empty and punctuation-only exercise names never resolve automatically", () => {
  for (const name of ['', ' ', '---']) assert.equal(model.matchExercise(name, [squat]).selectedId, null);
});
test("unknown context UUIDs are rejected; verified inactive exercises can still be edited", async () => {
  const f = fixture(); const unknown = { ...f.body.rows[0], exercise_id: crypto.randomUUID() };
  assert.equal((await f.request({ rows: [unknown] })).status, 400); assert.equal(f.provider.length, 0);
  const inactive = { ...squat, id: unknown.exercise_id }, retained = fixture({ inactive, plan: plan([{ ...change(), action: 'update', row_ref: 'r0', exercise_name: null }]) });
  assert.equal((await retained.request({ rows: [unknown] })).status, 200);
});

test("quoted evidence cannot silently justify a different numeric prescription", () => {
  const out = build(plan([change({ fields: [field('sets', 5, 'instruction', '4 sets')] })]));
  assert.equal(out.defaults.length, 1); assert.match(out.defaults[0], /sets = 5/);
});

test("unilateral per-side contracts never silently accept explicitly total repetitions", () => {
  const d = doc(); d.exercises[0].library = { ...d.exercises[0].library, bilateral_unilateral: 'unilateral' };
  const p = preview(plan([{ ...change(), action: 'update', row_ref: 'r0', exercise_name: null, fields: [field('reps', 10, 'instruction', '10 total reps')] }]));
  const out = model.buildProgrammingPreview(d, 1, 1, p, '10 total reps'); assert.match(out.errors.join(), /per side/);
});

const bike = { ...plank, id: '00000000-0000-4000-8000-000000000007', name: 'Bike Erg', exercise_family: 'bike', movement_pattern: 'cyclical' };
const localPreview = (p, library = [squat, rower, plank, bike]) => ({ plan: p, matches: model.exerciseNames(p).map(name => model.matchExercise(name, library)) });
test('spacing variants auto-resolve only a unique genuine catalogue identity', () => {
  for (const name of ['BikeErg', 'Bike Erg', 'bike-erg', 'BIKEERG']) assert.equal(model.matchExercise(name, [bike]).selectedId, bike.id);
  const duplicate = { ...bike, id: crypto.randomUUID(), name: 'BikeErg' };
  assert.equal(model.matchExercise('BikeErg', [bike, duplicate]).status, 'ambiguous');
  assert.equal(model.matchExercise('BikeErg', [{ ...bike, name: 'Air Bike' }]).selectedId, null);
});
test('explicit equipment spelling and position resolve without removing movement variations', () => {
  const db = { ...squat, id: crypto.randomUUID(), name: 'Dumbbell Back Squat', display_name: 'Back Squat', load_prescription_type: 'dumbbell_load' };
  const bb = { ...squat, display_name: 'Back Squat' };
  for (const name of ['Back squat (barbell)', 'BB Back Squat', 'Bar bell back squat']) assert.equal(model.matchExercise(name, [bb, db]).selectedId, bb.id);
  assert.equal(model.matchExercise('DB back squat', [bb, db]).selectedId, db.id);
  assert.equal(model.matchExercise('Back squat', [bb, db]).status, 'ambiguous');
  assert.equal(model.matchExercise('Back squat', [bb, { ...db, display_name: null }]).status, 'ambiguous');
  for (const name of ['Dumbbell Front Squat', 'Dumbbell Squat', 'Single Leg Dumbbell Back Squat', 'Smith Back Squat', 'Kettlebell Back Squat']) assert.equal(model.matchExercise(name, [bb, db]).selectedId, null, name);
  assert.equal(model.matchExercise('Dumbbell Back Squat', [{ ...db, load_prescription_type: 'barbell_load' }]).selectedId, null);
  const duplicate = { ...db, id: crypto.randomUUID() }; assert.equal(model.matchExercise('DB back squat', [db, duplicate]).status, 'ambiguous');
});
test('exact conversions and verbatim instructions need no additional approval', () => {
  for (const [exercise, key, value, quote] of [[bike, 'duration_seconds', 300, '5 minutes'], [bike, 'duration_seconds', 90, '1.5 min'], [bike, 'duration_seconds', 30, '.5 min'], [rower, 'distance_meters', 500, '0.5 km'], [squat, 'rest_seconds', 120, '2 minutes rest'], [bike, 'duration_seconds', 3600, '1 hour']]) {
    const p = localPreview(plan([change({ exercise_name: exercise.name, fields: [field(key, value, 'instruction', quote)] })]));
    const out = model.buildProgrammingPreview(doc(), 1, 1, p, quote); assert.equal(out.defaults.length, 0, quote);
    assert.equal(out.document.exercises.at(-1).prescription_json[key], value);
  }
  const quote = 'Use 12 kg per hand. 12 each side. Keep a controlled descent.';
  const out = model.buildProgrammingPreview(doc(), 1, 1, localPreview(plan([change({ fields: [field('load', '12 kg per hand', 'instruction', quote), field('exercise_notes', '12 per side', 'instruction', quote)] })])), quote);
  assert.equal(out.defaults.length, 0);
});
test('different values, dimensions, missing evidence and genuine assumptions still require approval', () => {
  for (const [key, value, quote, source] of [['duration_seconds', 5, '5 minutes', 'instruction'], ['duration_seconds', 300, '.5 minutes', 'instruction'], ['duration_seconds', 300, '-5 minutes', 'instruction'], ['distance_meters', 500, '500 seconds', 'instruction'], ['rest_seconds', 60, '2 minutes rest', 'instruction'], ['duration_seconds', 300, '5 minutes', 'default'], ['sets', 4, '4 sets', 'instruction']]) {
    const text = key === 'sets' ? '14 sets' : quote;
    const out = model.buildProgrammingPreview(doc(), 1, 1, localPreview(plan([change({ fields: [field(key, value, source, quote)] })])), text);
    assert.equal(out.defaults.length, 1, `${key}: ${quote}`);
  }
});
test('a single timed warm-up uses one set only for a compatible new time-logging row', () => {
  const text = 'Warm-up: 5 minutes BikeErg.';
  const c = change({ exercise_name: 'BikeErg', block_type: 'warmup', block_name: 'Warm-up', fields: [field('duration_seconds', 300, 'instruction', '5 minutes')] });
  const d = doc(); d.exercises = d.exercises.filter(r => r.week_number !== 1);
  const p = localPreview(plan([c])), out = model.buildProgrammingPreview(d, 1, 1, p, text);
  assert.equal(out.newSession, true); assert.equal(out.errors.length, 0); assert.equal(out.missing.length, 0); assert.equal(out.defaults.length, 0);
  const rx = out.document.exercises.at(-1).prescription_json;
  assert.equal(rx.sets, 1); assert.equal(rx.duration_seconds, 300); assert.equal(rx.rpe, undefined); assert.equal(rx.rest_seconds, undefined); assert.equal(out.interpretations.length, 1);
  const state = draft(d), next = model.applyProgrammingPreview(state, client, model.previewBase(state, client), p, text, false, false);
  assert.equal(next.savedRevision, 0); assert.equal(next.document.exercises.at(-1).library.load_prescription_type, 'time');
  const withOne = localPreview(plan([{ ...c, fields: [...c.fields, field('sets', 1, 'default', '')] }]));
  assert.equal(model.buildProgrammingPreview(d, 1, 1, withOne, text).defaults.length, 0);
  const explicit = localPreview(plan([{ ...c, fields: [...c.fields, field('sets', 1, 'instruction', '1 set'), field('rpe', 3, 'instruction', 'RPE 3'), field('rest_seconds', 30, 'instruction', '30 seconds rest')] }]));
  const retained = model.buildProgrammingPreview(d, 1, 1, explicit, 'Warm-up: 1 set, 5 minutes BikeErg, RPE 3, 30 seconds rest.');
  assert.equal(retained.defaults.length, 0); assert.equal(retained.missing.length, 0); assert.equal(retained.document.exercises.at(-1).prescription_json.rpe, 3); assert.equal(retained.document.exercises.at(-1).prescription_json.rest_seconds, 30);
  for (const instructions of ['Warm-up: repeat 5 minutes BikeErg.', 'Warm-up: 3 × 5 minutes BikeErg.', 'Warm-up: 5 minutes BikeErg then mobility.']) {
    const result = model.buildProgrammingPreview(d, 1, 1, p, instructions);
    assert.equal(result.document.exercises.at(-1).prescription_json.sets, undefined); assert.ok(result.missing.some(m => /sets/.test(m)));
  }
  const incompatible = model.buildProgrammingPreview(d, 1, 1, localPreview(plan([c]), [{ ...bike, load_prescription_type: 'distance' }]), text);
  assert.match(incompatible.errors.join(), /incompatible/); assert.equal(incompatible.document.exercises.at(-1).prescription_json.sets, undefined);
  const existing = out.document, updated = localPreview(plan([{ ...c, action: 'update', row_ref: 'r0', exercise_name: null }]));
  existing.exercises.at(-1).prescription_json.sets = 3;
  assert.equal(model.buildProgrammingPreview(existing, 1, 1, updated, text).document.exercises.at(-1).prescription_json.sets, 3);
});
test('zone intensity removes only the relevant RPE warning and remains in mobile instructions', () => {
  const text = 'Conditioning: 10 minutes BikeErg, Zone 2.';
  const c = { ...conditioning(), name: 'Bike Zone 2', format: 'steady', fields: [field('duration_minutes', 10, 'instruction', '10 minutes'), field('_vip_coach_instructions', 'Zone 2', 'instruction', 'Zone 2')], movements: [{ exercise_name: 'BikeErg', target: '600 seconds', calories: null }] };
  const out = model.buildProgrammingPreview(doc(), 1, 1, localPreview(plan([c])), text);
  assert.equal(out.errors.length, 0); assert.equal(out.defaults.length, 0); assert.equal(out.missing.length, 0);
  const rx = out.document.conditioning[0].prescription_json;
  assert.equal(rx.target_rpe, undefined); assert.equal(rx._vip_coach_instructions, 'Zone 2'); assert.match(rx.prescription_line, /Zone 2/); assert.equal(rx.structure.movements[0].exercise_id, bike.id);
  const unrelated = model.buildProgrammingPreview(doc(), 1, 1, localPreview(plan([c, change({ fields: [field('sets', 3), field('reps', 8)] })])), text);
  assert.ok(unrelated.missing.some(s => s.includes('Barbell Back Squat: rpe')));
  const noZone = { ...c, fields: c.fields.slice(0, 1) };
  assert.ok(model.buildProgrammingPreview(doc(), 1, 1, localPreview(plan([noZone])), text).missing.some(s => /target rpe/.test(s)));
  const shortened = { ...c, movements: [{ exercise_name: 'BikeErg', target: '5 minutes', calories: null }] };
  assert.ok(model.buildProgrammingPreview(doc(), 1, 1, localPreview(plan([shortened])), 'Conditioning: 15 minutes BikeErg, Zone 2.').defaults.some(s => /interpreted target/.test(s)));
});
test('approved Monday workout retains every quantity and catalogue identity without assumption prompts', () => {
  const text = 'Monday — Lower Body Strength.\nWarm-up: 5 minutes BikeErg.\nBack squat: 4 × 6, RPE 8, 120 seconds rest.\nRomanian deadlift: 3 × 8, RPE 7, 90 seconds rest.\nWalking lunges: 3 × 12 each side, RPE 7, 60 seconds rest.\nConditioning: 10 minutes BikeErg, Zone 2.';
  const bb = { ...squat, display_name: 'Back squat' }, rdl = { ...squat, id: crypto.randomUUID(), name: 'Romanian Deadlift' }, lunges = { ...squat, id: crypto.randomUUID(), name: 'Walking Lunges', bilateral_unilateral: 'unilateral' };
  const lift = (name, sets, reps, rpe, rest, evidence) => change({ exercise_name: name, fields: [field('sets', sets, 'instruction', evidence), field('reps', reps, 'instruction', evidence), field('rpe', rpe, 'instruction', evidence), field('rest_seconds', rest, 'instruction', evidence)] });
  const changes = [change({ exercise_name: 'BikeErg', block_type: 'warmup', block_name: 'Warm-up', fields: [field('duration_seconds', 300, 'instruction', '5 minutes')] }), lift('Back squat', 4, 6, 8, 120, '4 × 6, RPE 8, 120 seconds rest'), lift('Romanian deadlift', 3, 8, 7, 90, '3 × 8, RPE 7, 90 seconds rest'), lift('Walking lunges', 3, 12, 7, 60, '3 × 12 each side, RPE 7, 60 seconds rest'), { ...conditioning(), format: 'steady', name: 'BikeErg · Zone 2', fields: [field('duration_minutes', 10, 'instruction', '10 minutes'), field('_vip_coach_instructions', 'Zone 2', 'instruction', 'Zone 2')], movements: [{ exercise_name: 'BikeErg', target: '10 minutes', calories: null }] }];
  const d = doc(); d.exercises = d.exercises.filter(r => r.week_number === 2);
  const p = localPreview(plan(changes, { session_name: 'Monday — Lower Body Strength' }), [bb, rdl, lunges, bike]);
  const result = model.buildProgrammingPreview(d, 1, 1, p, text);
  assert.deepEqual([...result.errors, ...result.defaults, ...result.missing], []);
  const state = draft(d), next = model.applyProgrammingPreview(state, client, model.previewBase(state, client), p, text, false, false);
  const compact = manual.compactDocument(next.document), rows = training.sessionRows(compact, 1, 1);
  assert.deepEqual([...rows].slice(0, 4).map(r => r.exercise_id), [bike.id, bb.id, rdl.id, lunges.id]);
  assert.equal(JSON.stringify(rows[0].prescription_json), JSON.stringify({ duration_seconds: 300, sets: 1 }));
  for (const [i, sets, reps, rpe, rest] of [[1, 4, 6, 8, 120], [2, 3, 8, 7, 90], [3, 3, 12, 7, 60]]) {
    const rx = rows[i].prescription_json; assert.equal(JSON.stringify(rx), JSON.stringify({ sets, reps, rpe, rest_seconds: rest }));
  }
  assert.equal(rows[4].prescription_json.duration_minutes, 10); assert.match(rows[4].prescription_json.prescription_line, /Bike Erg: 10 minutes.*Zone 2/);
  assert.equal(JSON.stringify(next.document.exercises[0]), JSON.stringify(d.exercises[0])); assert.equal(next.savedRevision, 0); assert.equal(next.revision, 1);
});
