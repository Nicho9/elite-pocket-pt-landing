import { normalizeNewsletterBodyHtml } from "./newsletterHtml";
import { type NewsletterDraftSession, type NewsletterFields, type ServerDraft } from "./newsletterDraftStore";

const normalized = (f: NewsletterFields) => JSON.stringify([
  f.subject.trim(), f.previewText.trim(), normalizeNewsletterBodyHtml(f.body), f.campaignType, f.audience,
]);
const matches = (d: ServerDraft, f: NewsletterFields) => d.status === "draft" && d.target_audience?.length === 1 && JSON.stringify([
  d.subject, d.preview_text, d.body, d.campaign_type, d.target_audience?.[0],
]) === normalized(f);
export const validNewsletter = (f: NewsletterFields) => {
  const html = normalizeNewsletterBodyHtml(f.body);
  const visibleText = html.replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;|\s/gi, "");
  return Boolean(f.subject.trim() && (visibleText || /<img\s[^>]*src=/i.test(html)));
};
type RequestPort = (url: string, init?: RequestInit) => Promise<Response>;

/** One coordinator per in-memory editing session, shared by every save entry point. */
export class NewsletterSaver {
  private inFlight: Promise<ServerDraft> | null = null;
  constructor(private session: NewsletterDraftSession, private request: RequestPort) {}
  save = (keepalive = false): Promise<ServerDraft> => {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.drain(keepalive).finally(() => { this.inFlight = null; });
    return this.inFlight;
  };
  private async drain(keepalive: boolean): Promise<ServerDraft> {
    while (true) {
      const state = this.session.getSnapshot();
      if (state.conflict) throw new Error("Conflict - review required. Review the latest server copy before retrying.");
      if (state.record.server?.status && state.record.server.status !== "draft") throw new Error("Queued and sent campaigns cannot be edited.");
      if (!state.dirty && state.record.server) return state.record.server;
      if (!validNewsletter(state.record.fields)) throw new Error("Add a subject and body before saving or sending a test.");
      let pending: ReturnType<NewsletterDraftSession["beginSave"]>;
      try { pending = this.session.beginSave(); }
      catch (error) { this.session.saveFailed(false, error instanceof Error ? error.message : "Cannot save yet."); throw error; }
      try {
        const payload = JSON.stringify({
          subject: pending.fields.subject, previewText: pending.fields.previewText, body: pending.fields.body,
          campaignType: pending.fields.campaignType, targetAudience: pending.fields.audience,
          draftId: pending.createId, expectedUpdatedDate: pending.server?.updated_date ?? null,
        });
        const id = pending.server?.id || pending.createId;
        const response = await this.request(pending.server ? `/api/admin/newsletter/drafts/${encodeURIComponent(id)}` : "/api/admin/newsletter/drafts", {
          method: pending.server ? "PATCH" : "POST", body: payload,
          // The browser's keepalive budget is 64 KiB; larger drafts use ordinary fetch.
          keepalive: keepalive && new TextEncoder().encode(payload).length < 60000,
        });
        const result = await response.json();
        if (!response.ok || !result.success || !result.draft) {
          // A PATCH can commit even if its response was lost. A read confirms the
          // submitted content without weakening timestamp comparison on any write.
          if (response.status === 409 && pending.server) {
            const recovered = await this.confirm(pending);
            if (recovered) { this.session.saved(recovered); continue; }
          }
          this.session.saveFailed(response.status === 409, result.error || "Save failed. Retry when connected.");
          throw new Error(result.error || "Could not save newsletter draft.");
        }
        if (result.draft.id !== id || !matches(result.draft, pending.fields)) throw new Error("The server did not confirm this revision. Review the server copy before retrying.");
        this.session.saved(result.draft);
      } catch (error) {
        if (this.session.getSnapshot().saving) {
          // For ambiguous responses, only an authenticated read of the same ID
          // and exact submitted content counts as confirmation.
          let recovered: ServerDraft | null = null;
          try { recovered = await this.confirm(pending); } catch { /* Offline recovery remains local. */ }
          if (recovered) { this.session.saved(recovered); continue; }
          this.session.saveFailed(false, error instanceof Error ? error.message : "Save failed. Retry when connected.");
        }
        throw error;
      }
    }
  }
  private async confirm(pending: ReturnType<NewsletterDraftSession["beginSave"]>) {
    const id = pending.server?.id || pending.createId;
    const response = await this.request(`/api/admin/newsletter/drafts?id=${encodeURIComponent(id)}`, { cache: "no-store" });
    const result = await response.json();
    return response.ok && result.success && result.draft?.id === id && result.draft.status === "draft" && matches(result.draft, pending.fields) ? result.draft as ServerDraft : null;
  }
}
