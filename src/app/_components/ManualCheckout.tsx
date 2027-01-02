"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import ChallengeDates from "../6-week-transformation/ChallengeDates";
import { createBrowserSupabaseClient } from "@/lib/supabaseClient";

type Offer="vip"|"challenge";
type Status={asOf:number;offer:Offer;state:string;cents:number;start:string|null;end:string|null;fulfilled:string|null;removed:string|null;cancelAtEnd:boolean};
const path="/api/commercial/checkout";
const button="rounded-full bg-[#1157d8] px-6 py-3 font-bold text-white disabled:opacity-50";
const date=(s:string)=>new Date(s).toLocaleString("en-GB",{timeZone:"Asia/Dubai",dateStyle:"medium",timeStyle:"short"});
async function request(payload:object,guest=false) {
  if (guest) {
    const response=await fetch(path,{method:"POST",cache:"no-store",credentials:"omit",
      headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const result=await response.json();
    if (!response.ok) throw new Error(result.error||"Please try again later.");
    return result;
  }
  const {data}=await createBrowserSupabaseClient().auth.getSession();
  if (!data.session) throw new Error("Sign in with your verified email, then return to this tab and try again.");
  const response=await fetch(path,{method:"POST",cache:"no-store",headers:{
    Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json",
  },body:JSON.stringify(payload)});
  const result=await response.json();
  if (!response.ok) throw new Error(result.error||"Please try again later.");
  return result;
}
const login=<a className="font-semibold underline" href="/login" target="_blank" rel="noopener noreferrer">Sign in (new tab)</a>;
function watchInvite(notify:()=>void) {
  window.addEventListener("hashchange",notify);
  return ()=>window.removeEventListener("hashchange",notify);
}
export function Checkout({offer,registrationEmail,mode}:{offer:Offer;mode?:"live"|"sandbox";registrationEmail?:string}) {
  const vip=offer==="vip";
  const token=useSyncExternalStore(watchInvite,()=>window.location.hash.slice(1),()=>"");
  const [accepted,setAccepted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function pay(){
    if (!accepted || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const {url}=await request({action:"checkout",offer,accepted,...(vip?{token}:{email:registrationEmail})},vip);
      if (new URL(url).origin!=="https://checkout.stripe.com") throw Error("Checkout unavailable.");
      window.location.assign(url);
    } catch (e) {
      setMessage(e instanceof Error?e.message:"Checkout unavailable.");
      setBusy(false);
    }
  }
  return <div className="mt-6 grid gap-4 rounded-2xl border border-blue-200 bg-white p-5 text-slate-950">
    <strong className="text-sm text-blue-800">{mode==="live"?"Stripe · Live payments":mode==="sandbox"?"Stripe sandbox · Test payments only":"Stripe Checkout"}</strong>
    <h2 className="text-xl font-bold">{vip?"VIP Coaching · $199 USD monthly before discounts":"INTENT50 · $99.50 USD once"}</h2>
    {!vip && <ChallengeDates />}
    <p>{vip?"Your VIP app subscription activates automatically after successful payment. Coach Mike then personalises your coaching. If you have a promotion code, apply it at Stripe Checkout before subscribing. Your invitation lasts 48 hours from approval. Open Checkout at least 31 minutes before the deadline.":
      "Coach Mike manages onboarding and activates access manually. Open Checkout at least 31 minutes before midnight on 31 December and pay by 23:59 Dubai time. No early access or automatic renewal."}</p>
    {vip ? <>
      <p><strong>No account or sign-in needed.</strong> Your private invitation is linked to the email you used to apply.</p>
      <p>After we verify payment, we’ll create your account or activate VIP on your existing account. We’ll send setup instructions to your application email.</p>
    </> : <p>Use the verified account matching your registration email. {login} and return here.</p>}
    <label><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} />{" "}
      {vip?"I agree to pay the monthly amount shown at Stripe Checkout after any promotion code, until I cancel.":"I agree to pay $99.50 USD once with INTENT50."} {vip?"I understand that my VIP subscription activates automatically after successful payment.":"I understand that Coach Mike activates access manually."}</label>
    {vip && !token && <p>Open the full private link from Coach Mike, including everything after the #. If the link is missing, ask him to resend it.</p>}
    {message && <p role="alert">{message}</p>}
    <button data-control="stripe" className={button} type="button" disabled={!accepted || busy || (vip && !token)} onClick={pay}>
      {busy?(vip?"Opening Stripe Checkout…":"Checking your account…"):"Continue to Stripe"}
    </button>
  </div>;
}

export function Invitation({ open }: { open: "live" | "sandbox" | null }) {
  return <section className="mx-auto max-w-xl px-6 py-24">
    <h1 className="text-3xl font-bold">{open?"Your coaching invitation":"VIP payments are closed"}</h1>
    {open?<Checkout offer="vip" mode={open}/>:<p className="mt-4">No payment has been taken on this page. Please contact Coach Mike about your application.</p>}
  </section>;
}

export function Confirmation() {
  const receipt=useSyncExternalStore(watchInvite,()=>window.location.hash.slice(1),()=>"");
  return receipt ? <VipReceipt key={receipt} receipt={receipt}/> : <AccountConfirmation/>;
}

function VipReceipt({receipt}:{receipt:string}) {
  const [result,setResult]=useState<{state:string;active:boolean;sent:boolean}>();
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const cancelled=new URLSearchParams(window.location.search).get("cancelled")==="1";
  useEffect(()=>{
    let stopped=false,timer:number,checks=0;
    async function read(){
      try {
        const current=await request({action:"vip_status",key:receipt},true);
        if (stopped) return;
        setFailed(false);
        setResult(current);
        if (!cancelled && !current.sent && ["creating","open","paid"].includes(current.state) && ++checks<8)
          timer=window.setTimeout(read,3000);
      } catch { if (!stopped) setFailed(true); }
    }
    void read();
    return ()=>{stopped=true;window.clearTimeout(timer);};
  },[receipt,attempt,cancelled]);
  const paid=result?.state==="paid";
  return <main className="mx-auto my-20 grid max-w-xl gap-5 rounded-3xl bg-white p-8 text-slate-950 shadow-lg">
    <h1 className="text-3xl font-bold">{paid?"Payment verified":"VIP Coaching payment"}</h1>
    <p role="status">{failed?"We couldn’t check your payment. Contact Coach Mike before trying again.":
      !result?"Checking your payment…":paid && result.active && result.sent?
        "Your VIP access is active. Check your application email, including spam, for account setup and onboarding instructions.":
      paid?"We’re setting up your VIP access. We’ll email you when it’s ready. Please don’t pay again.":
      result.state==="expired" || (cancelled && result.state==="open")?
        "Checkout closed without confirmed payment. Reopen your original invitation to continue before the deadline.":
      "Payment hasn’t been confirmed yet. Check again or contact Coach Mike before making another payment."}</p>
    <button className={button} onClick={()=>setAttempt(n=>n+1)}>Refresh payment status</button>
    <a className="underline" href="/support">Contact Coach Mike</a>
  </main>;
}

function AccountConfirmation() {
  const [status,setStatus]=useState<Status>();
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function refresh(){
    setBusy(true);
    setMessage("");
    try {
      const id=new URLSearchParams(window.location.search).get("order");
      if (!id) throw Error("Open your Stripe return page to check a payment.");
      setStatus(await request({action:"status",id}));
    } catch(e) {
      setStatus(undefined);
      setMessage(e instanceof Error?e.message:"Payment status unavailable.");
    } finally { setBusy(false); }
  }
  useEffect(()=>{
    const timer=window.setTimeout(()=>void refresh(),0);
    return ()=>window.clearTimeout(timer);
  },[]);
  const paid=status?.state==="paid";
  return <main className="mx-auto my-20 grid max-w-xl gap-5 rounded-3xl bg-white p-8 text-slate-950 shadow-lg">
    <h1 className="text-3xl font-bold">{paid?"Payment verified":"Payment status"}</h1>
    {status && <div aria-live="polite" className="grid gap-3">
      <strong>{status.offer==="vip"?"VIP Coaching · monthly · see Stripe for your final amount":"Six-Week Transformation · INTENT50 · $99.50 USD once"}</strong>
      {status.offer === "challenge" && status.start && status.end &&
        <p>Your agreed dates remain in place. Access ends at {date(status.end)} Dubai time.</p>}
      {!paid && <p>Order status — {status.state}. Please check with Coach Mike before attempting another payment.</p>}
      {paid && status.start && status.end && <>
        {status.offer === "vip" && <p>Access period in Dubai time<br/>{date(status.start)} – {date(status.end)}</p>}
        <p>{status.removed || Date.parse(status.end)<=status.asOf?"This access period has ended.":
          status.offer === "vip"?"Your VIP subscription is processed automatically. Coach Mike will arrange your personalised coaching.":
          status.fulfilled?"Coach Mike has recorded your access as activated.":
          "Coach Mike will activate your access manually. Access begins no earlier than the training or subscription start date."}</p>
        {status.offer==="vip" && <p>{status.cancelAtEnd?"Your subscription is set to end.":"Your subscription renews monthly until cancelled."}</p>}
      </>}
    </div>}
    {message && <p role="alert">{message} {login}</p>}
    <button className={button} type="button" onClick={refresh} disabled={busy}>{busy?"Checking Stripe…":"Refresh payment status"}</button>
    <a className="underline" href="/support">Contact Coach Mike</a>
  </main>;
}
