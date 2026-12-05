// Editor documents are local working copies, never database mutation payloads.
export const blockKinds = ["text", "image", "infographic", "video", "dropdown"] as const;
export type BlockKind = typeof blockKinds[number];
export type Publication = "draft" | "coming-soon" | "scheduled" | "published";
export type EditorBlock = { id: string; kind: BlockKind | "unsupported"; originalKind?: string; title: string; body: string; mediaUrl: string; localFile?: string; items: { id: string; title: string; body: string }[] };
export type EditorQuestion = { id: string; text: string; options: string[]; answer: string; explanation: string };
export type EditorSection = { id: string; title: string; description: string; blocks: EditorBlock[]; questions: EditorQuestion[] };
export type WebinarDocument = {
  version: 1; id: string; sourceId: string | null; slug: string; title: string;
  shortDescription: string; fullDescription: string; cover: string; localCover?: string;
  duration: string; access: string; publication: Publication; scheduledAt: string;
  protected: boolean; sections: EditorSection[];
};
export const POST_WORKOUT_SLUG = "post-workout-nutrition";
export const localId = () => `local-${crypto.randomUUID()}`;
export const isLocalId = (id: string) => /^local-[a-f\d-]{36}$/i.test(id);
export const newSection = (): EditorSection => ({ id: localId(), title: "Untitled section", description: "", blocks: [], questions: [] });
export const newBlock = (kind: BlockKind): EditorBlock => ({ id: localId(), kind, title: "", body: "", mediaUrl: "", items: [] });
export const newQuestion = (): EditorQuestion => ({ id: localId(), text: "", options: ["", ""], answer: "", explanation: "" });
export function newWebinar(id: string): WebinarDocument {
  return { version: 1, id, sourceId: null, slug: "", title: "", shortDescription: "", fullDescription: "", cover: "", duration: "", access: "free", publication: "draft", scheduledAt: "", protected: false, sections: [] };
}
export function moveItem<T>(items: T[], index: number, offset: number): T[] {
  const target = index + offset;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const result = [...items]; const [item] = result.splice(index, 1); result.splice(target, 0, item); return result;
}
export function duplicateSection(section: EditorSection): EditorSection {
  return { ...section, id: localId(), title: `${section.title || "Untitled section"} (copy)`,
    blocks: section.blocks.map((b) => ({ ...b, id: localId(), items: b.items.map((item) => ({ ...item, id: localId() })) })),
    questions: section.questions.map((q) => ({ ...q, id: localId(), options: [...q.options] })) };
}

type Row = Record<string, unknown>;
const text = (r: Row, ...keys: string[]) => { for (const k of keys) if (typeof r[k] === "string" || typeof r[k] === "number") return String(r[k]); return ""; };
const ordered = (rows: Row[]) => [...rows].sort((a, b) => Number(text(a, "position", "sort_order", "order_index")) - Number(text(b, "position", "sort_order", "order_index")));
export function fromWebinarRows(webinar: Row, sections: Row[], blocks: Row[], questions: Row[]): WebinarDocument {
  const id = text(webinar, "id");
  const release = text(webinar, "scheduled_release_at", "release_at");
  return { ...newWebinar(id), sourceId: id, slug: text(webinar, "slug"), title: text(webinar, "title", "name"),
    shortDescription: text(webinar, "short_description", "description", "summary"), fullDescription: text(webinar, "full_description", "description"),
    cover: text(webinar, "thumbnail_url"), duration: text(webinar, "duration_minutes", "duration"), access: text(webinar, "access_tier"),
    publication: webinar.is_published !== true ? "draft" : new Date(release).getTime() > Date.now() ? "scheduled" : "published",
    scheduledAt: release, protected: text(webinar, "slug") === POST_WORKOUT_SLUG,
    sections: ordered(sections).map((section) => ({ id: text(section, "id"), title: text(section, "title", "name"), description: text(section, "description", "summary"),
      blocks: ordered(blocks.filter((b) => b.section_id === section.id)).map((b) => {
        const kind = text(b, "content_type", "type").toLowerCase();
        return { id: text(b, "id"), kind: blockKinds.includes(kind as BlockKind) ? kind as BlockKind : "unsupported", originalKind: kind,
          title: text(b, "title", "heading"), body: text(b, "content", "body", "text"), mediaUrl: text(b, "media_url", "video_url", "embed_url"),
          items: Array.isArray(b.dropdown_items) ? b.dropdown_items.filter((i) => i && typeof i === "object").map((item, i) => ({ id: text(item, "id") || `${b.id}-item-${i}`, title: text(item, "title", "heading", "label"), body: text(item, "content", "body", "text") })) : [] };
      }),
      questions: ordered(questions.filter((q) => q.section_id === section.id)).map((q) => ({ id: text(q, "id"), text: text(q, "question_text", "question", "prompt"),
        options: Array.isArray(q.options) ? q.options.map(String) : [], answer: text(q, "correct_answer"), explanation: text(q, "explanation", "answer_explanation") })),
    })),
  };
}

export function safeMediaUrl(value: string): string {
  if (!value || /[\\\u0000-\u0020]/.test(value)) return "";
  // Only locally created object URLs or ordinary media paths. No API/tracking links.
  if (value.startsWith("blob:")) return value;
  try {
    const url = new URL(value, "https://editor.invalid");
    const path = decodeURIComponent(url.pathname);
    if (url.protocol !== "https:" || url.username || url.password || value.startsWith("//") || /(?:^|\/)api(?:\/|$)/i.test(path)) return "";
    if (!/\.(?:png|jpe?g|webp|gif|avif|svg|mp4|webm|mov|m4v)$/i.test(path)) return "";
    if (url.origin === "https://editor.invalid" && !value.startsWith("/")) return "";
    return value;
  } catch { return ""; }
}

export function publicationIssues(doc: WebinarDocument): string[] {
  const issues: string[] = [];
  if (!doc.title.trim()) issues.push("Add a webinar title.");
  if (!doc.shortDescription.trim()) issues.push("Add a short description.");
  if (!doc.duration || !Number.isFinite(Number(doc.duration)) || Number(doc.duration) <= 0) issues.push("Set a duration greater than zero.");
  if (!["free", "vip"].includes(doc.access)) issues.push("Choose Free or VIP access.");
  if (!safeMediaUrl(doc.cover)) issues.push("Add a valid cover image.");
  if (!doc.sections.length) issues.push("Add at least one section.");
  for (const [i, section] of doc.sections.entries()) {
    if (!section.title.trim()) issues.push(`Section ${i + 1} needs a title.`);
    for (const q of section.questions) {
      if (!q.text.trim()) issues.push(`Section ${i + 1} has an unfinished question.`);
      if (q.options.length && (q.options.some((o) => !o.trim()) || new Set(q.options.map((o) => o.trim())).size !== q.options.length || !q.answer || !q.options.includes(q.answer))) issues.push(`Section ${i + 1} needs unique answer options and a matching correct answer.`);
    }
  }
  if (doc.publication === "scheduled" && (!doc.scheduledAt || !Number.isFinite(Date.parse(doc.scheduledAt)) || Date.parse(doc.scheduledAt) <= Date.now())) issues.push("Choose a future release date and time.");
  return [...new Set(issues)];
}

// Reject malformed/foreign local records before mounting controls. Never trust
// local storage as an access credential or a database payload.
export function isWebinarDocument(value: unknown): value is WebinarDocument {
  if (!value || typeof value !== "object") return false;
  const d = value as WebinarDocument;
  const strings = (v: object, keys: string[]) => keys.every((k) => typeof (v as Row)[k] === "string");
  const optionalStrings = (v: object, keys: string[]) => keys.every((k) => (v as Row)[k] === undefined || typeof (v as Row)[k] === "string");
  return d.version === 1 && strings(d, ["id", "slug", "title", "shortDescription", "fullDescription", "cover", "duration", "access", "scheduledAt"]) &&
    optionalStrings(d, ["localCover"]) &&
    (d.sourceId === null || typeof d.sourceId === "string") && typeof d.protected === "boolean" &&
    ["draft", "coming-soon", "scheduled", "published"].includes(d.publication) && Array.isArray(d.sections) && d.sections.length <= 200 &&
    d.sections.every((s) => s && strings(s, ["id", "title", "description"]) && Array.isArray(s.blocks) && s.blocks.length <= 500 && Array.isArray(s.questions) && s.questions.length <= 200 &&
      s.blocks.every((b) => b && strings(b, ["id", "kind", "title", "body", "mediaUrl"]) && optionalStrings(b, ["localFile", "originalKind"]) && [...blockKinds, "unsupported"].includes(b.kind) && Array.isArray(b.items) && b.items.every((item) => item && strings(item, ["id", "title", "body"]))) &&
      s.questions.every((q) => q && strings(q, ["id", "text", "answer", "explanation"]) && Array.isArray(q.options) && q.options.every((o) => typeof o === "string")));
}
