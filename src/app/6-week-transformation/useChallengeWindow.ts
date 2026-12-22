"use client";
import { useEffect, useState } from "react";
import { displayRevision, offers } from "@/lib/commercialOffers";
import type { Availability } from "@/lib/resolveCommercialAction";

export const registrationPath = "/api/transformation/registration";
const offer = offers.challenge;
type WindowState = { registration: boolean; challenge?: Availability["challenge"] };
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
      if (Date.now() >= offer.closesAt) return setState(closed);
      const request = new AbortController();
      active = request;
      const options = { cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(6000)]) } as const;
      try {
        const [registration, checkout] = await Promise.all([
          fetch(registrationPath, options), fetch("/api/commercial/checkout", options),
        ]);
        const info = registration.ok && await registration.json();
        const flags = checkout.ok && await checkout.json();
        const now = Date.now();
        if (request.signal.aborted) return;
        if (info.registration !== true || info.deadline !== offer.closesAt || info.code !== offer.code ||
            info.checkout !== false || now >= offer.closesAt) throw Error();
        const expiresAt = Math.min(now + 30000, offer.closesAt);
        setState({ registration: true, challenge: flags.challenge === true ? {
          ownerApproved: true, enrolmentOpen: true, seatsAvailable: true, revision: displayRevision,
          verifiedAt: now, expiresAt, opensAt: now, closesAt: offer.closesAt, currency: "USD",
          amountCents: offer.promotionCents, accessStartsOn: offer.startsOn, accessEndsOn: offer.endsOn,
        } : undefined });
        window.clearTimeout(expiry);
        expiry = window.setTimeout(() => setState(closed), expiresAt - now);
      } catch {
        if (!request.signal.aborted) setState(closed);
      }
      if (!request.signal.aborted && Date.now() < offer.closesAt) timer = window.setTimeout(check, 20000);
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
