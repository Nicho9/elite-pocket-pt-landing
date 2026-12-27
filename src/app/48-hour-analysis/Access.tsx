"use client";
import { useState } from "react";
import Link from "next/link";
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
export default function Access() {
  const [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  if (sent) {
    return (
      <div role="status" className={s.panel}>
        <h2>Check your inbox</h2>
        <p>
          Use the link within 30 minutes. If you recently requested one, check your existing email and spam
          folder first.
        </p>
        <button className={s.link} onClick={() => setSent(false)}>Request another link</button>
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
          await request("access", { email: new FormData(e.currentTarget).get("email"), consent: true });
          setSent(true);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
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
        {busy ? "Requesting link…" : "Email my private diary link →"}
      </button>
      {error && <p role="alert" className={s.error}>{error}</p>}
      <p>
        Start or resume for free. No app account required. By requesting a link you agree to receive access
        emails. <Link href="/privacy">Privacy and marketing preferences</Link>
      </p>
      <Link className={s.link} href="/48-hour-analysis/diary" prefetch={false}>
        Continue on this device →
      </Link>
    </form>
  );
}
