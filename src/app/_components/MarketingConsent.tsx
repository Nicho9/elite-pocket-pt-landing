"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PUBLIC_PATHS } from "../../lib/marketing/consent";

export default function MarketingConsent() {
  const pathname = usePathname();
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [behaviourEnabled, setBehaviourEnabled] = useState(false);
  const [webinarOnly, setWebinarOnly] = useState(false);
  const [behaviour, setBehaviour] = useState(false);
  const [share, setShare] = useState(false);
  const [error, setError] = useState("");

  const eligible = pathname === "/privacy" || PUBLIC_PATHS.has(pathname);

  useEffect(() => {
    if (!eligible) return;

    let active = true;

    fetch("/api/marketing/status?preferences=1", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        const value = data.consent === "accepted"
          || data.consent === "declined"
          ? data.consent
          : "undecided";

        setBehaviourEnabled(data.behaviourEnabled === true);
        setWebinarOnly(data.webinarOnly === true);
        setBehaviour(data.behaviour === true);
        setShare(data.sharing === true);
        setOpen(value === "undecided" && data.enabled !== false);
        setLoaded(data.enabled !== false || value === "accepted");
      })
      .catch(() => {
        if (active) setLoaded(false);
      });

    return () => { active = false; };
  }, [eligible]);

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

  if (!eligible || !loaded) return null;

  if (!open) {
    return (
      <button
        type="button"
        data-private-controls onClick={() => setOpen(true)}
        className="mx-auto my-6 rounded-lg bg-slate-900 px-5 py-3 text-sm text-white"
      >
        Privacy preferences
      </button>
    );
  }

  return (
    <section
      data-private-controls
      aria-label="Marketing privacy preferences"
      className={behaviourEnabled
        ? "fixed inset-x-3 bottom-3 z-[100] mx-auto max-h-[80dvh] max-w-lg overflow-auto rounded-xl border border-slate-700 bg-slate-950 p-5 text-white"
        : "mx-auto my-6 w-full max-w-lg rounded-xl border border-slate-700 bg-slate-950 p-5 text-white"}
    >
      <h2 className="text-lg font-semibold">
        Your privacy preferences
      </h2>

      <p className="mt-2 text-sm text-slate-300">
        With your permission, we use a browser cookie and campaign identifiers
        to understand which ads lead to registrations and purchases. You can
        decline and still use the site, or change your choice at any time.
      </p>

      {behaviourEnabled && <label className="mt-3 flex items-start gap-3 text-sm text-slate-200">
        <input type="checkbox" checked={behaviour} disabled={busy}
          onChange={event => setBehaviour(event.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
        {webinarOnly ? "Allow EPPT to measure activity in the Post-Workout Nutrition Masterclass for 30 days."
          : "Allow EPPT to measure website visits, sections, clicks, video and quiz activity and connect these to verified outcomes for 30 days."}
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
          Accept selected
        </button>
      </div>

      {loaded && (
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-3 text-sm underline"
        >
          Close
        </button>
      )}

      {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
    </section>
  );
}
