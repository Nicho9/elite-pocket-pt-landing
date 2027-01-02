"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { clearBinding, hasBinding, makeProof } from "./device";
import s from "./analysis.module.css";

export async function request<T>(action: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/analysis" + (action ? "?action=" + action : ""), {
    method: action ? "POST" : "GET",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Error(data?.error || "Please check your connection and try again.");
  return data;
}
export function ForgetDevice({ busy, forget }: { busy: boolean; forget: () => void }) {
  return (
    <button type="button" className={s.link} disabled={busy} onClick={() => {
      if (window.confirm("Forget this device? Your diary stays saved. You’ll need a new email link next time.")) {
        forget();
      }
    }}>
      Forget This Device
    </button>
  );
}

export default function Access() {
  const [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [choice, setResume] = useState<boolean | null>(null);
  const [remembered, setRemembered] = useState(false);
  const [active, setActive] = useState(false);
  const [bound, setBound] = useState(false);
  const resume = choice ?? (remembered || active || bound);
  async function forget() {
    setBusy(true);
    setError("");
    try {
      const proof = !active && !remembered ? await makeProof("forget") : undefined;
      if (bound && !active && !remembered && !proof) throw Error("Reload this page to check device access.");
      await request("forget", { proof });
      await clearBinding();
      window.location.replace("/48-hour-analysis");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const res = await fetch("/api/analysis?session=1", { cache: "no-store", signal: controller.signal });
        const state = res.ok ? await res.json() : {};
        setActive(state.active === true);
        setRemembered(state.remembered === true);
        setBound(!state.active && !state.remembered && await hasBinding());
      } catch {
        if (!controller.signal.aborted) setActive(false);
      }
    }
    void check();
    window.addEventListener("pageshow", check);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", check);
    };
  }, []);
  const continuation = active && (
    <Link className={s.continueDiary} href="/48-hour-analysis/diary" prefetch={false}>
      Continue Your Diary
    </Link>
  );
  if (sent) {
    return (
      <div role="status" className={s.panel}>
        <h2>Check your inbox</h2>
        <p>
          {resume && "This browser needs verification for that email. "}
          Open the newest unused diary email and tap “Open my diary” in your usual browser.
          Check the message time if your inbox groups emails together.
          Each link works once and expires in 30 minutes.
        </p>
        <p>Use “Exit Diary” to keep this browser authorised until your diary expires.</p>
        <p>
          No new email? Check spam and earlier messages. For privacy, requests are limited to
          one email per minute and six per address in 24 hours. Repeated requests may send nothing.
        </p>
        {continuation}
        <button className={s.link} onClick={() => setSent(false)}>Back to diary access</button>
      </div>
    );
  }
  return (
    <form
      className={s.access}
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        try {
          const email = String(new FormData(e.currentTarget).get("email") ?? "");
          const proof = resume && !active && !remembered ? await makeProof("access", email) : undefined;
          const result = await request<{ resumed?: boolean }>("access", {
            email, consent: true, resume, proof,
          });
          if (result.resumed) {
            window.location.assign("/48-hour-analysis/diary");
            return;
          }
          setSent(true);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {continuation}
      <div className={s.accessModes} role="group" aria-label="Diary access">
        <button type="button" data-control="analysis" aria-pressed={!resume} disabled={busy} onClick={() => setResume(false)}>
          Start Your Free Analysis
        </button>
        <button type="button" data-control="open-diary" aria-pressed={resume} disabled={busy} onClick={() => setResume(true)}>
          Resume My Diary
        </button>
      </div>
      <p aria-live="polite">{resume && (remembered || active || bound)
        ? "Enter your original email to reopen your saved diary on this browser without another link."
        : resume
        ? "Enter your original email. If this browser needs verification, open the private link once to remember it."
        : "We’ll email you a secure link to start your two-day diary. No password or app needed."}</p>
      <label>
        Email address<input
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          maxLength={254}
        />
      </label>
      <button disabled={busy} className={s.primary}>
        {busy ? "Please wait…" : resume ? "Resume My Diary" : "Start Your Free Analysis"}
      </button>
      {error && <p role="alert" className={s.error}>{error}</p>}
      <p>
        By requesting a link you agree to receive access
        emails. <Link href="/privacy">Privacy and marketing preferences</Link>
      </p>
      {(active || remembered || bound) && <ForgetDevice busy={busy} forget={forget} />}
    </form>
  );
}
