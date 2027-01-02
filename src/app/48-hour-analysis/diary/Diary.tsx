"use client";
import PublicHeader from "../../_components/PublicHeader";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  diaryInstructions,
  type Diary as RecordState,
  type Entry,
  reviewReady,
  summary,
} from "@/lib/analysis/diary";
import OfferComparison from "../../_components/OfferComparison";
import Access, { ForgetDevice, request } from "../Access";
import { clearBinding, enrol, saveBinding } from "../device";
import Editor from "./Editor";
import AssessmentReport from "./AssessmentReport";
import ProfileForm from "./Profile";
import base from "../analysis.module.css";
import s from "./app.module.css";
import { Icon, Masthead } from "./Brand";
import { MealTotals, Nutrition } from "./Nutrition";

type State = RecordState & { ai: boolean; scope: string };
type Day = 0 | 1;
export default function Diary() {
  const [diary, setDiary] = useState<State | null>(null), [link, setLink] = useState("");
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [day, setDay] = useState<Day>(0),
    [editor, setEditor] = useState<{ kind: Entry["kind"]; entry?: Entry } | null>(null);
  const [confirm, setConfirm] = useState<"submit" | string | null>(null);
  const incoming = useRef<string | null>(null);
  useEffect(() => {
    let mounted = true;
    incoming.current ??= new URLSearchParams(location.hash.slice(1)).get("access");
    const access = incoming.current;
    if (access) {
      history.replaceState(history.state, "", location.pathname);
      queueMicrotask(() => {
        if (mounted) {
          setLink(access);
          setLoading(false);
        }
      });
    } else {
      request<State>("").then((d) => {
        if (mounted) {
          setDiary(d);
          setDay(d.complete[0] ? 1 : 0);
        }
      })
        .catch(() => {}).finally(() => {
          if (mounted) setLoading(false);
        });
    }
    const refresh = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    // A mail app can open the second link in the same diary tab. Fragment
    // navigation does not remount React. Read the fresh link before showing it.
    const refreshLink = () => {
      if (new URLSearchParams(location.hash.slice(1)).has("access")) location.reload();
    };
    window.addEventListener("hashchange", refreshLink);
    window.addEventListener("pageshow", refresh);
    return () => {
      mounted = false;
      window.removeEventListener("hashchange", refreshLink);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  async function change(action: string, payload: object = {}) {
    setBusy(true);
    setError("");
    try {
      const keys = action === "redeem" ? await enrol() : undefined;
      const result = await request<State & { certificate?: string }>(action, {
        publicKey: keys?.publicKey,
        scope: diary?.scope,
        revision: diary?.revision,
        ...payload,
      });
      if (action === "redeem") await saveBinding(keys?.key, result.certificate);
      if (action === "forget") await clearBinding();
      if (action === "exit" || action === "forget") {
        location.replace("/48-hour-analysis");
        return;
      }
      const d = action === "redeem" ? await request<State>("") : result;
      setDiary(d);
      setLink("");
      setEditor(null);
      setConfirm(null);
      if (action === "redeem" || (action === "complete" && d.complete[day] && !d.complete[1 - day])) {
        setDay(d.complete[0] ? 1 : 0);
      }
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (action === "redeem") {
        incoming.current = null;
        setLink("");
      }
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const message = error && <p role="alert">{error}</p>;
  if (loading) return <div className={s.shell} role="status">Opening your diary…</div>;
  if (!diary) return <div className={base.page}>
    <PublicHeader />
    <section className={s.access}>
      <div>
        <div className={s.eyebrow}><Icon name="lock_outline"/> Private diary</div>
        <h1>Your <span>48-hour</span> assessment starts here</h1>
        <p>Record your meals and workouts for two days. See your nutrition as you go and get a personalised report by email.</p>
        {message}
        {link ? <>
          <p>Tap “Open my diary” to verify this browser. Choose “Exit Diary” when you leave so you can return without another link.</p>
          <button data-control="open-diary" className={s.primary} disabled={busy} onClick={()=>change("redeem",{token:link})}>Open my diary <Icon name="arrow_forward"/></button>
        </> : <Access/>}
      </div>
      <div className={s.screens}>{["food","exercise"].map((v,i)=>
        <Image key={v} src={"/assessment/app-"+v+".png"} width={786} height={1704} alt={i?"Log Other Workout in the Elite Pocket PT app":"Log Food in the Elite Pocket PT app"} priority/>
      )}</div>
    </section>
  </div>;
  const { profile, report, entries, complete } = diary;
  const totals = summary(entries, day);
  const exit=()=>{if (!busy) void change("exit")};
  const forget = <div className={s.forget}>
    <ForgetDevice busy={busy} forget={() => void change("forget")} />
  </div>;
  if (report) return <>
    <div className={base.wrap}>
      <div className={base.row}><strong>Elite Pocket PT</strong><button data-control="exit-diary" className={base.link} disabled={busy} onClick={exit}>Exit Diary</button></div>
      <p role="status">Both days submitted. Look for your confirmation now and the full report by email within 24 hours.</p>
      <AssessmentReport report={report}/>{message}{forget}
    </div>
    <OfferComparison placement="promotion" idPrefix="analysis-offers" />
  </>;
  if (!profile) return <div className={s.shell}>
    <Masthead exit={exit}/>
    <ProfileForm save={profile=>change("register",{profile})} busy={busy}/>{message}{forget}
  </div>;
  function open(kind:Entry["kind"],entry?:Entry) {
    setEditor({kind,entry});setConfirm(null);setError("");window.scrollTo(0,0);
  }
  if (editor) return <>
    <Editor scope={diary.scope} day={day} kind={editor.kind} existing={editor.entry} busy={busy}
      available={diary.ai ? diary.remaining : 0}
      spent={remaining=>setDiary({...diary,remaining})}
      cancel={()=>{setEditor(null);setError("");window.scrollTo(0,0)}}
      save={entry=>change("save",{day,entry})}/>
    {message}
  </>;
  return <div className={s.shell}>
    <Masthead exit={exit}/>
    <div className={s.dash}>
      <div className={s.line}>
        <div><h1>Nutrition</h1><p>{profile.name.split(" ")[0]}’s diary</p></div>
        <div className={s.days}>
          {([0,1] as const).map(i=><button key={i} disabled={busy} aria-pressed={day===i}
            onClick={()=>{setDay(i);setConfirm(null);setError("")}}>
            Day {i+1}{complete[i]?" ✓":""}
          </button>)}
        </div>
      </div>
      <p>{diaryInstructions}</p>
      <div className={s.grid}>
        <div>
          <Nutrition totals={totals} profile={profile}/>
          {!complete[day] && <>
            <h2 className={s.groupTitle}>Diary Tools</h2>
            <div className={s.pair}>
              <button className={s.tool} disabled={busy} onClick={()=>open("food")}><i><Icon name="add_circle_outline"/></i>Log Food</button>
              <button className={s.tool} disabled={busy} onClick={()=>open("exercise")}><i><Icon name="fitness_center"/></i>Log Workout</button>
            </div>
          </>}
        </div>
        <div className={s.entries}>
          <h2>Day {day+1} diary</h2>
          {!totals.rows.length && <div className={s.card}>
            <h3>Start with your first meal</h3><p>Include drinks, sauces and snacks. You can leave workouts empty on a rest day.</p>
          </div>}
          {totals.rows.map(e=><article key={e.id} className={s.card}>
            <div className={s.line}>
              <div><small>{e.time} · {e.kind==="food"?e.meal:"Workout"}</small>
                <h3>{e.kind==="food"?e.mealName||e.items.map(i=>i.food_name).join(", "):e.title}</h3></div>
              {!complete[day] && <div className={s.tools}>
                <button aria-label="Edit" disabled={busy} onClick={()=>open(e.kind,e)}><Icon name="edit"/></button>
                <button aria-label="Delete" disabled={busy} onClick={()=>setConfirm(e.id)}><Icon name="delete_outline"/></button>
              </div>}
            </div>
            {e.kind==="food"?<MealTotals items={e.items}/>:<>
              <p>{e.minutes} min · Effort {e.rpe}/10</p><p style={{whiteSpace:"pre-line"}}>{e.details}</p>
            </>}
            {confirm===e.id && <div className={s.line}>
              <button className={s.secondary} disabled={busy} onClick={()=>change("delete",{entryId:e.id,day})}>Confirm deletion</button>
              <button className={s.link} onClick={()=>setConfirm(null)}>Keep entry</button>
            </div>}
          </article>)}
          {!!totals.food.length && <button className={complete[day]?s.secondary:s.primary} disabled={busy}
            onClick={()=>change("complete",{day,done:!complete[day]})}>{complete[day]?"Reopen day ":"Finish day "}{day+1}</button>}
          {reviewReady(diary)&&<div className={s.card}><h2>Ready to send both days?</h2>
            <p>You can reopen a day to make changes. Submitting locks both days and emails your report.</p>
            {confirm==="submit"?<>
              <button data-control="confirm-diary" className={s.primary} disabled={busy} onClick={()=>change("submit",{confirm:true})}>Confirm submission</button>
              <button className={s.link} onClick={()=>setConfirm(null)}>Go back</button>
            </>:<button data-control="submit-diary" className={s.primary} disabled={busy} onClick={()=>setConfirm("submit")}>Submit both days →</button>}
          </div>}
        </div>
      </div>
      {message}{forget}
    </div>
  </div>;
}
