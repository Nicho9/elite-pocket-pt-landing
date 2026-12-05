import { normalizeNewsletterBodyHtml } from "./newsletterHtml";

/** Newsletter composition only. Never stores auth tokens, recipients or analytics. */
export type NewsletterFields = {
  subject: string;
  previewText: string;
  body: string;
  campaignType: "newsletter" | "launch" | "promotion" | "update";
  audience: "all_newsletter_contacts" | "lead_only" | "active_members" | "unclear_app_users";
  testEmail: string;
};
export type ServerDraft = {
  id: string;
  subject: string | null;
  preview_text: string | null;
  body: string | null;
  campaign_type: string | null;
  target_audience: string[] | null;
  updated_date: string | null;
  created_date: string | null;
  status: string | null;
  scheduled_date?: string | null;
};
export const emptyNewsletter = (): NewsletterFields => ({ subject: "", previewText: "", body: "", campaignType: "newsletter", audience: "all_newsletter_contacts", testEmail: "" });
const campaignTypes = ["newsletter", "launch", "promotion", "update"];
const audiences = ["all_newsletter_contacts", "lead_only", "active_members", "unclear_app_users"];
export function serverFields(d: ServerDraft, testEmail = ""): NewsletterFields {
  return { subject: d.subject || "", previewText: d.preview_text || "", body: d.body || "", testEmail,
    campaignType: (campaignTypes.includes(d.campaign_type || "") ? d.campaign_type : "newsletter") as NewsletterFields["campaignType"],
    audience: (d.target_audience?.length === 1 && audiences.includes(d.target_audience[0]) ? d.target_audience[0] : "all_newsletter_contacts") as NewsletterFields["audience"] };
}
export const isNewComposition = (key: string) => key === "new" || key.startsWith("new:");
export const hasUnsavedWork = (r: NewsletterRecord) => content(r.fields) !== content(r.baseline);
const content = (f: NewsletterFields) => JSON.stringify([f.subject.trim(), f.previewText.trim(), normalizeNewsletterBodyHtml(f.body), f.campaignType, f.audience]);
export type NewsletterRecord = {
  version: 1;
  owner: string;
  draftKey: string;
  branch: string;
  updated: string;
  fields: NewsletterFields;
  baseline: NewsletterFields;
  server: ServerDraft | null;
  revision: number;
  known: boolean;
  // Durable, client-chosen primary key makes even a lost POST response retryable.
  createId?: string;
  creation?: { fields: NewsletterFields; revision: number };

};
export type NewsletterSnapshot = {
  record: NewsletterRecord;
  dirty: boolean;
  recovered: boolean;
  localSaved: string;
  error: string;
  conflict: boolean;
  saving: boolean;
  copies: NewsletterRecord[];
  saveError: string;
  // Only explicit recovery or initial loading may replace the editing DOM.
  bodyVersion: number;
};
export const newsletterPrefix = (owner: string, draftKey: string) => `elite:newsletter:v1:${encodeURIComponent(owner)}:${encodeURIComponent(draftKey)}:`;
const recordKey = (r: NewsletterRecord) => newsletterPrefix(r.owner, r.draftKey) + r.branch;
const pointerKey = (owner: string, key: string) => `elite:newsletter:resume:${encodeURIComponent(owner)}:${encodeURIComponent(key)}`;
const validFields = (f: NewsletterFields) => f && [f.subject, f.previewText, f.body, f.testEmail].every(v => typeof v === "string") && campaignTypes.includes(f.campaignType) && audiences.includes(f.audience);
export function parseNewsletterRecord(raw: string | null, owner: string, draftKey: string): NewsletterRecord | null {
  try {
    if (!raw || raw.length > 3000000)
      return null;
    const r = JSON.parse(raw) as NewsletterRecord;
    if (r.version !== 1 || r.owner !== owner || r.draftKey !== draftKey || typeof r.branch !== "string" || !Number.isFinite(Date.parse(r.updated)) || !validFields(r.fields) || !validFields(r.baseline) || !Number.isInteger(r.revision) || typeof r.known !== "boolean")
      return null;
    if (r.createId !== undefined && typeof r.createId !== "string") return null;
    if (r.creation && (!validFields(r.creation.fields) || !Number.isInteger(r.creation.revision))) return null;
    if (r.server && (typeof r.server.id !== "string" || (r.server.updated_date !== null && typeof r.server.updated_date !== "string") || ![null, "draft", "queued", "sent"].includes(r.server.status)))
      return null;
    return r;
  }
  catch {
    return null;
  }
}
type StoragePort = Pick<Storage, "getItem" | "setItem" | "key" | "length" | "removeItem">;
export class NewsletterDraftSession {
  private listeners = new Set<() => void>();
  private state: NewsletterSnapshot;
  private recoveryWarning = "";
  private localTimer: ReturnType<typeof setTimeout> | undefined;
  private lastPersisted = "";
  constructor(readonly owner: string, readonly draftKey: string, private storage: StoragePort | null, private session: StoragePort | null, private uuid: () => string = () => crypto.randomUUID()) {
    const fields = emptyNewsletter();
    this.state = { record: { version: 1, owner, draftKey, branch: uuid(), updated: new Date().toISOString(), fields, baseline: { ...fields }, server: null, revision: 0, known: isNewComposition(draftKey), createId: uuid() }, dirty: false, recovered: false, localSaved: "", error: "", conflict: false, saving: false, copies: [], saveError: "", bodyVersion: 0 };
    // Database drafts and new actions never implicitly load browser content.
    // Each mounted editor owns a fresh branch; recovery is an explicit fallback.
    this.refreshCopies();
  }

  getSnapshot = () => this.state;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private publish(patch: Partial<NewsletterSnapshot> = {}) { this.state = { ...this.state, ...patch }; this.listeners.forEach(fn => fn()); }
  private readCopies() {
    const records: NewsletterRecord[] = [];
    this.recoveryWarning = "";
    if (!this.storage)
      throw new Error("Storage unavailable");
    for (let i = 0; i < this.storage.length; i++) {
      const key = this.storage.key(i);
      const ownerPrefix = `elite:newsletter:v1:${encodeURIComponent(this.owner)}:`;
      if (!key?.startsWith(isNewComposition(this.draftKey) ? ownerPrefix : newsletterPrefix(this.owner, this.draftKey))) continue;
      let scope = "";
      try { scope = decodeURIComponent(key.slice(ownerPrefix.length).split(":")[0]); } catch { /* Retain malformed keys, continue reading other copies. */ }
      const r = parseNewsletterRecord(this.storage.getItem(key), this.owner, scope);
      if (!r) {
        this.recoveryWarning = "An unreadable browser copy was retained. Other readable copies remain available in recovery options.";
        continue;
      }
      if (hasUnsavedWork(r)) records.push(r);
    }
    const branches = new Set<string>();
    return records.sort((a, b) => b.updated.localeCompare(a.updated)).filter(r => {
      if (branches.has(r.branch)) return false;
      branches.add(r.branch); return true;
    });
  }
  refreshCopies = () => { try {
    const copies = this.readCopies().filter(r => r.branch !== this.state.record.branch);
    this.publish({ copies, error: this.state.error || this.recoveryWarning });
  }
  catch {
    this.publish({ error: "An unreadable browser copy was retained. Download your current work before leaving." });
  } };
  private persist() {
    try {
      if (!this.storage)
        throw new Error("No storage");
      clearTimeout(this.localTimer);
      const raw = JSON.stringify(this.state.record);
      if (raw === this.lastPersisted) return true;
      if (raw.length > 3000000)
        throw new Error("Too large");
      this.storage.setItem(recordKey(this.state.record), raw);
      this.session?.setItem(pointerKey(this.owner, this.draftKey), recordKey(this.state.record));
      // The first confirmed save gives a new composition its permanent identity.
      // Keep its recovery branch discoverable when opened from the draft list.
      // Opening that route forks the branch, just like a second browser tab.
      if (isNewComposition(this.draftKey) && this.state.record.server) {
        const identified = { ...this.state.record, draftKey: this.state.record.server.id };
        this.storage.setItem(recordKey(identified), JSON.stringify(identified));
      }
      this.lastPersisted = raw;
      this.state = { ...this.state, localSaved: new Date().toISOString(), error: this.recoveryWarning };
      return true;
    }
    catch {
      this.state = { ...this.state, error: "Browser recovery could not be updated (storage unavailable or full). Work remains in memory. Download a recovery copy before leaving." };
      return false;
    }
  }
  flushLocal = () => { this.persist(); this.publish(); };
  private scheduleLocal() {
    clearTimeout(this.localTimer);
    this.localTimer = setTimeout(() => this.flushLocal(), 200);
  }
  setField = <K extends keyof NewsletterFields>(key: K, value: NewsletterFields[K]) => {
    const r = this.state.record;
    if (r.fields[key] === value || (key !== "testEmail" && r.server && r.server.status !== "draft")) return;
    const fields = { ...r.fields, [key]: value };
    this.state = { ...this.state, record: { ...r, fields, revision: r.revision + 1, updated: new Date().toISOString() }, dirty: content(fields) !== content(r.baseline), localSaved: "" };
    this.scheduleLocal();
    this.publish();
  };
  receiveServer = (server: ServerDraft) => {
    const r = this.state.record;
    if ((!isNewComposition(this.draftKey) && server.id !== this.draftKey) || (r.server && r.server.id !== server.id)) throw new Error("The returned draft does not match this editor.");
    // A response initiated before a successful save cannot roll the revision back.
    if (r.server?.updated_date && server.updated_date && Date.parse(server.updated_date) < Date.parse(r.server.updated_date))
      return;
    const changed = r.known && r.server?.updated_date !== server.updated_date;
    if (this.state.dirty) {
      this.publish({ conflict: this.state.conflict || changed, record: { ...r, known: true, server: r.server ? { ...r.server, status: server.status } : server } });
    }
    else {
      const fields = serverFields(server, r.fields.testEmail);
      this.state = { ...this.state, record: { ...r, fields, baseline: fields, server, known: true }, conflict: false, bodyVersion: this.state.bodyVersion + (r.fields.body !== fields.body ? 1 : 0) };
    }
    if (!this.state.dirty) { this.persist(); }
    this.publish();
  };
  beginSave = () => {
    if (this.state.saving)
      throw new Error("A save is already in progress.");
    if (this.state.conflict)
      throw new Error("The server draft changed. Review the latest server copy before saving.");
    if (!this.state.record.known)
      throw new Error("Wait for the server draft to load before saving.");
    if (this.state.record.server && this.state.record.server.status !== "draft")
      throw new Error("Queued and sent campaigns cannot be edited.");
    if (!this.state.record.server && !this.state.record.creation) {
      const r = this.state.record;
      this.state = { ...this.state, record: { ...r, createId: r.createId || this.uuid(), creation: { fields: { ...r.fields }, revision: r.revision } } };
    }
    // Recovery availability must never gate database persistence. The UUID and
    // frozen creation payload remain stable in memory through retries.
    this.persist();
    this.publish({ saving: true, saveError: "" });
    const r = this.state.record;
    return { fields: { ...(r.server ? r.fields : r.creation!.fields) }, revision: r.server ? r.revision : r.creation!.revision, server: r.server, createId: r.createId! };
  };
  saved = (server: ServerDraft) => {
    // Acknowledgement updates the baseline, never the live input buffers. Even
    // trimming a subject on autosave can move its caret during a tab switch.
    const r = this.state.record, baseline = serverFields(server, r.fields.testEmail), fields = r.fields;
    this.state = { ...this.state, record: { ...r, creation: undefined, fields, baseline, server, known: true, updated: new Date().toISOString() }, dirty: content(fields) !== content(baseline), conflict: false, saving: false, saveError: "" };
    this.persist();
   
    this.publish();
  };
  saveFailed = (conflict = false, saveError = "Could not save. Check your connection and retry.") => { this.flushLocal(); this.publish({ saving: false, saveError, conflict: this.state.conflict || conflict }); };
  resolveServer = (server: ServerDraft, keepLocal: boolean) => {
    if (this.state.saving)
      return;
    if (server.id !== (this.state.record.server?.id || this.state.record.createId || this.draftKey)) throw new Error("The returned draft does not match this editor.");
    if (isNewComposition(this.draftKey) && server.status !== "draft") throw new Error("A new composition cannot adopt a queued or sent campaign.");
    this.flushLocal();
    // Explicit resolution only; keep the prior branch available for recovery.
    const r = this.state.record, baseline = serverFields(server, r.fields.testEmail), fields = keepLocal ? r.fields : baseline;
    this.state = { ...this.state, record: { ...r, branch: this.uuid(), fields, baseline, server, known: true, revision: r.revision + 1, updated: new Date().toISOString() }, dirty: content(fields) !== content(baseline), conflict: false, saveError: "", bodyVersion: this.state.bodyVersion + 1 };
    this.persist();
    this.refreshCopies();
    this.publish();
  };
  restore = (copy: NewsletterRecord) => {
    if (this.state.saving)
      return;
    this.flushLocal();
    const valid = parseNewsletterRecord(JSON.stringify(copy), this.owner, copy.draftKey);
    if (!valid || !hasUnsavedWork(valid) || (!isNewComposition(this.draftKey) && copy.draftKey !== this.draftKey)) throw new Error("Invalid recovery copy");
    const current = this.state.record;
    if (current.server && current.server.status !== "draft") throw new Error("Queued and sent campaigns cannot be edited.");
    // Only recover content into an opened database draft, never its stale identity
    // or revision. A new composition cannot inherit a previous campaign binding.
    // A pending, unacknowledged create keeps its original retry ID and payload.
    const pending = !current.server && !valid.server && valid.creation;
    const record = { ...current, branch: this.uuid(), fields: { ...valid.fields },
      createId: pending ? valid.createId : current.createId, creation: pending ? valid.creation : undefined,
      revision: current.revision + 1, updated: new Date().toISOString() };
    this.state = { ...this.state, record, dirty: content(record.fields) !== content(record.baseline), recovered: true, conflict: false, saveError: "", bodyVersion: this.state.bodyVersion + 1 };
    this.persist();
    this.refreshCopies();
    this.publish();
  };
  startNew = () => {
    if (!isNewComposition(this.draftKey) || this.state.saving) return;
    if (!this.state.record.server && !this.state.record.creation &&
        JSON.stringify(this.state.record.fields) === JSON.stringify(emptyNewsletter())) return;
    this.flushLocal();
    const fields = emptyNewsletter();
    this.state = { ...this.state, record: { ...this.state.record, branch: this.uuid(), createId: this.uuid(), creation: undefined, fields, baseline: fields, server: null, known: true, revision: 0, updated: new Date().toISOString() }, dirty: false, conflict: false, recovered: false, saveError: "", bodyVersion: this.state.bodyVersion + 1 };
    this.persist();
    this.refreshCopies();
    this.publish();
  };
}
export function openNewsletterSession(owner: string, key: string) {
  let storage: Storage | null = null, session: Storage | null = null;
  try {
    storage = window.localStorage;
    session = window.sessionStorage;
  }
  catch { /* Memory plus explicit error, never silent failure. */ }
  return new NewsletterDraftSession(owner, key, storage, session);
}
