"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PUBLIC_PATHS } from "../../lib/marketing/consent";

export default function MarketingConsent() {
  const pathname = usePathname();
  if (pathname !== "/privacy" && !PUBLIC_PATHS.has(pathname)) return null;
  return <PrivacyPreferences key={pathname} />;
}

function PrivacyPreferences() {
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [behaviourEnabled, setBehaviourEnabled] = useState(false);
  const [webinarOnly, setWebinarOnly] = useState(false);
  const [behaviour, setBehaviour] = useState(false);
  const [share, setShare] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;

    let active = true;

    fetch("/api/marketing/status?preferences=1", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        const available = data.enabled !== false || data.consent === "accepted";
        if (!available) setError("Optional measurement is disabled.");

        setBehaviourEnabled(data.behaviourEnabled === true);
        setWebinarOnly(data.webinarOnly === true);
        setBehaviour(data.behaviour === true);
        setShare(data.sharing === true);
        setLoaded(available);
      })
      .catch(() => {
        if (active) setError("Unable to load your choices. Please try again.");
      });

    function otherTab(event: StorageEvent) {
      if (event.key === "eppt-marketing-consent-revision") setOpen(false);
    }
    window.addEventListener("storage", otherTab);
    return () => {
      active = false;
      window.removeEventListener("storage", otherTab);
    };
  }, [open]);

  async function choose(choice: "accepted" | "declined") {
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/marketing/consent", {
        method: "POST",
        headers: {
          "x-marketing-consent": choice,
          ...(choice === "accepted" && behaviour ? { "x-website-behaviour": webinarOnly ? "webinar-v1" : "v1" } : {}),
          ...(choice === "accepted" && share ? { "x-meta-measurement": "meta-ads-v1" } : {}),
        },
        cache: "no-store",
      });

      if (!response.ok) throw new Error();

      try {
        localStorage.setItem(
          "eppt-marketing-consent-revision",
          crypto.randomUUID()
        );
      } catch {
        // Storage may be unavailable in restricted browsers.
      }

      window.dispatchEvent(
        new Event("eppt-marketing-consent")
      );

      if (choice === "declined") { setShare(false); setBehaviour(false); }
      setOpen(false);
    } catch {
      setError("Unable to save your preference. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-private-controls className="w-full bg-[#F5F7FB] px-4 text-center text-slate-700">
      <span className="text-xs">We use anonymous page and interaction counts to improve the site where permitted. </span>
      <button
        type="button"
        aria-expanded={open}
        disabled={busy}
        onClick={() => { setLoaded(false); setError(""); setOpen(!open); }}
        className="min-h-11 text-sm underline underline-offset-4 hover:text-blue-700"
      >
        Privacy preferences
      </button>
      {open && !loaded && <p role="status" className="pb-3 text-sm">{error || "Loading preferences…"}</p>}
      {open && loaded && (
        <section
          aria-label="Marketing privacy preferences"
          className="mx-auto mb-4 w-full max-w-lg rounded-xl bg-slate-950 p-5 text-left text-white"
        >
          <h2 className="text-lg font-semibold">
            Your privacy preferences
          </h2>

          <p className="mt-2 text-sm text-slate-300">
            We use public page totals and, where permitted, anonymous counts of clicks, scrolling, video views
            and steps towards signup or checkout to improve the site. Choose <strong>Decline optional</strong> to stop
            these counts and optional tracking in this browser. Choose <strong>Allow attribution</strong> to let
            EPPT use a browser cookie and campaign IDs to connect ads to registrations and purchases.
            The options below are separate. You can change your choices at any time.
          </p>

          {behaviourEnabled && <label className="mt-3 flex items-start gap-3 text-sm text-slate-200">
            <input type="checkbox" checked={behaviour} disabled={busy}
              onChange={event => setBehaviour(event.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
            {webinarOnly ? "Allow EPPT to measure activity in the Post-Workout Nutrition Masterclass for 30 days."
              : "Allow EPPT to link website visits, sections, clicks, video and quiz activity to verified outcomes for 30 days."}
            {" "}Admins can see your webinar
            activity and quiz scores alongside your registration or member account. No answers, diary content
            or recordings. This activity stays with EPPT.
          </label>}

          <label className="mt-3 flex items-start gap-3 text-sm text-slate-200">
            <input type="checkbox" checked={share} disabled={busy}
              onChange={(event) => setShare(event.target.checked)}
              className="mt-1 h-4 w-4 shrink-0" />
            Also allow Meta ad measurement for this browser for up to 30 days.
            We share the ad click ID, browser type, time and type of signup,
            application or purchase, including purchase amount and currency.
            We never send your contact details, answers or diary.
          </label>

          <Link href="/privacy" className="mt-2 inline-block text-sm underline">
            Privacy policy
          </Link>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => choose("declined")}
              className="rounded-lg border border-slate-400 px-3 py-3 text-sm font-semibold"
            >
              Decline optional
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => choose("accepted")}
              className="rounded-lg border border-slate-400 px-3 py-3 text-sm font-semibold"
            >
              Allow attribution
            </button>
          </div>

          <button type="button" disabled={busy} onClick={() => setOpen(false)} className="mt-3 text-sm underline">
            Close
          </button>
          {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
        </section>
      )}
    </div>
  );
}
