"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { displayRevision, offers } from "@/lib/commercialOffers";
import type { RegistrationInfo } from "@/lib/commercial/registration";
import type { Availability } from "@/lib/resolveCommercialAction";

export const registrationPath = "/api/transformation/registration";
const offer = offers.challenge;
type WindowState = { registration: boolean; min?: string; max?: string; challenge?: Availability["challenge"] };
const checking: WindowState = { registration: false };
const ChallengeContext = createContext(checking);

function windowState(info: RegistrationInfo | null, now: number): WindowState {
  if (info?.registration !== true || info.code !== offer.code || info.checkout !== true ||
      !/^\d{4}-\d{2}-\d{2}$/.test(info.min) || !/^\d{4}-\d{2}-\d{2}$/.test(info.max) ||
      info.max < info.min) return checking;
  const expiresAt = now + 30000;
  return { registration: true, min: info.min, max: info.max, challenge: {
    ownerApproved: true, enrolmentOpen: true, seatsAvailable: true, revision: displayRevision,
    verifiedAt: now, expiresAt, opensAt: now, closesAt: expiresAt, currency: "USD",
    amountCents: offer.promotionCents, accessDays: offer.accessDays,
  } };
}

// The form and every offer on this page use one snapshot and one refresh loop.
export function ChallengeWindowProvider({ initial, verifiedAt, children }: {
  initial: RegistrationInfo | null; verifiedAt: number; children: ReactNode;
}) {
  const [state, setState] = useState(() => windowState(initial, verifiedAt));
  useEffect(() => {
    let timer = 0, expiry = 0;
    let active: AbortController | undefined;
    function schedule(next: WindowState) {
      window.clearTimeout(expiry);
      window.clearTimeout(timer);
      const remaining = Math.min(30000, (next.challenge?.expiresAt ?? 0) - Date.now());
      setState(remaining > 0 ? next : checking);
      if (remaining > 0) expiry = window.setTimeout(() => setState(checking), remaining);
      timer = window.setTimeout(check, remaining > 0 ? Math.max(0, remaining - 10000) : 20000);
    }
    async function check() {
      window.clearTimeout(timer);
      active?.abort();
      const request = new AbortController();
      active = request;
      try {
        const response = await fetch(registrationPath, {
          cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(6000)]),
        });
        const info = response.ok ? await response.json() : null;
        if (request.signal.aborted) return;
        if (response.ok || response.status === 410) schedule(windowState(info, Date.now()));
        else timer = window.setTimeout(check, 5000);
      } catch {
        // A failed refresh cannot extend an existing approval past its expiry.
        if (!request.signal.aborted) timer = window.setTimeout(check, 5000);
      }
    }
    const resume = () => { if (!document.hidden) void check(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    const seed = windowState(initial, verifiedAt);
    schedule(seed);
    if (!seed.challenge || seed.challenge.expiresAt <= Date.now()) void check();
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", resume);
    return () => {
      active?.abort();
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [initial, verifiedAt]);
  return <ChallengeContext.Provider value={state}>{children}</ChallengeContext.Provider>;
}

export function useChallengeWindow() {
  return useContext(ChallengeContext);
}
