"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Checkout } from "@/app/_components/ManualCheckout";
import { offers, usd } from "@/lib/commercialOffers";

import { registrationPath as path, useChallengeWindow } from "./useChallengeWindow";
import ChallengeDates from "./ChallengeDates";

const offer = offers.challenge;
const closes = offer.closesAt;
const field = "block mt-1 w-full rounded-lg border border-slate-400 bg-white p-3 text-base font-normal";
export default function Registration() {
  const { registration, challenge } = useChallengeWindow();
  const [blocked, setBlocked] = useState(false);
  const open = registration && !blocked;
  const payments = Boolean(challenge);
  const [pending, setPending] = useState(false);
  const [received, setReceived] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !open || Date.now() >= closes) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await fetch(path, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fields.get("name"), email: fields.get("email"), consent: fields.has("consent"), code: offer.code,
        }),
      });
      const result = await response.json();
      if (response.status === 410 || response.status === 409) setBlocked(true);
      if (!response.ok || result.received !== true || result.checkout !== false ||
          result.currency !== "USD" || result.code !== offer.code || result.standardCents !== offer.standardCents ||
          result.promotionalCents !== offer.promotionCents) {
        setError(result.error || "Registration is unavailable.");
        return;
      }
      setReceived(String(fields.get("email")).trim().toLowerCase());
    } catch {
      setError("We couldn’t confirm your registration. Please try again later.");
    } finally {
      setPending(false);
    }
  }
  if (!open) return <div className="grid gap-4">
    <h2 className="text-xl font-bold">Enrolment closed</h2>
    <ChallengeDates />
    <p>Standard price {usd(offer.standardCents)} USD once. {offer.code} promotional price {usd(offer.promotionCents)}. Payment is closed.</p>
    <Link href="/vip-webinars" className="font-bold text-[#1157d8] underline">Explore Free Webinars</Link>
  </div>;
  if (received) return <>
    <p role="status" className="font-semibold">Registration received. No payment has been taken.</p>
    {payments ? <Checkout offer="challenge" registrationEmail={received} /> :
      <p>Payment is closed. You haven’t been enrolled or subscribed to a newsletter.</p>}
  </>;
  return (
    <form method="post" onSubmit={submit} className="grid gap-4 text-slate-950" aria-label="Six-week registration">
      <h2 className="text-xl font-bold">{payments ? "Challenge registration" : "Register your interest for free"}</h2>
      <ChallengeDates />
      <div>
        <p className="text-sm font-semibold text-slate-600">Standard price <s>{usd(offer.standardCents)}</s> · {offer.code} applied</p>
        <p className="mt-1 text-3xl font-bold tracking-tight">{usd(offer.promotionCents)} <span className="text-base">USD once</span></p>
        <p className="mt-1 text-sm text-slate-700">{offer.deadline} {payments ? "Start a new checkout by 23:28 Dubai time. Coach Mike manages onboarding and access manually. No automatic renewal." : "Payment and enrolment are closed."}</p>
      </div>
      <label className="font-semibold">Full name
        <input className={field} name="name" required minLength={2} maxLength={100} autoComplete="name" />
      </label>
      <label className="font-semibold">Email
        <input className={field} name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label><input type="checkbox" required name="consent" /> I agree to Elite Pocket PT using my name and email for this registration and any purchase I choose to make. This does not sign me up for the newsletter.</label>
      <Link className="underline" href="/privacy">Privacy policy</Link>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={pending} className="rounded-full bg-[#1157D8] p-3 font-bold text-white">
        {pending ? "Submitting…" : payments ? offer.action : "Register interest"}
      </button>
    </form>
  );
}
