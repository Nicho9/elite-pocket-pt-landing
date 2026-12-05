"use client";
import {useEffect,useState,useSyncExternalStore} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {PricingAdjustment} from "../../../../lib/consultations/contracts";
type Workbench={tab:string;search:string;standard:number|null;mode:PricingAdjustment["kind"];adjustment:number|null;appointment:number|null;recording:number|null};
const records=new Map<string,Workbench>();
const listeners=new Set<()=>void>();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
/** Preview planning values only, scoped to authenticated administrator and held in memory. */
export function useConsultationWorkbench(client:SupabaseClient|null){
  const [owner,setOwner]=useState("");
  useEffect(()=>{let active=true;if(client)void client.auth.getSession().then(({data})=>{
    if(!active||!data.session)return;
    const id=data.session.user.id;
    if(!records.has(id))records.set(id,{tab:"Overview",search:"",standard:499,mode:"standard",adjustment:0,appointment:40,recording:30});
    setOwner(id);listeners.forEach(fn=>fn());
  });return()=>{active=false;};},[client]);
  const workbench=useSyncExternalStore(subscribe,()=>records.get(owner)??null,()=>null);
  function set<K extends keyof Workbench>(key:K,value:Workbench[K]){const current=records.get(owner);if(!current)return;records.set(owner,{...current,[key]:value});listeners.forEach(fn=>fn());}
  return {workbench,set};
}
