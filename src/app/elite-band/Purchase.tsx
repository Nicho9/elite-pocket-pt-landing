"use client";

import { useEffect,useState, type ReactNode } from "react";
import { bandOptions, type Product } from "@/lib/eliteBandPricing";
import { createBrowserSupabaseClient } from "@/lib/supabaseClient";
import Link from "next/link";

type Availability={enabled:boolean;available:boolean;test?:boolean;countries?:string[]};
const options=["member","bundle"] as const;
export default function Purchase({children}:{children:ReactNode}){
  const [stock,setStock]=useState<Availability>();
  const [info,setInfo]=useState("");
  const [pending,setPending]=useState<Product>();
  const [error,setError]=useState<{sku:Product;text:string}>();
  useEffect(()=>{
    const load=()=>fetch("/api/elite-band",{cache:"no-store"}).then(r=>r.json())
      .then(setStock).catch(()=>setStock({enabled:false,available:false}));
    void load();
    const refresh=()=>{setPending(undefined);void load();};
    window.addEventListener("pageshow",refresh);
    const status=new URLSearchParams(window.location.search).get("checkout");
    if(status==="returned") Promise.resolve().then(()=>setInfo("We’ll email your order details once Stripe confirms payment. If you paid, please don’t pay again."));
    if(status==="cancelled"){
      const hold=new URLSearchParams(window.location.search).get("hold");
      const key="band-hold:"+hold;
      const fallback="You left checkout. Unpaid reservations expire after 31 minutes.";
      const cancel=async()=>{
        try {
          const release=sessionStorage.getItem(key);
          if(!release || !hold){setInfo(fallback);return;}
          const r=await fetch("/api/elite-band",{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({hold,release})});
          if(!(await r.json()).released){setInfo(fallback);return;}
          sessionStorage.removeItem(key);
          setInfo("Checkout cancelled. You haven’t been charged.");
          await load();
        } catch {setInfo(fallback);}
      };
      void Promise.resolve().then(cancel);
    }
    return ()=>window.removeEventListener("pageshow",refresh);
  },[]);
  async function start(sku:Product){
    setPending(sku); setError(undefined);
    try {
      const headers:Record<string,string>={"Content-Type":"application/json"};
      if(sku==="member"){
        const {data:{session}}=await createBrowserSupabaseClient().auth.getSession();
        if(!session){window.location.assign("/login?redirect="+encodeURIComponent("/elite-band#buy"));return;}
        headers.Authorization="Bearer "+session.access_token;
      }
      const response=await fetch("/api/elite-band",{method:"POST",headers,body:JSON.stringify({sku})});
      const result=await response.json();
      if(response.status===401){window.location.assign("/login?redirect="+encodeURIComponent("/elite-band#buy"));return;}
      if(!response.ok || !result.url) {
        setError({sku,text:result.error||"Please try again shortly."});setPending(undefined);return;
      }
      try {sessionStorage.setItem("band-hold:"+result.hold,result.release);}
      catch { /* Stripe’s expiry webhook still releases the hold. */ }
      window.location.assign(result.url);
    } catch {setError({sku,text:"We couldn’t open checkout. Check your connection and try again."});setPending(undefined);}
  }
  const open=stock?.enabled && stock.available;
  return <section id="buy" className="scroll-mt-4 border-y border-white/10 bg-[#07101F] px-5 py-14 text-white sm:py-20">
    <div className="mx-auto max-w-5xl">
      <p className="text-center text-xs font-extrabold uppercase tracking-[.25em] text-[#9BC4FF]">Elite Band{stock?.test?" · Stripe sandbox":""}</p>
      <h2 className="mt-3 text-center text-3xl font-bold tracking-tight sm:text-5xl">Choose your band</h2>
      {info && <p role="status" className="mx-auto mt-6 max-w-lg rounded-2xl bg-blue-950 p-4 text-center">{info}</p>}
      {stock && !open && <p className="mt-5 text-center font-semibold text-blue-200">{stock.enabled?"Currently sold out.":"Ordering is currently paused."}</p>}
      <div className="mt-9 grid gap-5 md:grid-cols-2">
        {options.map(sku=>{
          const member=sku==="member",item=bandOptions[sku];
          return <article key={sku} className={"flex flex-col rounded-[1.75rem] border p-6 sm:p-8 "+(member?"border-white/20 bg-[#0C172A]":"border-[#609CFF] bg-gradient-to-br from-[#122F63] to-[#0A1933]")}>
            <p className="font-semibold text-[#B8D5FF]">{member?"Already an Elite Pocket PT member?":"New to Elite Pocket PT?"}</p>
            <h3 className="mt-3 text-2xl font-bold tracking-tight md:min-h-16 lg:text-[1.72rem]">{item.name}</h3>
            <p className="mt-5 flex items-baseline gap-2"><strong className="text-5xl tracking-tight">${item.cents/100}</strong><span className="font-medium text-[#BCD4FC]">USD · one payment</span></p>
            <p className="mt-3 font-bold">Delivery included</p>
            <p className="mb-7 mt-3 flex-1 leading-6 text-slate-300">{member?"Sign in with your active app account. Your membership stays exactly as it is.":"One band and a full year of app access. Use your preferred app email at checkout. No account needed upfront. No automatic renewal."}</p>
            <button disabled={!open||!!pending} onClick={()=>start(sku)} className={"min-h-13 w-full rounded-full px-4 py-3 font-bold transition disabled:opacity-60 "+(member?"border border-blue-300/60 hover:bg-blue-950":"bg-[#1157D8] hover:bg-[#2469E4]")}>
              {pending===sku?"Opening checkout…":!stock?"Checking availability…":!open?"Unavailable":member?"Verify membership & buy":"Buy band + 12 months"}
            </button>
            {error?.sku===sku && <p className="mt-3 text-sm text-rose-200" role="alert">{error.text}</p>}
          </article>;
        })}
      </div>
      {open?<p className="mt-6 text-center text-sm text-slate-300">Secure checkout with Stripe · {stock.countries?.[0]==="*"?"Choose your delivery country at checkout.":"Delivery to "+stock.countries?.join(", ")}</p>:stock?children:null}
      {open && <div className="mt-3 text-center text-sm"><Link href="/login?redirect=%2Felite-band%23buy" className="text-blue-300 underline">Member sign-in</Link></div>}
    </div>
  </section>;
}
