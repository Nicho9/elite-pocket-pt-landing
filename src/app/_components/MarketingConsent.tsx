"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MarketingConsent as Consent } from "../../lib/marketing/consent";

const PUBLIC_PATHS = new Set([
  "/privacy",
]);

export default function MarketingConsent() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<Consent>("undecided");
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const eligible = PUBLIC_PATHS.has(pathname);

  useEffect(() => {
    if (!eligible) return;

    let active = true;

    fetch("/api/marketing/status", { cache: "no-store" })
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

        setConsent(value);
        setOpen(value === "undecided");
        setLoaded(true);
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
        headers: { "x-marketing-consent": choice },
        cache: "no-store",
      });

      if (!response.ok) throw new Error();

      setConsent(choice);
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
        onClick={() => setOpen(true)}
        className="mx-auto my-6 rounded-lg bg-slate-900 px-5 py-3 text-sm text-white"
      >
        Privacy preferences
      </button>
    );
  }

  return (
    <section
      aria-label="Marketing privacy preferences"
      className="mx-auto my-6 w-full max-w-lg rounded-xl border border-slate-700 bg-slate-950 p-5 text-white"
    >
      <h2 className="text-lg font-semibold">
        Your privacy preferences
      </h2>

      <p className="mt-2 text-sm text-slate-300">
        Optional marketing tracking helps us understand how
        people discover Elite Pocket PT. You can decline and
        continue using our website and free resources.
      </p>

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
          Accept optional
        </button>
      </div>

      {consent !== "undecided" && (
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
