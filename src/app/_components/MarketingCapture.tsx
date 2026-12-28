"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  readAcquisitionCandidate,
  type AcquisitionCandidate,
} from "../../lib/marketing/browserCapture";

const PUBLIC_PATHS = new Set([
  "/",
  "/newsletter",
  "/48-hour-analysis",
  "/consultations",
  "/vip-webinars",
  "/vip-webinars/post-workout-nutrition",
  "/vip-webinars/post-workout-nutrition/register",
  "/elite-band",
  "/how-to",
]);

const pending: AcquisitionCandidate[] = [];
let lastAcquisitionUrl = "";
let initialAcquisitionObserved = false;
let submitting = false;

function MarketingCaptureInner({
  acquisitionEnabled
}: {
  acquisitionEnabled: boolean
}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    function observeNavigation() {
      const currentUrl =
        window.location.pathname + window.location.search;

      if (currentUrl !== lastAcquisitionUrl) {
        lastAcquisitionUrl = currentUrl;

        if (
          acquisitionEnabled &&
          PUBLIC_PATHS.has(window.location.pathname)
        ) {
          const next = readAcquisitionCandidate();

          if (
            next &&
            pending.length < 50 &&
            (!initialAcquisitionObserved || next.linkCode || next.utm)
          ) {
            pending.push(next);
          }

          initialAcquisitionObserved = true;
        }
      }

      void capture();
    }

    const waiting = new Set<() => void>();
    function beforeWebinar(event: Event) {
      if (!acquisitionEnabled || !pending.length) return;
      const finish = (event as CustomEvent<() => void>).detail;
      if (typeof finish !== "function") return;
      event.preventDefault();
      waiting.add(finish);
      void capture();
    }

    async function capture() {
      if (!acquisitionEnabled || submitting) return;
      if (!pending.length) return;
      if (!PUBLIC_PATHS.has(window.location.pathname)) return;

      submitting = true;

      try {
        while (pending.length) {
          const status = await fetch("/api/marketing/status", {
            cache: "no-store",
            signal: AbortSignal.timeout(5000)
          });

          if (!status.ok) return;

          const preference = await status.json();

          if (preference.consent === "declined") {
            pending.length = 0;
            return;
          }

          const renewal = await fetch("/api/marketing/consent", {
            method: "POST",
            headers: {
              "x-marketing-consent": preference.consent === "accepted"
                ? "renew" : "automatic"
            },
            cache: "no-store",
            signal: AbortSignal.timeout(5000)
          });

          if (!renewal.ok) return;

          const current = pending[0];

          const response = await fetch("/api/marketing/touch", {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify(current),
            cache: "no-store",
            signal: AbortSignal.timeout(5000)
          });

          if (!response.ok) return;

          const result = await response.json();

          if (typeof result.recorded !== "boolean") return;

          if (pending[0] === current) pending.shift();
        }
      } catch {
        // Never interrupt normal website navigation.
      } finally {
        submitting = false;
        waiting.forEach(resolve => resolve());
        waiting.clear();
      }
    }

    async function recoverWithdrawal() {
      try {
        const response = await fetch("/api/marketing/status", {
          cache: "no-store",
          signal: AbortSignal.timeout(5000)
        });

        if (!response.ok) return;

        const status = await response.json();

        if (status.withdrawalPending === true) {
          await fetch("/api/marketing/consent", {
            method: "POST",
            headers: { "x-marketing-consent": "declined" },
            cache: "no-store",
            signal: AbortSignal.timeout(5000)
          });
        }
      } catch {
        // Retain pending withdrawal for the next recovery attempt.
      }
    }

    function recordStoreClick(event: MouseEvent) {
      if (!acquisitionEnabled || !event.isTrusted) return;
      if (!PUBLIC_PATHS.has(window.location.pathname)) return;
      if (!(event.target instanceof Element)) return;

      const link = event.target.closest("a[href]");

      if (!(link instanceof HTMLAnchorElement)) return;

      try {
        const url = new URL(link.href);
        let store: "apple" | "google" | null = null;

        if (
          url.protocol === "https:" &&
          url.hostname === "apps.apple.com" &&
          (
            url.pathname.replace(/[/]$/, "").endsWith("/id6761879840") ||
            (
              url.pathname === "/redeem" &&
              url.searchParams.get("id") === "6761879840"
            )
          )
        ) {
          store = "apple";
        }

        if (
          url.protocol === "https:" &&
          url.hostname === "play.google.com" &&
          url.pathname === "/store/apps/details" &&
          url.searchParams.get("id") === "com.elitepocketpt.app"
        ) {
          store = "google";
        }

        if (!store) return;

        void fetch("/api/marketing/touch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventKey: crypto.randomUUID(),
            store
          }),
          keepalive: true,
          cache: "no-store"
        }).catch(() => {
          // Measurement must never interrupt navigation.
        });
      } catch {
        // Invalid or unsupported destination.
      }
    }

    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;

    const pushState: History["pushState"] = function (...args) {
      originalPushState.apply(window.history, args);
      observeNavigation();
    };

    const replaceState: History["replaceState"] = function (...args) {
      originalReplaceState.apply(window.history, args);
      observeNavigation();
    };

    window.history.pushState = pushState;
    window.history.replaceState = replaceState;

    window.addEventListener("popstate", observeNavigation);

    observeNavigation();

    document.addEventListener("click", recordStoreClick);

    void recoverWithdrawal();

    window.addEventListener("online", recoverWithdrawal);
    window.addEventListener("eppt-webinar-ready", beforeWebinar);
    window.addEventListener("focus", recoverWithdrawal);

    if (acquisitionEnabled) void capture();

    window.addEventListener(
      "eppt-marketing-consent",
      capture
    );

    return () => {
      if (window.history.pushState === pushState) {
        window.history.pushState = originalPushState;
      }

      if (window.history.replaceState === replaceState) {
        window.history.replaceState = originalReplaceState;
      }

      window.removeEventListener("popstate", observeNavigation);

      document.removeEventListener("click", recordStoreClick);

      window.removeEventListener("eppt-webinar-ready", beforeWebinar);
      window.removeEventListener("online", recoverWithdrawal);
      window.removeEventListener("focus", recoverWithdrawal);
      window.removeEventListener(
        "eppt-marketing-consent",
        capture
      );
    };
  }, [pathname, search, acquisitionEnabled]);

  return null;
}

export default function MarketingCapture({
  acquisitionEnabled
}: {
  acquisitionEnabled: boolean
}) {
  return (
    <Suspense fallback={null}>
      <MarketingCaptureInner
        acquisitionEnabled={acquisitionEnabled}
      />
    </Suspense>
  );
}
