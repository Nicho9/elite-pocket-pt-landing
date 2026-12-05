import { isWebinarDocument, type WebinarDocument } from "./webinarEditorModel";

export type DraftRecord = { version: 1; owner: string; documentId: string; branch: string; updated: string; document: WebinarDocument };
export const draftPrefix = (owner: string) => `elite:management:webinar:v1:${encodeURIComponent(owner)}:`;
const keyFor = (r: DraftRecord) => `${draftPrefix(r.owner)}${encodeURIComponent(r.documentId)}:${r.branch}`;
const pointerFor = (owner: string, id: string) => `${draftPrefix(owner)}resume:${encodeURIComponent(id)}`;
export function readDraft(raw: string | null, owner: string, id?: string): DraftRecord | null {
  try {
    if (!raw || raw.length > 2_000_000) return null;
    const r = JSON.parse(raw) as DraftRecord;
    return r.version === 1 && r.owner === owner && typeof r.documentId === "string" && (!id || r.documentId === id) && typeof r.branch === "string" &&
      typeof r.updated === "string" && Number.isFinite(Date.parse(r.updated)) && isWebinarDocument(r.document) && r.document.id === r.documentId ? r : null;
  } catch { return null; }
}
export function listDrafts(storage: Storage, owner: string, id?: string): DraftRecord[] {
  const records: DraftRecord[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(id ? `${draftPrefix(owner)}${encodeURIComponent(id)}:` : draftPrefix(owner))) continue;
    const record = readDraft(storage.getItem(key), owner, id);
    if (!record) throw new Error("An existing browser draft could not be read. It has been retained without being overwritten.");
    records.push(record);
  }
  return records.sort((a, b) => b.updated.localeCompare(a.updated));
}
export function recoverDraft(storage: Storage, session: Storage, owner: string, id: string) {
  const pointer = session.getItem(pointerFor(owner, id));
  const own = pointer?.startsWith(draftPrefix(owner)) ? readDraft(storage.getItem(pointer), owner, id) : null;
  return own || listDrafts(storage, owner, id)[0] || null;
}

// Each tab writes a separate branch. There is no shared last-writer-wins key.
// Tab reload prefers its own branch; other branches are retained for review.
export function persistDraft(storage: Storage, session: Storage, record: DraftRecord) {
  const serializable = JSON.parse(JSON.stringify(record)) as DraftRecord;
  if (!isWebinarDocument(serializable.document)) throw new Error("This draft exceeds the supported browser recovery format. Export a copy before leaving.");
  if (serializable.document.cover.startsWith("blob:")) serializable.document.cover = "";
  serializable.document.sections.forEach((s) => s.blocks.forEach((b) => { if (b.mediaUrl.startsWith("blob:")) b.mediaUrl = ""; }));
  const raw = JSON.stringify(serializable);
  if (raw.length > 2_000_000) throw new Error("This draft is too large for browser recovery. Export a copy before leaving.");
  storage.setItem(keyFor(record), raw);
  session.setItem(pointerFor(record.owner, record.documentId), keyFor(record));
}

export type DraftMemory = { document: WebinarDocument; branch: string; dirty: boolean; recovered: boolean; storageError: string; savedAt: string; tab: string; sectionId: string; preview: boolean; viewport: "desktop" | "mobile" };
// Module lifetime deliberately exceeds the mounted editor's lifetime. Auth
// revalidation can unmount protected pages without losing in-flight edits.
const memory = new Map<string, DraftMemory>();
const memoryKey = (owner: string, id: string) => `${owner}:${id}`;
export const getDraftMemory = (owner: string, id: string) => memory.get(memoryKey(owner, id));
export const setDraftMemory = (owner: string, id: string, value: DraftMemory) => memory.set(memoryKey(owner, id), value);
