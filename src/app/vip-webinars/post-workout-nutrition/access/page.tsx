"use client";

import { useEffect, useRef, useState } from "react";

const webinar = "/vip-webinars/post-workout-nutrition";

export default function WebinarAccess() {
  const token = useRef("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    token.current ||= window.location.hash.slice(1);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    const controller = new AbortController();
    void fetch("/api/post-workout-webinar/access", {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
      body: JSON.stringify({ token: token.current }), signal: controller.signal,
    }).then(async response => {
      if (!response.ok || !(await response.json()).success) throw Error();
      if (!controller.signal.aborted) window.location.replace(webinar);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  return <main className="mx-auto max-w-lg p-8 text-slate-900">
    <h1 className="text-2xl font-bold">The Post-Workout Nutrition Blueprint</h1>
    <p role="status" className="my-4">{failed ? "We couldn’t open this link. Try the original email again or register for free access." : "Opening your webinar…"}</p>
    {failed && <a className="text-blue-700 underline" href={webinar + "/register"}>Register for free access</a>}
  </main>;
}
