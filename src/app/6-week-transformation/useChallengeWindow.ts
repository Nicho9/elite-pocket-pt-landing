"use client";
import { useEffect, useState } from "react";
import { displayRevision, offers } from "@/lib/commercialOffers";
import type { Availability } from "@/lib/resolveCommercialAction";

export const registrationPath = "/api/transformation/registration";
const offer = offers.challenge;
type WindowState = { registration: boolean; min?: string; max?: string; challenge?: Availability["challenge"] };
const closed: WindowState = { registration: false };

// The registration service and payment switch are independent. Neither the URL
// nor a browser clock can open an otherwise closed registration or checkout.
export function useChallengeWindow(enabled = true) {
  const [state, setState] = useState<WindowState>(closed);
  useEffect(() => {
    if (!enabled) return;
    let timer = 0, expiry = 0;
    let active: AbortController | undefined;
    async function check() {
      window.clearTimeout(timer);
      active?.abort();
      const request = new AbortController();
      active = request;
      const options = { cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(6000)]) } as const;
      try {
        const response = await fetch(registrationPath, options);
        const info = response.ok && await response.json();
        const now = Date.now();
        if (request.signal.aborted) return;
        if (info.registration !== true || info.code !== offer.code || info.checkout !== true ||
            !/^\d{4}-\d{2}-\d{2}$/.test(info.min) || !/^\d{4}-\d{2}-\d{2}$/.test(info.max) ||
            info.max < info.min) throw Error();
        const expiresAt = now + 30000;
        setState({ registration: true, min: info.min, max: info.max, challenge: {
          ownerApproved: true, enrolmentOpen: true, seatsAvailable: true, revision: displayRevision,
          verifiedAt: now, expiresAt, opensAt: now, closesAt: expiresAt, currency: "USD",
          amountCents: offer.promotionCents, accessDays: offer.accessDays,
        } });
        window.clearTimeout(expiry);
        expiry = window.setTimeout(() => setState(closed), expiresAt - now);
      } catch {
        if (!request.signal.aborted) setState(closed);
      }
      if (!request.signal.aborted) timer = window.setTimeout(check, 20000);
    }
    const resume = () => { if (!document.hidden) void check(); };
    void check();
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      active?.abort();
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [enabled]);
  return state;
}
