"use client";

import { useEffect, useState } from "react";
import { useAdminAccess } from "../../_components/useAdminAccess";
import { isLocalId, newWebinar, type WebinarDocument } from "../../../../lib/webinarEditorModel";
import { loadEditorSource } from "../../../../lib/webinarEditorRead";
import { draftPrefix, getDraftMemory, listDrafts, persistDraft, recoverDraft, setDraftMemory, type DraftMemory, type DraftRecord } from "../../../../lib/webinarDraftStore";

export function useWebinarDocument(id: string) {
  const access = useAdminAccess();
  const [owner, setOwner] = useState("");
  const [snapshot, setSnapshot] = useState<DraftMemory | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [alternatives, setAlternatives] = useState<DraftRecord[]>([]);

  useEffect(() => {
    if (access.status !== "authorized" || !access.client) return;
    const client = access.client, controller = new AbortController();
    let active = true;
    async function load() {
      setError("");
      try {
        const { data, error } = await client.auth.getSession();
        if (error || !data.session) throw new Error("Your administrator session could not be read. Please try again.");
        const user = data.session.user.id;
        let current = getDraftMemory(user, id);
        if (!current) {
          let recovered: DraftRecord | null = null, storageError = "";
          try { recovered = recoverDraft(localStorage, sessionStorage, user, id); }
          catch { storageError = "Browser recovery is unavailable or an existing copy could not be read. Existing copies have been retained. Keep this tab open and export your draft before leaving."; }
          const document = recovered?.document || (isLocalId(id) ? newWebinar(id) : await loadEditorSource(client, id, controller.signal));
          current = { document, branch: crypto.randomUUID(), dirty: !!recovered, recovered: !!recovered, storageError,
            savedAt: recovered?.updated || "", tab: "Details", sectionId: document.sections[0]?.id || "", preview: false, viewport: "desktop" };
          if (!active) return;
          setDraftMemory(user, id, current);
        }
        if (!active) return;
        setOwner(user); setSnapshot(current);
        try { setAlternatives(listDrafts(localStorage, user, id).filter((r) => r.branch !== current.branch)); } catch { /* shown by the recovery status */ }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "The webinar could not be loaded.");
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [access.status, access.client, id, attempt]);

  function commit(next: DraftMemory) {
    setDraftMemory(owner, id, next); setSnapshot(next);
  }
  function ui(patch: Partial<Pick<DraftMemory, "tab" | "sectionId" | "preview" | "viewport">>) {
    const current = getDraftMemory(owner, id);
    if (current) commit({ ...current, ...patch });
  }
  function change(edit: (doc: WebinarDocument) => WebinarDocument) {
    const current = getDraftMemory(owner, id);
    if (!current || current.document.protected) return;
    const document = edit(current.document);
    const updated = new Date().toISOString();
    const next = { ...current, document, dirty: true, recovered: false, storageError: "" };
    // Update memory before touching fallible storage, on every edit, without a
    // debounce window in which tab changes or auth remounts could lose work.
    setDraftMemory(owner, id, next);
    try {
      persistDraft(localStorage, sessionStorage, { version: 1, owner, documentId: id, branch: current.branch, updated, document });
      next.savedAt = updated;
    } catch {
      next.storageError = "Browser recovery could not be updated. Keep this tab open and export your draft before leaving.";
    }
    commit({ ...next });
  }
  function restore(record: DraftRecord) {
    const current = getDraftMemory(owner, id);
    if (!current || record.owner !== owner || record.documentId !== id) return;
    if (current.storageError) { window.alert("Export your current edits before opening another copy. Browser recovery is not up to date."); return; }
    if (!window.confirm("Open this browser copy? Your current saved browser copy will be retained separately.")) return;
    const next = { ...current, document: record.document, branch: crypto.randomUUID(), dirty: true, recovered: true, savedAt: record.updated, storageError: "", sectionId: record.document.sections[0]?.id || "" };
    try {
      persistDraft(localStorage, sessionStorage, { version: 1, owner, documentId: id, branch: next.branch, updated: new Date().toISOString(), document: next.document });
      commit(next);
    } catch { window.alert("This copy could not be opened safely because browser recovery is unavailable. Your current editor has been retained."); }
  }

  useEffect(() => {
    if (!owner) return;
    function storageChanged(event: StorageEvent) {
      if (event.key && !event.key.startsWith(draftPrefix(owner))) return;
      try { setAlternatives(listDrafts(localStorage, owner, id).filter((r) => r.branch !== getDraftMemory(owner, id)?.branch)); } catch { /* keep the current in-memory document */ }
    }
    window.addEventListener("storage", storageChanged);
    return () => window.removeEventListener("storage", storageChanged);
  }, [owner, id]);

  useEffect(() => {
    if (!snapshot?.dirty) return;
    const leaveMessage = "This webinar has changes that are not saved to the server. Browser recovery stays on this device. Leave the editor?";
    function beforeUnload(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    function leaving(event: MouseEvent) {
      const target = event.target instanceof Element ? event.target : null;
      const link = target?.closest("a");
      const signOut = target?.closest("button")?.textContent?.trim() === "Sign out";
      const href = link?.getAttribute("href") || "";
      if ((!signOut && (!link || href.startsWith("#") || link.hasAttribute("download") || link.target === "_blank")) || event.defaultPrevented) return;
      if (!window.confirm(leaveMessage)) { event.preventDefault(); event.stopPropagation(); }
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", leaving, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", leaving, true); };
  }, [snapshot?.dirty]);

  return { access, snapshot, owner, error, retry: () => setAttempt((n) => n + 1), change, ui, alternatives, restore };
}
