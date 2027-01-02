"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { offers, usd } from "@/lib/commercialOffers";

import { registrationPath as path, useChallengeWindow } from "./useChallengeWindow";

const offer = offers.challenge;
const field = "block mt-1 w-full rounded-lg border border-slate-400 bg-white p-3 text-base font-normal";
export default function Registration() {
  const { registration } = useChallengeWindow();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !registration) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      // The random tab secret never enters a URL or Stripe metadata. Reuse it
      // across a dropped response without giving other visitors the session.
      let attempt = sessionStorage.getItem("six-week-attempt");
      if (!attempt) {
        attempt = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,"0")).join("");
        sessionStorage.setItem("six-week-attempt",attempt);
      }
      const response = await fetch(path, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fields.get("name"), email: fields.get("email"), consent: fields.has("consent"),
          code: offer.code, attempt,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Please try again or contact Coach Mike.");
        return;
      }
      if (typeof result.url !== "string" || new URL(result.url).origin !== "https://checkout.stripe.com")
        throw Error("Invalid payment destination.");
      window.location.assign(result.url);
    } catch {
      setError("We couldn’t open Stripe Checkout. Allow session storage and try again.");
    } finally {
      setPending(false);
    }
  }
  if (!registration) return <p role="status">Checking registration availability…</p>;
  return (
    <form method="post" onSubmit={submit} className="grid gap-4 text-slate-950" aria-label="Six-week registration">
      <div>
        <h2 className="text-2xl font-bold leading-tight tracking-tight">Start Your Six-Week Transformation</h2>
        <p className="mt-2 text-pretty text-slate-700">Six weeks of training, nutrition and education with Elite Pocket PT.</p>
      </div>
      <div>
        <p className="text-sm text-slate-600">
          <strong className="text-xl tracking-tight text-slate-950 sm:text-2xl">{usd(offer.promotionCents)} USD</strong> — <s>{usd(offer.standardCents)}</s> — <span className="font-bold whitespace-nowrap text-[#1157D8]">50% off</span>
        </p>
        <p className="mt-1 text-sm text-slate-700">Pay once. No recurring payments.</p>
      </div>
      <div>
        <h3 className="font-bold">How it works</h3>
        <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm leading-5 text-slate-700 marker:font-semibold">
          <li>Complete your registration and payment.</li>
          <li>Download the app and set up your account.</li>
          <li>Start your transformation within seven days.</li>
        </ol>
      </div>
      <label className="font-semibold">Full name
        <input className={field} name="name" required minLength={2} maxLength={100} autoComplete="name" />
      </label>
      <label className="font-semibold">Email address
        <input className={field} name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label className="flex items-start gap-2 text-sm leading-5">
        <input className="mt-0.5 size-4 shrink-0" type="checkbox" required name="consent" />
        <span>I agree to the <Link className="font-semibold text-[#1157D8] underline underline-offset-2" href="/terms#six-week-transformation" target="_blank" rel="noopener">purchase terms</Link>.</span>
      </label>
      {error && <p role="alert">{error}</p>}
      <button data-control="stripe" type="submit" disabled={pending} className="rounded-full bg-[#1157D8] px-2 py-3 text-sm font-bold text-white max-[360px]:tracking-tight min-[375px]:text-base">
        {pending ? "Submitting…" : `Start My Transformation — ${usd(offer.promotionCents)}`}
      </button>
      <p className="-mt-2 text-center text-sm text-balance text-slate-600">Secure payment. Six weeks of full access.</p>
    </form>
  );
}
