"use client";
import { useEffect, useMemo, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import { coachingStore } from "./draftStore";

export function useCoachingState<T>(owner: string, area: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  // The owner and area are the identity; never replace restored state on a render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const store = useMemo(() => coachingStore(owner, area, initial), [owner, area]);
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  return [state, store.set];
}

export function useCoachingScroll(owner: string, area: string, ready: boolean) {
  const store = useMemo(() => coachingStore(owner, `scroll:${area}`, 0), [owner, area]);
  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => window.scrollTo(0, store.get()));
    const save = () => store.set(window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", save); };
  }, [store, ready]);
}
