"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { emptyNewsletter, openNewsletterSession, type NewsletterDraftSession, type NewsletterFields } from "../../../../lib/newsletterDraftStore";
import { NewsletterSaver, validNewsletter } from "../../../../lib/newsletterSaver";
import { createBrowserSupabaseClient } from "../../../../lib/supabaseClient";
const empty = emptyNewsletter();
const noSubscribe = () => () => { };
const noSnapshot = () => null;
const savers = new WeakMap<NewsletterDraftSession, NewsletterSaver>();
function saverFor(session: NewsletterDraftSession) {
  let saver = savers.get(session);
  if (!saver) {
    saver = new NewsletterSaver(session, async (url, init) => {
      const { data, error } = await createBrowserSupabaseClient().auth.getSession();
      if (error || !data.session || data.session.user.id !== session.owner) throw new Error("Sign in to the same administrator account before saving.");
      return fetch(url, { ...init, headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" } });
    });
    savers.set(session, saver);
  }
  return saver;
}
export function useNewsletterDraft(draftKey: string) {
  const [session, setSession] = useState<NewsletterDraftSession | null>(null);
  const current = useRef<NewsletterDraftSession | null>(null);
  const open = useCallback((owner: string) => {
    if (!current.current || current.current.owner !== owner || current.current.draftKey !== draftKey) current.current = openNewsletterSession(owner, draftKey);
    setSession(current.current);
    return current.current;
  }, [draftKey]);
  const state = useSyncExternalStore(session?.subscribe ?? noSubscribe, session?.getSnapshot ?? noSnapshot, noSnapshot);
  const setField = <K extends keyof NewsletterFields>(key: K, value: NewsletterFields[K]) => session?.setField(key, value);
  const save = useCallback(() => {
    if (!session) return Promise.reject(new Error("Wait for the editor to load."));
    return saverFor(session).save();
  }, [session]);
  useEffect(() => {
    if (!session) return;
    let timer: ReturnType<typeof setTimeout>;
    let lastRevision = -1;
    const autosave = (immediate = false) => {
      const s = session.getSnapshot();
      if (!s.dirty || s.saving || s.conflict || !s.record.known || (s.record.server && s.record.server.status !== "draft") || !validNewsletter(s.record.fields)) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) { session.flushLocal(); return; }
      void saverFor(session).save(immediate).catch(() => { /* State exposes a retry action. */ });
    };
    const schedule = () => {
      const s = session.getSnapshot();
      if (lastRevision === s.record.revision) return;
      lastRevision = s.record.revision;
      clearTimeout(timer);
      timer = setTimeout(() => autosave(), 1000);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      session.flushLocal();
      if (session.getSnapshot().dirty || session.getSnapshot().saving) { event.preventDefault(); event.returnValue = ""; }
    };
    const hidden = () => { if (document.visibilityState === "hidden") { session.flushLocal(); autosave(true); } };
    const pagehide = () => { session.flushLocal(); autosave(true); };
    const online = () => autosave();
    const storage = (event: StorageEvent) => { if (event.key?.startsWith("elite:newsletter:v1:")) session.refreshCopies(); };
    const unsubscribe = session.subscribe(schedule);
    schedule();
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("pagehide", pagehide);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("storage", storage);
    return () => {
      clearTimeout(timer); unsubscribe(); session.flushLocal();
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("pagehide", pagehide);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("storage", storage);
    };
  }, [session]);
  return { open, session, state, fields: state?.record.fields ?? empty, setField, save };
}
