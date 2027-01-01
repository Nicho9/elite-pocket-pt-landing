"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { registrationPath } from "../useChallengeWindow";

type Status = {state:string; start?:string; end?:string; activateBy?:string};
const date = (time:number) => new Date(time).toLocaleDateString("en-GB", {timeZone:"Asia/Dubai",dateStyle:"long"});

export default function PaymentStatus() {
  const [result,setResult]=useState<Status>({state:"checking"});
  useEffect(()=>{
    let stopped=false, timer=0;
    const id=window.location.hash.slice(1);
    const cancelled=new URLSearchParams(window.location.search).get("cancelled")==="1";
    async function check(retries:number) {
      try {
        const attempt=sessionStorage.getItem("six-week-attempt");
        if (!attempt || !id) throw Error();
        const response=await fetch(registrationPath,{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action:cancelled?"cancel":"status",id,attempt}),
        });
        if (!response.ok) throw Error();
        const data=await response.json();
        if (stopped) return;
        if (data.state==="open" && retries>0) timer=window.setTimeout(()=>void check(retries-1),2500);
        else setResult(data);
      } catch {
        if (!stopped) setResult({state:"unknown"});
      }
    }
    timer=window.setTimeout(()=>void check(8),0);
    return ()=>{stopped=true;window.clearTimeout(timer);};
  },[]);
  const {state,start,end,activateBy}=result;
  const paid=state==="paid" && (activateBy || (start && end));
  const unpaid=state==="expired" || state==="failed";
  return <div className="grid gap-5" aria-live="polite">
    <h1 className="text-3xl font-bold">{paid?"Payment confirmed":state==="expired"?"Checkout cancelled or expired":
      state==="failed"?"Payment unsuccessful":state==="checking"?"Checking your payment…":"Payment status"}</h1>
    {paid ? <>
      <p>Thank you for joining the Six-Week Transformation Challenge. You paid $99.50 USD once. There’s no automatic renewal.</p>
      {activateBy ? <p>Check your payment email and choose <strong>Set Up My Account</strong>. Sign in to the app within 7 days of payment, before {new Date(activateBy).toLocaleString("en-GB",{timeZone:"Asia/Dubai",dateStyle:"long",timeStyle:"medium"})} Dubai time. Your sign-in day is day 1 of 42 consecutive days. Access ends at midnight after day 42. For help, email mike@elitepocketpt.com.</p> : <>
      <p>Your 42 days run from {date(Date.parse(start!))} through {date(Date.parse(end!)-1)} inclusive, Dubai time.</p>
      <p>Coach Mike will contact you to arrange app access. Look for your email confirmation.</p></>}
    </> : unpaid ? <>
      <p>This checkout didn’t result in a purchase. No access has been activated.</p>
      <Link className="font-bold text-[#1157d8] underline" href="/6-week-transformation#registration">Return to registration</Link>
    </> : state!=="checking" && <p>We couldn’t confirm payment here. Check your email or contact Coach Mike before attempting another payment.</p>}
    <Link className="underline" href="/support">Get support</Link>
  </div>;
}
