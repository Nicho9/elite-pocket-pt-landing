"use client";

import { Suspense, useEffect, useState } from "react";
import PrivateRouteAnalytics from "./PrivateRouteAnalytics";
import { usePathname, useSearchParams } from "next/navigation";
import {
  readAcquisitionCandidate,
  type AcquisitionCandidate,
} from "../../lib/marketing/browserCapture";

import { pages, webinar, type Page } from "../../lib/marketing/behaviour";
import { landingQuery, pricingEntry } from "../../lib/marketing/landing";
import { publicPages, type Region } from "../../lib/marketing/dailyCounts";
import { PUBLIC_PATHS } from "../../lib/marketing/consent";

const pending: AcquisitionCandidate[] = [];
let lastAcquisitionUrl = "";
let initialAcquisitionObserved = false;
let revision = 0;
let touch: string | null = null;

function MarketingCaptureInner({
  acquisitionEnabled
}: {
  acquisitionEnabled: boolean
}) {
  const pathname = usePathname();
  const [publicPage, setPublicPage] = useState<string | null>(null);
  const search = useSearchParams().toString();

  useEffect(() => {
    if (pathname === "/" && /^#pricing[?&]/.test(location.hash)) {
      document.getElementById("pricing")?.scrollIntoView({ block: "start" });
    }
    let active = true;
    let optedIn = false;
    let submitting = false;
    const cancel = new AbortController();
    let stop: ((withdrawn: boolean) => void) | undefined;
    let newlyConsented = false;

    let mode: Region | "individual" | undefined;
    async function startBehaviour(region?: Region) {
      if (!Object.hasOwn(pages, pathname) || (region && !publicPages.some(path => path === pathname))) return;
      const next = region ?? "individual";
      if (mode !== next) {
        stop?.(true);
        stop = undefined;
        mode = next;
      }
      if (stop) return;
      const started = revision;
      const { observeWebsite } = await import("../../lib/marketing/observeWebsite");
      if (!active || mode !== next || (!region && !optedIn) || started !== revision || stop || location.pathname !== pathname) return;
      stop = observeWebsite(pathname as Page, region ? null : touch, !newlyConsented, region);
    }
    function observeNavigation() {
      if (!active || !optedIn) return;
      const currentUrl =
        window.location.pathname + window.location.search +
        (pricingEntry(new URL(location.href)) && location.hash.length > 8
          ? landingQuery(new URL(location.href)).toString() : "");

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
            (!initialAcquisitionObserved || next.linkCode || next.utm || next.advertising?.adId || next.advertising?.fbclid)
          ) {
            // A hard navigation between EPPT pages can generate an anonymous referral.
            // Keep the original acquisition for the website funnel without changing the touch RPC.
            const internal = document.referrer.startsWith(location.origin + "/") && !next.utm
              && !next.linkCode && !Object.values(next.advertising ?? {}).some(Boolean);
            touch = internal ? null : next.eventKey;
            pending.push(next);
          }

          initialAcquisitionObserved = true;
        }
      }

      void capture();
    }

    const waiting = new Set<() => void>();
    function beforeWebinar(event: Event) {
      if (!optedIn || !acquisitionEnabled || !pending.length) return;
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

      const started = revision;
      submitting = true;
      try {
        while (active && optedIn && started === revision && pending.length) {
          const current = pending[0];
          const renewal = await fetch("/api/marketing/consent", {
            method: "POST",
            headers: {
              "x-marketing-consent": "renew"
            },
            cache: "no-store",
            signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(5000)])
          });

          if (!renewal.ok || !active || started !== revision || current !== pending[0]) return;

          const response = await fetch("/api/marketing/touch", {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify(current),
            cache: "no-store",
            signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(5000)])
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
        if (active && optedIn && started !== revision) void capture();
      }
    }

    let check = 0;
    async function refreshConsent() {
      const requested = ++check;
      try {
        const response = await fetch("/api/marketing/status", {
          referrerPolicy: "no-referrer",
          cache: "no-store",
          signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(5000)])
        });

        if (!response.ok) throw new Error();

        const status = await response.json();
        if (!active || requested !== check) return;
        // Aggregate public page counts never grant access to the individual collector.
        setPublicPage(status.publicPageviews === true ? pathname : null);
        optedIn = acquisitionEnabled && status.consent === "accepted";
        if (optedIn) {
          observeNavigation();
          if (status.behaviour === true && (!status.webinarOnly || pathname === webinar)) void startBehaviour().catch(() => {});
          else { stop?.(true); stop = undefined; }
        } else if (status.consent === "undecided" && status.publicPageviews === true &&
            (status.dailyRegion === "AE" || status.dailyRegion === "GB") &&
            !("globalPrivacyControl" in navigator && navigator.globalPrivacyControl) && navigator.doNotTrack !== "1") {
          if (mode !== status.dailyRegion) clearPending();
          void startBehaviour(status.dailyRegion).catch(() => {});
        } else {
          clearPending();
        }
        if (status.withdrawalPending === true) {
          await fetch("/api/marketing/consent", {
            method: "POST",
            headers: { "x-marketing-consent": "declined" },
            cache: "no-store",
            signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(5000)])
          });
        }
      } catch {
        if (active && requested === check) {
          setPublicPage(null);
          clearPending();
        }
      }
    }

    function recordStoreClick(event: MouseEvent) {
      if (!optedIn || !acquisitionEnabled || !event.isTrusted) return;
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

    function clearPending() {
      stop?.(true);
      stop = undefined;
      mode = undefined;
      touch = null;
      revision++;
      optedIn = false;
      pending.length = 0;
      lastAcquisitionUrl = "";
      initialAcquisitionObserved = false;
    }

    function changedConsent() {
      newlyConsented = true;
      clearPending();
      void refreshConsent();
    }

    function otherTab(event: StorageEvent) {
      if (event.key === "eppt-marketing-consent-revision") changedConsent();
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
    window.addEventListener("hashchange", observeNavigation);

    document.addEventListener("click", recordStoreClick);

    void refreshConsent();

    window.addEventListener("online", refreshConsent);
    window.addEventListener("eppt-webinar-ready", beforeWebinar);
    window.addEventListener("focus", refreshConsent);

    window.addEventListener("storage", otherTab);

    window.addEventListener(
      "eppt-marketing-consent",
      changedConsent
    );

    return () => {
      active = false;
      stop?.(false);
      window.removeEventListener("hashchange", observeNavigation);
      cancel.abort();
      window.removeEventListener("storage", otherTab);
      if (window.history.pushState === pushState) {
        window.history.pushState = originalPushState;
      }

      if (window.history.replaceState === replaceState) {
        window.history.replaceState = originalReplaceState;
      }

      window.removeEventListener("popstate", observeNavigation);

      document.removeEventListener("click", recordStoreClick);

      window.removeEventListener("eppt-webinar-ready", beforeWebinar);
      window.removeEventListener("online", refreshConsent);
      window.removeEventListener("focus", refreshConsent);
      window.removeEventListener(
        "eppt-marketing-consent",
        changedConsent
      );
    };
  }, [pathname, search, acquisitionEnabled]);

  return publicPage === pathname ? <PrivateRouteAnalytics path={pathname} /> : null;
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
