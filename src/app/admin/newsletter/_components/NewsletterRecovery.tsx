"use client";
import { useState } from "react";
import { hasUnsavedWork, isNewComposition, type NewsletterDraftSession, type NewsletterSnapshot, type ServerDraft } from "../../../../lib/newsletterDraftStore";
import { createBrowserSupabaseClient } from "../../../../lib/supabaseClient";
export default function NewsletterRecovery({ session, state, onRetry }: {
  session: NewsletterDraftSession | null;
  state: NewsletterSnapshot | null;
  onRetry: () => Promise<ServerDraft>;
}) {
  const [latest, setLatest] = useState<ServerDraft | null>(null), [error, setError] = useState("");
  if (!session || !state)
    return null;
  const exportCopy = () => { const blob = new Blob([JSON.stringify(state.record, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "newsletter-recovery.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  const reviewServer = async () => { setError(""); try {
    const { data, error } = await createBrowserSupabaseClient().auth.getSession();
    if (error || !data.session || data.session.user.id !== session.owner)
      throw new Error("Sign in again to review the server draft.");
    const response = await fetch(`/api/admin/newsletter/drafts?id=${encodeURIComponent(state.record.server?.id || state.record.createId || session.draftKey)}`, { cache: "no-store", headers: { Authorization: `Bearer ${data.session.access_token}` } });
    const payload = await response.json();
    if (!response.ok || !payload.success)
      throw new Error(payload.error || "Could not load the server copy.");
    setLatest(payload.draft);
  }
  catch (e) {
    setError(e instanceof Error ? e.message : "Could not load the server copy.");
  } };
  const otherCopies = state.copies.filter(hasUnsavedWork).filter(r => r.fields.subject !== state.record.fields.subject || r.fields.body !== state.record.fields.body || r.fields.previewText !== state.record.fields.previewText || r.fields.audience !== state.record.fields.audience || r.fields.campaignType !== state.record.fields.campaignType);
  return <aside className="mt-5 rounded-xl border border-[#D5E2F3] bg-white px-4 py-3 text-sm text-[#374151]" aria-label="Newsletter draft recovery">
  <p role="status">{state.conflict ? "Conflict - review required" : state.saving ? "Saving..." : state.saveError ? "Save failed - retry" : state.dirty ? "Unsaved changes" : state.record.server ? "All changes saved" : "Add a subject and body to save a database draft."}</p>
  {state.saveError && !state.conflict && <p role="alert" className="mt-1">{state.saveError} <button type="button" className="text-[#1157D8]" onClick={() => { void onRetry().catch(() => {}); }}>Retry save</button></p>}
  {state.error && <p role="alert" className="mt-1 text-amber-800">{state.error}</p>}
  {state.recovered && <p className="mt-1 text-xs">Browser copy recovered.</p>}

  {state.conflict && <p role="alert" className="mt-2 font-semibold text-amber-800">The server draft changed elsewhere. Your local work is preserved. Review both versions before saving.</p>}
  {(otherCopies.length > 0 || state.error || state.conflict) && <details className="mt-2"><summary className="cursor-pointer text-[#1157D8]">Recovery options{otherCopies.length ? ` · ${otherCopies.length} other browser ${otherCopies.length === 1 ? "copy" : "copies"}` : ""}</summary>
   <p className="my-2 text-xs text-[#6B7280]">Recovery is scoped to this administrator and draft on this browser. It does not send or queue emails. Clearing browser data removes these copies; use a trusted device.</p>
   <div className="flex flex-wrap gap-3"><button type="button" onClick={exportCopy}>Download recovery copy</button>
    {(state.record.server || state.conflict && state.record.createId) && <button type="button" onClick={reviewServer}>Review latest server copy</button>}

   </div>
   {otherCopies.map(copy => <div key={`${copy.draftKey}:${copy.branch}`} className="mt-3 border-t border-[#E5E7EB] pt-2"><strong>{copy.fields.subject || "Untitled composition"}</strong><p className="text-xs">Browser copy · {new Date(copy.updated).toLocaleString()}</p><button type="button" disabled={state.saving || Boolean(state.record.server && state.record.server.status !== "draft")} onClick={() => { if (window.confirm("Restore this browser copy? Your current copy will also be retained."))
    session.restore(copy); }}>Restore this copy</button></div>)}
   {latest && <div className="mt-3 border-t border-[#E5E7EB] pt-3"><p>Latest server draft: <strong>{latest.subject}</strong> · {latest.status}</p><pre className="my-2 max-h-48 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify({ subject: latest.subject, previewText: latest.preview_text, body: latest.body, campaignType: latest.campaign_type, audience: latest.target_audience }, null, 2)}</pre><div className="flex flex-wrap gap-3"><button type="button" disabled={state.saving || (isNewComposition(session.draftKey) && latest.status !== "draft")} onClick={() => { session.resolveServer(latest, false); setLatest(null); }}>Use latest server version</button><button type="button" disabled={state.saving || latest.status !== "draft"} onClick={() => { session.resolveServer(latest, true); setLatest(null); }}>Keep my version and resume saving</button></div></div>}
   {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
  </details>}
 </aside>;
}
