"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { appStores } from "@/lib/commercialOffers";

type State = { state: "new" | "existing" | "linked" | "used"; email?:string; until?:number };

async function request(token:string,password?:string):Promise<State> {
  const response=await fetch("/api/transformation/setup",{
    method:"POST",cache:"no-store",referrerPolicy:"no-referrer",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({token,password}),
  });
  const result=await response.json();
  if (!response.ok) throw Error(result.error || "Reopen your payment email or contact Coach Mike.");
  return result;
}

export default function Setup() {
  const token=useRef("");
  const [data,setData]=useState<State>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    token.current ||= window.location.hash.slice(1);
    window.history.replaceState(window.history.state,"",window.location.pathname);
    if (!token.current) {
      requestAnimationFrame(()=>{if(active) setError("Open Set Up My Account in your payment email to continue.");});
    } else {
      request(token.current).then(value=>{if(active) setData(value);})
        .catch(e=>{if(active) setError(e.message);});
    }
    return ()=>{active=false;};
  },[]);
  const fresh=data?.state==="new";
  const done=data?.state==="linked" || data?.state==="used";
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form=new FormData(event.currentTarget);
    const password=String(form.get("password")||"");
    if(fresh && form.get("confirm")!==password) return setError("Passwords must match.");
    setBusy(true);
    setError("");
    try {
      const result=await request(token.current,password);
      setData({...result,until:data?.until});
      token.current="";
    } catch(e) {
      setError(e instanceof Error?e.message:"Please reopen your payment email.");
    } finally {setBusy(false);}
  }
  const field="mt-1 block w-full rounded-xl border border-slate-400 p-3 text-base font-normal";
  return <main className="flex min-h-screen items-center justify-center bg-[#0a1325] px-4 py-10 text-[#10203a]">
    <section className="w-full max-w-md space-y-5 rounded-3xl bg-white p-7 shadow-xl">
      <p className="text-xs font-bold uppercase tracking-widest text-[#1157d8]">Elite Pocket PT · Six-Week Transformation</p>
      <h1 className="text-3xl font-bold tracking-tight">{done ? data.state==="used" ? "This link has been used" : "Your account is ready" :
        fresh ? "Choose your password" : data ? "Use your existing account" : "Set up your account"}</h1>
      {!data && !error && <p>Checking your purchase…</p>}
      {data && !done && <form onSubmit={submit} className="grid gap-4">
        <p className="break-words">{fresh?"Create your app account for":"Enter your current app password for"} <b>{data.email}</b>.</p>
        <label className="font-semibold">{fresh?"New password":"Password"}
          <input name="password" type="password" autoComplete={fresh?"new-password":"current-password"}
            className={field} required minLength={fresh?10:1} maxLength={256} />
        </label>
        {fresh && <><p className="text-sm">Use at least 10 characters.</p><label className="font-semibold">Confirm password
          <input className={field} name="confirm" type="password" autoComplete="new-password" required />
        </label></>}
        <button type="submit" disabled={busy} className="rounded-xl bg-[#1157d8] px-4 py-3 font-bold text-white disabled:opacity-60">
          {busy?"Checking…":fresh?"Create My Account":"Connect My Account"}
        </button>
      </form>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {done && <>
        <p>Download Elite Pocket PT and sign in with your purchase email and password. If already signed in, sign out and sign back in.</p>
        <div className="flex gap-2">{appStores.map(s=><a key={s.store} className="flex-1 rounded-lg bg-[#10203a] p-3 text-center text-sm font-bold text-white" href={s.href}>{s.label}</a>)}</div>
      </>}
      {data && <p className="rounded-xl bg-blue-50 p-4 text-sm">Sign in to the app within 7 days of payment{data.until ? ", before "+new Date(data.until).toLocaleString("en-GB",{timeZone:"Asia/Dubai",dateStyle:"long",timeStyle:"medium"})+" Dubai time":""}. Your sign-in day is day 1 of 42 consecutive days. Access ends at midnight Dubai time after day 42. No further payment is required.</p>}
      <p className="text-sm">Window expired or need help? <a className="underline" href="mailto:mike@elitepocketpt.com">Email Coach Mike</a>.</p>
    </section>
  </main>;
}
