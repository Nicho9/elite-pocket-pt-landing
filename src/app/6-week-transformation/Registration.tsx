"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { offers, usd } from "@/lib/commercialOffers";

const path = "/api/transformation/registration";
const closes = Date.parse("2027-01-01T00:00:00+04:00");
const field = "block mt-1 w-full rounded-lg border border-slate-400 bg-white p-3 text-base font-normal";
export default function Registration() {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [received, setReceived] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (Date.now() >= closes) return;
    const controller = new AbortController();
    let timer: number | undefined;
    void (async () => {
      try {
        const response = await fetch(path, { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const info = await response.json();
        const time = closes - Date.now();
        if (controller.signal.aborted || time <= 0 || info.deadline !== closes ||
          info.registration !== true || info.checkout !== false) return;
        setOpen(true);
        if (time <= 2147483647) timer = window.setTimeout(() => setOpen(false), time);
      } catch { /* The initial view is closed. */ }
    })();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);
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
          name: fields.get("name"), email: fields.get("email"), consent: fields.has("consent"), code: "FIRST50",
        }),
      });
      const result = await response.json();
      if (response.status === 410 || response.status === 409) setOpen(false);
      if (!response.ok || result.received !== true || result.checkout !== false) {
        setError(result.error || "Registration is unavailable.");
        return;
      }
      setReceived(true);
    } catch {
      setError("We couldn’t confirm your registration. Please try again later.");
    } finally {
      setPending(false);
    }
  }
  if (received) return <p role="status">Registration received. No payment was taken. You have not been enrolled or subscribed to a newsletter.</p>;
  if (!open) return null;
  return (
    <form onSubmit={submit} className="mt-6 grid gap-4 rounded-2xl bg-white p-5 text-slate-950" aria-label="Six-week registration">
      <h2 className="text-xl font-bold">Register your interest for free</h2>
      <p>FIRST50 would reduce the {usd(offers.challenge.standardCents)} one-time price to {usd(offers.challenge.promotionCents)} USD. Payment and enrolment are closed.</p>
      <label className="font-semibold">Full name
        <input className={field} name="name" required minLength={2} maxLength={100} autoComplete="name" />
      </label>
      <label className="font-semibold">Email
        <input className={field} name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label><input type="checkbox" required name="consent" /> I agree to Elite Pocket PT using my name and email for this registration only. This does not sign me up for the newsletter.</label>
      <Link className="underline" href="/privacy">Privacy policy</Link>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={pending} className="rounded-full bg-[#1157D8] p-3 font-bold text-white">
        {pending ? "Submitting…" : "Register interest"}
      </button>
    </form>
  );
}
