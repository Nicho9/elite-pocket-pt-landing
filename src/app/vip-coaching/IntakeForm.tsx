"use client";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { regexes } from "zod/v4/core";
import { ratings, written, routes, validSnapshot } from "@/lib/vipCoaching/intake";
import { offers, usd } from "@/lib/commercialOffers";
import VipCapacity, { useVipAvailability } from "../_components/VipCapacity";
import styles from "./vip.module.css";
import { CoachingVideo } from "../_components/CoachingVideo";

type AnswerControl = HTMLInputElement | HTMLTextAreaElement;

function problem(field: AnswerControl) {
  const text = field.value.trim();
  const valid = field.validity.valid;
  if (field.name === "name") return valid && text.length >= 2 ? "" : "Enter your full name.";
  if (field.name === "age") {
    if (valid) return "";
    if (field.validity.rangeUnderflow) return "18 or over only.";
    if (field.validity.stepMismatch) return "Use whole years.";
    return "Check your age.";
  }
  if (field.name === "email") return valid && regexes.email.test(text) ? "" : "Enter a valid email address.";
  if (field.type === "radio") return valid ? "" : "Choose a number from 1 to 10.";
  if (field.name === "investment") return valid ? "" : "Confirm the monthly price to continue.";
  if (field.name === "consent") return valid ? "" : "Confirm your consent to continue.";
  return valid && (!field.required || text) ? "" : "Please write a short answer.";
}

function Confirmation() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  return (
    <section data-area="confirmation" className={styles.confirmation} aria-labelledby="application-received">
      <svg aria-hidden="true" width="64" height="64" viewBox="0 0 64 64" fill="none">
        <circle cx="32" cy="32" r="32" fill="#1157d8" />
        <path d="m18 32 9 9 19-19" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <p className={styles.eyebrow}>VIP Coaching</p>
      <h1 ref={heading} id="application-received" tabIndex={-1}>Application received</h1>
      <p role="status">Thank you for applying for VIP Coaching. Coach Mike will personally review your application and contact you regarding the next steps.</p>
      <p className={styles.receiptNote}>Applying is free. No place has been reserved and no payment has been taken.</p>
      <Link href="/">Back to Elite Pocket PT</Link>
    </section>
  );
}

export default function IntakeForm({ wait = false }: { wait?: boolean }) {
  const [done, setDone] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const snapshot = useVipAvailability(wait || !done);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const issueCount = Object.keys(issues).length;
  const offer = offers.vip;
  const canSubmit = snapshot?.state === (wait ? "full" : "open");
  const action = wait ? offer.waitingAction : offer.action;
  function invalid(key: string) {
    return issues[key] ? { "aria-invalid": true, "aria-describedby": key + "-error" } as const : {};
  }
  function hint(key: string) {
    return issues[key] && <span className={styles.hint} id={key + "-error"}>{issues[key]}</span>;
  }
  function update(event: FormEvent<HTMLFormElement>) {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    if (issues[field.name] && !problem(field)) {
      setIssues(previous => {
        const next = { ...previous };
        delete next[field.name];
        return next;
      });
    }
  }
  function validate(form: HTMLFormElement) {
    const errors: Record<string, string> = {};
    let first: AnswerControl | undefined;
    for (const field of form.elements) {
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) continue;
      if (errors[field.name]) continue;
      const message = problem(field);
      if (message) {
        errors[field.name] = message;
        first ??= field;
      }
    }
    setIssues(errors);
    if (!first) return true;
    const target = first;
    target.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      const group = target.closest("fieldset") ?? target.closest("label") ?? target;
      group.scrollIntoView({ block: "center", behavior: "instant" });
    });
    return false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!wait && !validate(event.currentTarget)) return;
    if (!validSnapshot(snapshot) || !canSubmit) {
      setError("We’re checking availability. Please try again in a moment.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const input = {
      ...Object.fromEntries(form),
      consent: form.has("consent"),
      ...(!wait ? {
        age: Number(form.get("age")),
        investment: form.has("investment"),
        newsletterConsent: form.has("newsletterConsent"),
        ...Object.fromEntries(ratings.map(([key]) => [key, Number(form.get(key))])),
      } : {}),
    };
    setBusy(true);
    try {
      const r = await fetch("/api/vip-coaching/" + (wait ? "waitlist" : "applications"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await r.json();
      if (!r.ok || data.received !== true) {
        setError(data.error || "Please try again.");
        return;
      }
      setDone(true);
      if (wait) window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      setError("We couldn’t confirm your submission. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  if (done && !wait) return <Confirmation />;
  return (
    <div className={styles.grid}>
      <section data-area="hero" className={styles.summary}>
        <p className={styles.eyebrow}>Personal coaching with Mike</p>
        <h1>{wait ? "VIP waiting list" : "Apply for VIP Coaching"}</h1>
        <div className={styles.price}>{usd(offer.monthlyCents)} USD per month</div>
        <ul>
          <li>Individual training programme by Coach Mike</li>
          <li>Individual nutrition plan by Coach Mike</li>
          <li>Two private coaching calls per month</li>
          <li>Full Elite Pocket PT app membership</li>
        </ul>
        <p>Applying is free. After approval and successful payment, your VIP app subscription activates automatically. Coach Mike then personalises your coaching.</p>
        <CoachingVideo id="vip" />
        <div className={styles.inventory}>
          <strong>Limited to {offer.capacity} coaching places</strong>
          {snapshot && snapshot.state !== "closed"
            ? <VipCapacity {...snapshot.vip} />
            : <p>{snapshot ? "Applications closed" : "Checking availability…"}</p>}
        </div>
      </section>
      <section data-area="application" className={styles.panel}>
        {done
          ? (
            <div role="status">
              <h2>Waiting-list request received</h2>
              <p>We’ll contact you when a place opens.</p>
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
                      ? "Checking availability…"
                      : snapshot.state === "closed"
                      ? "Applications closed"
                      : wait
                      ? "Applications are open"
                      : "All places are taken or reserved"}
                  </h2>
                  {!snapshot
                    ? <p>Confirming coaching places.</p>
                    : snapshot.state === "closed"
                    ? <p>Please check back when applications reopen.</p>
                    : (
                      <Link href={wait ? routes.apply : routes.wait}>
                        {wait ? offer.action : offer.waitingAction}
                      </Link>
                    )}
                </div>
              )}
              <form hidden={!canSubmit} onSubmit={submit} onInput={update} noValidate={!wait}
                aria-label={wait ? "VIP waiting list" : "VIP coaching application"} className={styles.intake} method="post">
                <h2>{wait ? "Get notified about a place" : "Tell me about yourself"}</h2>
                <p>
                  {wait
                    ? "Joining the list won’t reserve a place or subscribe you to our newsletter."
                    : "I’ll read your answers personally. Apply free if you’re 18 or over. No account or membership needed."}
                </p>
                <div className={styles.contact}>
                  <label>Full name
                    <input name="name" autoComplete="name" required minLength={2} maxLength={100} {...invalid("name")} />
                    {hint("name")}
                  </label>
                  {!wait && <label>Age
                    <input name="age" type="number" inputMode="numeric" min={18} max={120} step={1} required {...invalid("age")} />
                    {hint("age")}
                  </label>}
                  <label>Email address
                    <input name="email" type="email" autoComplete="email" required maxLength={254} {...invalid("email")} />
                    {hint("email")}
                  </label>
                </div>
                {!wait && (
                  <>
                    <h3>What matters to you</h3>
                    <p className={styles.note}>Choose one number per question. There are no right or wrong answers.</p>
                    {ratings.map(([key, question, [low, high]], index) => (
                      <fieldset className={styles.rating} key={key} aria-invalid={issues[key] ? true : undefined}
                        aria-describedby={key + "-scale" + (issues[key] ? " " + key + "-error" : "")}>
                        <legend><span>{index + 1}.</span> {question}</legend>
                        <div className={styles.numbers}>
                          {Array.from({ length: 10 }, (_, i) => (
                            <label key={i}>
                              <input type="radio" required name={key} value={i + 1} {...invalid(key)} />
                              <span>{i + 1}</span>
                            </label>
                          ))}
                        </div>
                        <div className={styles.scale} id={key + "-scale"}>
                          <span>1 = {low}</span><span>10 = {high}</span>
                        </div>
                        {hint(key)}
                      </fieldset>
                    ))}
                    <h3>In your own words</h3>
                    {written.map(([key, question], index) => (
                      <label className={styles.response} key={key}>
                        <span>{index + 8}.</span> {question}
                        {key === "health" && <small>Optional. Skip this or share only what you’re comfortable with.</small>}
                        <textarea name={key} maxLength={600} required={key !== "health"} rows={key === "health" ? 2 : 3} {...invalid(key)} />
                        {hint(key)}
                      </label>
                    ))}
                    <h3>Before you apply</h3>
                    <label className={styles.check}>
                      <input type="checkbox" name="investment" required {...invalid("investment")} />I understand that VIP Coaching
                      costs $199 USD per month and renews monthly if I’m accepted and subscribe. Applying
                      won’t charge me.
                    </label>
                    {hint("investment")}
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
                  <input type="checkbox" name="consent" required {...invalid("consent")} />
                  {wait
                    ? "I agree to be contacted when a coaching place becomes available."
                    : "I agree to the review of my answers, including any health details I choose to share, and to contact about this application."}
                </label>
                {hint("consent")}
                {!wait && (
                  <label className={styles.check}>
                    <input type="checkbox" name="newsletterConsent" />
                    I would like to receive the Elite Pocket PT newsletter,
                    including coaching advice and updates.
                    I can unsubscribe at any time.
                  </label>
                )}

                {issueCount > 0 && (
                  <p role="alert">Please complete {issueCount === 1 ? "the highlighted answer" : "the " + issueCount + " highlighted answers"}.</p>
                )}
                {error && <p role="alert">{error}</p>}
                <button type="submit" disabled={busy}>{busy ? "Submitting…" : action}</button>
              </form>
            </>
          )}
      </section>
    </div>
  );
}
