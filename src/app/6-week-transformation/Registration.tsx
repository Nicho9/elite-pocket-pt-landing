"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { offers, usd } from "@/lib/commercialOffers";

import { registrationPath as path, useChallengeWindow } from "./useChallengeWindow";
import ChallengeDates from "./ChallengeDates";
import { addCalendarDays } from "@/lib/transformationDates";

const offer = offers.challenge;
const field = "block mt-1 w-full rounded-lg border border-slate-400 bg-white p-3 text-base font-normal";
export default function Registration() {
  const { registration, min, max } = useChallengeWindow();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [startDate, setStartDate] = useState("");
  const selected = min && max && startDate>=min && startDate<=max;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !registration || !selected) return;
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
          code: offer.code, startOn: startDate, attempt,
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
  if (!registration) return <div className="grid gap-4">
    <h2 className="text-xl font-bold">Coming soon</h2>
    <ChallengeDates />
    <p>Standard price {usd(offer.standardCents)} USD once. {offer.code} promotional price {usd(offer.promotionCents)}. Payment is closed.</p>
    <Link href="/vip-webinars" className="font-bold text-[#1157d8] underline">Explore Webinars</Link>
  </div>;
  return (
    <form method="post" onSubmit={submit} className="grid gap-4 text-slate-950" aria-label="Six-week registration">
      <h2 className="text-xl font-bold">Challenge registration</h2>
      <ChallengeDates />
      <div>
        <p className="text-sm font-semibold text-slate-600">Standard price <s>{usd(offer.standardCents)}</s> · {offer.code} applied</p>
        <p className="mt-1 text-3xl font-bold tracking-tight">{usd(offer.promotionCents)} <span className="text-base">USD once</span></p>
        <p className="mt-1 text-sm text-slate-700">No app account needed to pay. Coach Mike will arrange access manually. No automatic renewal.</p>
      </div>
      <label className="font-semibold">Full name
        <input className={field} name="name" required minLength={2} maxLength={100} autoComplete="name" />
      </label>
      <label className="font-semibold">Email
        <input className={field} name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label className="font-semibold">Choose your start date (Dubai time)
        <input className={field} name="startDate" type="date" required min={min} max={max}
          value={startDate} onChange={event => setStartDate(event.target.value)} />
      </label>
      {selected && <p role="status" className="text-sm text-slate-700">Your 42 days run from {startDate} to {addCalendarDays(startDate,41)} inclusive.</p>}
      <label><input type="checkbox" required name="consent" /> I agree to pay $99.50 USD once and to Elite Pocket PT using my details for this purchase. This does not sign me up for the newsletter.</label>
      <Link className="underline" href="/privacy">Privacy policy</Link>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={pending || !selected} className="rounded-full bg-[#1157D8] p-3 font-bold text-white">
        {pending ? "Submitting…" : "Continue to Stripe"}
      </button>
    </form>
  );
}
