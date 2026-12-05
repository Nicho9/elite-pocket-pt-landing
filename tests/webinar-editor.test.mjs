import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import ts from "typescript";

function load(file, imports = {}) {
  const code = ts.transpileModule(readFileSync(new URL(`../src/lib/${file}.ts`, import.meta.url), "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, crypto: webcrypto, URL, Date, AbortController, fetch() { assert.fail("No live network allowed"); }, require(name) { assert.ok(name in imports, name); return imports[name]; } });
  return module.exports;
}
const model = load("webinarEditorModel");
const store = load("webinarDraftStore", { "./webinarEditorModel": model });
const reader = load("webinarEditorRead", { "./webinarEditorModel": model });
const fixture = JSON.parse(readFileSync(new URL("fixtures/post-workout-webinar.json", import.meta.url), "utf8"));
const memoryStorage = () => { const map = new Map(); return { get length() { return map.size; }, key: (i) => [...map.keys()][i] || null, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) }; };
const plain = (v) => JSON.parse(JSON.stringify(v));

test("normalisation retains Blueprint IDs, content order, questions and protection", () => {
  const doc = model.fromWebinarRows(fixture.webinar, fixture.sections, fixture.contentBlocks, fixture.quizQuestions);
  assert.equal(doc.protected, true); assert.equal(doc.id, fixture.webinar.id); assert.equal(doc.sections.length, 7);
  assert.deepEqual(plain(doc.sections.map((s) => s.id)), [...fixture.sections].sort((a, b) => a.sort_order - b.sort_order).map((s) => s.id));
  assert.equal(doc.sections.flatMap((s) => s.blocks).length, 51);
  assert.equal(doc.sections.flatMap((s) => s.questions).length, 18);
  assert.equal(model.isWebinarDocument(doc), true);
});
test("duplicate sections get fresh IDs throughout, without mutating the original", () => {
  const s = model.newSection(); const b = model.newBlock("dropdown"); b.items.push({ id: "item-original", title: "Title", body: "Body" }); s.blocks.push(b); s.questions.push(model.newQuestion());
  const before = JSON.stringify(s); const copy = model.duplicateSection(s);
  assert.notEqual(copy.id, s.id); assert.notEqual(copy.blocks[0].id, b.id); assert.notEqual(copy.blocks[0].items[0].id, b.items[0].id); assert.notEqual(copy.questions[0].id, s.questions[0].id);
  copy.questions[0].options.push("Third"); assert.equal(JSON.stringify(s), before);
});
test("reordering respects boundaries and does not mutate source arrays", () => {
  const rows = ["one", "two", "three"];
  assert.deepEqual(plain(model.moveItem(rows, 1, -1)), ["two", "one", "three"]);
  assert.equal(model.moveItem(rows, 0, -1), rows); assert.equal(model.moveItem(rows, 2, 1), rows); assert.equal(model.moveItem(rows, -1, 1), rows);
  assert.deepEqual(rows, ["one", "two", "three"]);
});
test("recovery is scoped by owner and document, with independent tab branches", () => {
  const storage = memoryStorage(), firstTab = memoryStorage(), secondTab = memoryStorage();
  const doc = model.newWebinar(model.localId());
  const first = { version: 1, owner: "admin-a", documentId: doc.id, branch: "tab-a", updated: "2026-11-27T10:00:00Z", document: { ...doc, title: "First tab" } };
  store.persistDraft(storage, firstTab, first);
  store.persistDraft(storage, secondTab, { ...first, branch: "tab-b", updated: "2026-11-27T11:00:00Z", document: { ...doc, title: "Second tab" } });
  assert.equal(store.recoverDraft(storage, firstTab, "admin-a", doc.id).document.title, "First tab");
  assert.equal(store.recoverDraft(storage, secondTab, "admin-a", doc.id).document.title, "Second tab");
  assert.equal(store.listDrafts(storage, "admin-a", doc.id).length, 2);
  assert.equal(store.recoverDraft(storage, firstTab, "admin-b", doc.id), null);
  assert.equal(store.recoverDraft(storage, firstTab, "admin-a", "different-document"), null);
});
test("malformed and unsupported draft records are not recovered or overwritten", () => {
  for (const value of [null, "{bad", JSON.stringify({ version: 5 }), JSON.stringify({ version: 1, owner: "a", documentId: "x", branch: "a", updated: "bad", document: {} })]) assert.equal(store.readDraft(value, "a"), null);
  assert.equal(model.isWebinarDocument({ ...model.newWebinar("x"), sections: [{}] }), false);
  assert.equal(model.isWebinarDocument({ ...model.newWebinar("x"), localCover: {} }), false);
});
test("unreadable recovery copies raise an error without deleting the original or affecting another document", () => {
  const storage = memoryStorage(), session = memoryStorage();
  const key = `${store.draftPrefix("admin")}broken:branch`;
  storage.setItem(key, "{unreadable");
  assert.throws(() => store.recoverDraft(storage, session, "admin", "broken"), /retained/);
  assert.equal(storage.getItem(key), "{unreadable");
  assert.equal(store.recoverDraft(storage, session, "admin", "other-document"), null);
});
test("unsupported oversized documents cannot silently produce unrecoverable local records", () => {
  const doc = model.newWebinar("x"); doc.sections = Array.from({ length: 201 }, () => model.newSection());
  const storage = memoryStorage();
  assert.throws(() => store.persistDraft(storage, memoryStorage(), { version: 1, owner: "admin", documentId: "x", branch: "b", updated: new Date().toISOString(), document: doc }), /recovery format/);
  assert.equal(storage.length, 0);
});
test("local files are explicitly ephemeral, while file names and educational text recover", () => {
  const storage = memoryStorage(), session = memoryStorage(), doc = model.newWebinar(model.localId());
  doc.title = "Cover draft"; doc.cover = "blob:cover"; doc.localCover = "cover.png";
  const s = model.newSection(); s.blocks.push({ ...model.newBlock("video"), mediaUrl: "blob:video", localFile: "lesson.mp4", body: "Important lesson" }); doc.sections.push(s);
  store.persistDraft(storage, session, { version: 1, owner: "a", documentId: doc.id, branch: "b", updated: new Date().toISOString(), document: doc });
  const recovered = store.recoverDraft(storage, session, "a", doc.id).document;
  assert.equal(recovered.cover, ""); assert.equal(recovered.localCover, "cover.png"); assert.equal(recovered.sections[0].blocks[0].mediaUrl, "");
  assert.equal(recovered.sections[0].blocks[0].body, "Important lesson"); assert.equal(doc.cover, "blob:cover");
});
test("storage failure is surfaced, and memory retains draft state across auth remounts", () => {
  const doc = model.newWebinar("local-doc"); doc.title = "Never lose this";
  const state = { document: doc, dirty: true, tab: "Quizzes" };
  store.setDraftMemory("admin", doc.id, state);
  assert.throws(() => store.persistDraft({ setItem() { throw new Error("Quota exceeded"); } }, memoryStorage(), { version: 1, owner: "admin", documentId: doc.id, branch: "a", updated: new Date().toISOString(), document: doc }));
  assert.equal(store.getDraftMemory("admin", doc.id), state); assert.equal(store.getDraftMemory("other", doc.id), undefined);
});
for (const url of ["javascript:alert(1)", "//outside.test/image.png", "/api/newsletter/open/token.png", "/%61pi/newsletter/open/token.png", "/api/../api/track.png", "https://example.test/api/track.png", "data:text/html,<script>", "https://user:password@example.test/image.png"]) {
  test(`preview rejects unsafe or side-effect media URL: ${url}`, () => assert.equal(model.safeMediaUrl(url), ""));
}
test("preview accepts public media and local file references", () => {
  for (const url of ["/hero/cover.png", "https://example.supabase.co/storage/v1/object/public/media/image.jpg", "https://media.example.test/lesson.mp4", "blob:local-file"]) assert.equal(model.safeMediaUrl(url), url);
});
test("publishing checks flag duplicate answers, incomplete questions and past schedules", () => {
  const doc = model.newWebinar(model.localId()); doc.publication = "scheduled"; doc.scheduledAt = "2000-01-01T00:00:00Z";
  const s = model.newSection(); s.questions.push({ ...model.newQuestion(), text: "Question", options: ["Same", "Same"], answer: "Same" }); doc.sections.push(s);
  const issues = model.publicationIssues(doc); assert.ok(issues.some((i) => i.includes("unique answer"))); assert.ok(issues.some((i) => i.includes("future release")));
});
test("several unfinished questions produce unique review messages without duplicate React keys", () => {
  const doc = model.newWebinar(model.localId()), section = model.newSection();
  section.questions.push(model.newQuestion(), model.newQuestion(), model.newQuestion()); doc.sections.push(section);
  const issues = model.publicationIssues(doc);
  assert.equal(issues.length, new Set(issues).size);
  assert.equal(issues.filter((message) => message.includes("unfinished question")).length, 1);
});

function readClient({ protectedWebinar = false, fail = false } = {}) {
  const calls = [];
  return { calls, auth: { async getSession() { return { data: { session: { access_token: "fixture-only" } }, error: null }; } }, from(table) {
    const filters = []; calls.push({ table, filters });
    const query = { select() { return query; }, eq(k, v) { filters.push([k, v]); return query; }, in(k, v) { filters.push([k, v]); return query; }, order() { return query; }, range() { return query; }, abortSignal() { return query; },
      async single() { return { data: { id: "source-id", slug: protectedWebinar ? model.POST_WORKOUT_SLUG : "ordinary", is_published: true }, error: fail ? {} : null }; },
      then(resolve) { return Promise.resolve({ data: table === "vip_webinar_sections" ? [{ id: "section", webinar_id: "source-id" }] : [], error: null }).then(resolve); } };
    return query;
  } };
}
test("ordinary source loading uses published reads and no mutation API", async () => {
  const client = readClient(); const doc = await reader.loadEditorSource(client, "source-id", new AbortController().signal);
  assert.equal(doc.sourceId, "source-id"); assert.deepEqual(client.calls[0].filters, [["id", "source-id"], ["is_published", true]]);
  assert.deepEqual(client.calls.map((c) => c.table), ["vip_webinars", "vip_webinar_sections", "vip_webinar_section_content", "vip_webinar_quiz_questions"]);
});
test("protected Blueprint uses existing content authorization and never falls back to child reads", async () => {
  const client = readClient({ protectedWebinar: true }); const requests = [];
  await assert.rejects(reader.loadEditorSource(client, "source-id", new AbortController().signal, async (...args) => { requests.push(args); return { ok: false }; }), /existing learner access/);
  assert.equal(requests[0][0], "/api/post-workout-webinar"); assert.equal(requests[0][1].headers.Authorization, "Bearer fixture-only");
  assert.equal(client.calls.length, 1);
});
test("failed source reads cannot become empty saved documents", async () => {
  await assert.rejects(reader.loadEditorSource(readClient({ fail: true }), "source-id", new AbortController().signal), /could not be read/);
});
