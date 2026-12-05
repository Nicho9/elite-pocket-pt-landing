"use client";
import {useEffect,useSyncExternalStore} from 'react';
import {DraftController} from '../../../../lib/consultations/draftController';
import {consultationRequest,registerConsultationCleanup} from '../../../../lib/consultations/client';
import type {Assessment,DraftAck} from '../../../../lib/consultations/database';

const records=new Map<string,DraftController>();
const listeners=new Set<()=>void>();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
const emit=()=>listeners.forEach(listener=>listener());
registerConsultationCleanup(()=>{records.forEach(c=>c.dispose());records.clear();emit();});
export function usePersistentDraft(owner:string,assessment:string){
  const controller=useSyncExternalStore(subscribe,()=>records.get(`${owner}:${assessment}`)??null,()=>null);
  useEffect(()=>{if(!owner||!assessment)return;const key=`${owner}:${assessment}`;let c=records.get(key);
    if(!c){c=new DraftController({load:()=>consultationRequest<Assessment>('assessment',{assessment},owner),save:b=>consultationRequest<DraftAck>('draft',{...b,assessment},owner),online:()=>navigator.onLine,command:()=>crypto.randomUUID()});records.set(key,c);void c.load();}
    emit();
    const online=()=>void c.flush();window.addEventListener('online',online);
    const unload=(e:BeforeUnloadEvent)=>{if(c.state.dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',unload);
    const visibility=()=>{if(document.visibilityState==='hidden')void c.flush();};document.addEventListener('visibilitychange',visibility);
    return()=>{window.removeEventListener('online',online);window.removeEventListener('beforeunload',unload);document.removeEventListener('visibilitychange',visibility);};
  },[owner,assessment]);
  const state=useSyncExternalStore(controller?.subscribe??(()=>()=>{}),()=>controller?.snapshot()??null,()=>null);
  return {controller,state};
}
