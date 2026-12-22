"use client";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { ratings, written, routes, validSnapshot } from "@/lib/vipCoaching/intake";
import { offers, usd } from "@/lib/commercialOffers";
import VipCapacity, { useVipAvailability } from "../_components/VipCapacity";
import styles from "./vip.module.css";

export default function IntakeForm({ wait = false }: { wait?: boolean }) {
  const snapshot = useVipAvailability();
  const [done, setDone] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const offer = offers.vip;
  const canSubmit = snapshot?.state === (wait ? "full" : "open");
  const action = wait ? offer.waitingAction : offer.action;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validSnapshot(snapshot) || !canSubmit || busy) return;
    const form = new FormData(event.currentTarget);
    const input = {
      ...Object.fromEntries(form),
      consent: form.has("consent"),
      ...(!wait ? {
        age: Number(form.get("age")),
        investment: form.has("investment"),
        ...Object.fromEntries(ratings.map(([key]) => [key, Number(form.get(key))])),
      } : {}),
    };
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/vip-coaching/" + (wait ? "waitlist" : "applications"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await r.json();
      if (!r.ok || !data.received) {
        setError(data.error || "Please try again.");
        return;
      }
      setDone(true);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      setError("We couldn’t confirm your submission. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.grid}>
      <section className={styles.summary}>
        <p className={styles.eyebrow}>Personal coaching with Mike</p>
        <h1>{wait ? "VIP waiting list" : "Apply for VIP Coaching"}</h1>
        <div className={styles.price}>{usd(offer.monthlyCents)} USD per month</div>
        <ul>
          <li>Individual training programme by Coach Mike</li>
          <li>Individual nutrition plan by Coach Mike</li>
          <li>Two private coaching calls per month</li>
          <li>Full Elite Pocket PT app membership</li>
        </ul>
        <p>Applying is free. After approval and verified payment, Coach Mike activates access manually.</p>
        <div className={styles.inventory}>
          <strong>Limited to {offer.capacity} coaching places</strong>
          {snapshot && snapshot.state !== "closed"
            ? <VipCapacity {...snapshot.vip} />
            : <p>{snapshot ? "Applications closed" : "Availability temporarily unavailable"}</p>}
        </div>
      </section>
      <section className={styles.panel}>
        {done
          ? (
            <div role="status">
              <h2>{wait ? "Waiting-list request received" : "Application received"}</h2>
              <p>
                {wait
                  ? "We’ll contact you when a place opens."
                  : "Coach Mike will review your answers. Applying does not reserve a place or start a subscription."}
              </p>
              <p>No payment has been taken.</p>
              <Link href="/">Back to Elite Pocket PT</Link>
            </div>
          )
          : (
            <>
              {!canSubmit && (
                <div role="status">
                  <h2>
                    {!snapshot
                      ? "Availability unconfirmed"
                      : snapshot.state === "closed"
                      ? "Applications closed"
                      : wait
                      ? "Applications are open"
                      : "All places are taken or reserved"}
                  </h2>
                  {!snapshot
                    ? <p>Please check back shortly.</p>
                    : snapshot.state === "closed"
                    ? <p>Please check back when applications reopen.</p>
                    : (
                      <Link href={wait ? routes.apply : routes.wait}>
                        {wait ? offer.action : offer.waitingAction}
                      </Link>
                    )}
                </div>
              )}
              <form hidden={!canSubmit} onSubmit={submit} className={styles.intake} method="post">
                <h2>{wait ? "Get notified about a place" : "Tell me about yourself"}</h2>
                <p>
                  {wait
                    ? "Joining the list won’t reserve a place or subscribe you to our newsletter."
                    : "I’ll read your answers personally. Apply free if you’re 18 or over. No account or membership needed."}
                </p>
                <div className={styles.contact}>
                  <label>Full name
                    <input name="name" autoComplete="name" required minLength={2} maxLength={100} />
                  </label>
                  {!wait && <label>Age
                    <input name="age" type="number" inputMode="numeric" min={18} max={120} step={1} required />
                  </label>}
                  <label>Email address
                    <input name="email" type="email" autoComplete="email" required maxLength={254} />
                  </label>
                </div>
                {!wait && (
                  <>
                    <h3>What matters to you</h3>
                    <p className={styles.note}>Choose one number per question. There are no right or wrong answers.</p>
                    {ratings.map(([key, question, [low, high]], index) => (
                      <fieldset className={styles.rating} key={key} aria-describedby={key + "-scale"}>
                        <legend><span>{index + 1}.</span> {question}</legend>
                        <div className={styles.numbers}>
                          {Array.from({ length: 10 }, (_, i) => (
                            <label key={i}>
                              <input type="radio" required name={key} value={i + 1} />
                              <span>{i + 1}</span>
                            </label>
                          ))}
                        </div>
                        <div className={styles.scale} id={key + "-scale"}>
                          <span>1 = {low}</span><span>10 = {high}</span>
                        </div>
                      </fieldset>
                    ))}
                    <h3>In your own words</h3>
                    {written.map(([key, question], index) => (
                      <label className={styles.response} key={key}>
                        <span>{index + 8}.</span> {question}
                        {key === "health" && <small>Optional. Skip this or share only what you’re comfortable with.</small>}
                        <textarea name={key} maxLength={600} required={key !== "health"} rows={key === "health" ? 2 : 3} />
                      </label>
                    ))}
                    <h3>Before you apply</h3>
                    <label className={styles.check}>
                      <input type="checkbox" name="investment" required />I understand that VIP Coaching
                      costs $199 USD per month and renews monthly if I’m accepted and subscribe. Applying
                      won’t charge me.
                    </label>
                    <p className={styles.note}>
                      If you already pay for the app, Mike will review your membership before you can pay for VIP coaching.
                    </p>
                  </>
                )}
                <p className={styles.note}>
                  Coach Mike and authorised Elite Pocket PT staff will use your information to {wait
                    ? "contact you about availability"
                    : "review your application and contact you about it"}. To withdraw, email{" "}
                  <a href="mailto:mike@elitepocketpt.com">mike@elitepocketpt.com</a>. Read our{" "}
                  <Link href="/privacy">privacy policy</Link>.
                </p>
                <label className={styles.check}>
                  <input type="checkbox" name="consent" required />
                  {wait
                    ? "I agree to be contacted when a coaching place becomes available."
                    : "I agree to the review of my answers, including any health details I choose to share, and to contact about this application."}
                </label>
                {error && <p role="alert">{error}</p>}
                <button disabled={busy}>{busy ? "Submitting…" : action}</button>
              </form>
            </>
          )}
      </section>
    </div>
  );
}
