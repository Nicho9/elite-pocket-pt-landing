import { useEffect, useRef, useState } from "react";
import {
  type Entry,
  entrySchema,
  type Food,
  type Meal,
  meals,
  type Workout,
} from "@/lib/analysis/diary";
import { startVoice } from "./voice";
import { request } from "../Access";
import Image from "next/image";
import { Icon, Masthead, type Glyph } from "./Brand";
import { blank, Ingredients, WorkoutReview } from "./Review";
import s from "./app.module.css";

type Result = {
  items?: Food[];
  mealName?:string;
  remaining?: number;
  workout?: { title: string; details: string; review: boolean };
};
type Method = Entry["source"];
async function resize(file: File) {
  if (!file.type.startsWith("image/") || file.size > 18000000) {
    throw Error("Please select a photo under 18 MB.");
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error("Try a JPEG, PNG or a screenshot.");
  });
  const factor = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * factor);
  canvas.height = Math.round(bitmap.height * factor);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.83);
}
export default function Editor({ scope, day, kind, existing, busy, save, cancel, available, spent }: {
  scope: string;
  day: 0 | 1;
  kind: Entry["kind"];
  existing?: Entry;
  busy: boolean;
  save: (entry: Entry) => void;
  cancel: () => void;
  available: number;
  spent: (remaining: number) => void;
}) {
  const food = kind === "food", current = existing?.kind === "food" ? existing : null;
  const [meal, setMeal] = useState<Meal["meal"]>(current?.meal ?? "Breakfast");
  const [mode, setMode] = useState<Method|null>(existing?.source ?? null);
  const [adding,setAdding]=useState(false);
  const [mealName,setMealName]=useState(current?.mealName??"");
  const [time,setTime]=useState(existing?.time??new Date().toTimeString().slice(0,5));
  const [items, setItems] = useState<Food[]>(current?.items ?? []);
  const [results, setResults] = useState<Food[] | null>(null);
  const [draft, setDraft] = useState<(Partial<Workout>&{review?:boolean}) | null>(
    existing?.kind === "exercise" ? existing : null,
  );
  const [text, setText] = useState(""), [photo, setPhoto] = useState("");
  const [error, setError] = useState(""), [waiting, setWaiting] = useState(false);
  const [phase, setPhase] = useState<"idle" | "starting" | "listening" | "transcribing">("idle");
  const listening = phase === "listening";
  const field = useRef<HTMLTextAreaElement>(null);
  const voice = useRef<ReturnType<typeof startVoice> | null>(null);
  const camera=useRef<HTMLInputElement>(null), library=useRef<HTMLInputElement>(null);
  const [id] = useState(() => existing?.id ?? crypto.randomUUID());
  const reviewing = !adding && (items.length > 0 || draft !== null || mode==="manual");
  useEffect(()=>{window.scrollTo(0,0)},[mode,reviewing]);
  useEffect(() => () => voice.current?.cancel(), []);
  useEffect(() => {
    if (phase !== "idle" && field.current) field.current.scrollTop = field.current.scrollHeight;
  }, [text, phase]);
  function dictate() {
    if (listening) return voice.current?.stop();
    if (phase !== "idle") return;
    voice.current?.cancel();
    voice.current = startVoice(scope, available, {
      phase: setPhase,
      error: setError,
      spent,
      // Replace only this recording's provisional suffix on each update.
      transcript: words => setText(words ? (text + (text && !/\s$/.test(text) ? " " : "") + words.trimStart()).slice(0, 2500) : text),
    });
  }
  function review(rows: Food[]) {
    setAdding(false);
    setItems(rows);
    setResults(null);
    setError("");
    setPhoto("");
    setText("");
  }
  function choose(method: Method|null) {
    voice.current?.cancel();
    setPhase("idle");
    setMode(method);
    setMealName("");
    review(food && method === "manual" ? [blank()] : []);
    setDraft(null);
  }
  async function analyze(method: Method, image=photo) {
    if (waiting) return;
    setError("");
    setWaiting(true);
    try {
      const data = await request<Result>("analyze", {
        scope,
        method,
        kind,
        meal,
        value: method === "photo" ? image : text,
      });
      if (data.remaining !== undefined) spent(data.remaining);
      if (data.workout) {
        setDraft(data.workout);
        setPhoto("");
        setText("");
      } else if (method === "search" || method === "estimate") {
        setResults(data.items ?? []);
        if(!adding) setMode(method);
      } else {
        setMealName(data.mealName??"");
        review(data.items ?? []);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWaiting(false);
    }
  }
  const search=adding||mode==="search"||mode==="estimate";
  const methods: [Method,Glyph,string,string][] = food ? [
    ["photo","photo_camera_back","Take Food Photo","Upload a meal photo, review the analysis and confirm your log."],
    ["voice","mic_none","Tell Me Your Meal","Speak your meal, review the foods and confirm your log."],
    ["search","search","Search Food","Find foods and build your meal."],
    ["manual","edit_note","Manual Entry","Enter your own foods and portions."],
  ] : [
    ["photo","camera_alt","Take Picture","Photograph a whiteboard or upload a workout screenshot."],
    ["voice","mic_none","Tell Me Your Workout","Describe your workout by voice or text."],
    ["manual","edit_note","Manual Entry","Log your activity and exercises."],
  ];
  function back() {
    if(busy||waiting) return;
    if(adding) return review(items);
    if(existing||!mode) return cancel();
    choose(null);
  }
  async function pick(file?:File) {
    if(!file) return;
    setError("");
    try {
      const image = await resize(file);
      setPhoto(image);
      if (food && available>0) await analyze("photo",image);
    } catch(e) { setError((e as Error).message); }
  }
  const name = food ? (reviewing?mode==="manual"?"Manual Entry":"Review Meal":search?"Search Food":mode==="photo"?"Take Food Photo":"Voice Meal Log")
    : reviewing?mode==="manual"?"Log Workout":"Review Workout":mode==="photo"?"Take Picture":"Tell Me Your Workout";
  const canAnalyze=available>0;
  const spinner=<span className={s.spinner} role="status" aria-label="Analysing" />;
  const timing=<div className={s.timing}>
    {meals.map(m=><button type="button" aria-pressed={meal===m} key={m} onClick={()=>setMeal(m)}>{m.replace("-workout"," Workout")}</button>)}
  </div>;
  return <div className={s.shell}>
    {!food||!mode?<Masthead back={back}/>:null}
    <div className={s.log}>
      {mode && (food?<div className={s.logTitle}>
        <button type="button" aria-label="Back" onClick={back}><Icon name="arrow_back"/></button><h1>{name}</h1>
      </div>:<h1>{name}</h1>)}
      <fieldset disabled={waiting||busy}>
        {!mode ? <>
          {!food&&<><h1>Log Other Workout</h1><p>Choose how you want to add your workout.</p></>}
          <div className={s.heroPhoto}>
            <Image src={food?"/assessment/log_food_hero_v2.png":"/assessment/elite_pocket_pt_log_other_workout_hero.png"} alt="" fill priority sizes="(max-width: 650px) 94vw, 590px"/>
            {food&&<h1>Log Food</h1>}
          </div>
          <section className={food?s.methodCard:s.workMethods}>
            {!food&&<h2>Choose how to log</h2>}
            <p>{food?"Choose the fastest way to log your intake and pick the method that best matches what you ate.":"Add a workout from a photo, describe it or build it manually."}</p>
            {methods.map(([key,icon,title,body])=><button type="button" key={key} onClick={()=>choose(key)} className={s.method}>
              <i><Icon name={icon}/></i>
              <span><strong>{title}</strong><small>{body}</small></span>
              <Icon name={food?"arrow_forward":"chevron_right"}/>
            </button>)}
          </section>
        </> : !reviewing ? <>
          {food && <><h2>{search?"Search and build your meal":mode==="photo"?"Photo review":"Log a meal by voice"}</h2>
            <p>{search?"Search for foods, add multiple items to one meal, then adjust serving sizes.":mode==="photo"?"Upload a meal photo, review the result, then confirm your log.":"Speak naturally, review the foods, then confirm before you log."}</p>
            {mode!=="voice"&&timing}</>}
          {search?<form className={s.search} onSubmit={e=>{e.preventDefault();void analyze("search")}}>
            <label>Search<input aria-label="Find a food" placeholder="Chicken, rice, broccoli, whey…" value={text} minLength={2} maxLength={80} required onChange={e=>{setResults(null);setText(e.target.value)}}/></label>
            <button className={s.primary}>{waiting?spinner:"Search"}</button>
          </form>:mode==="photo"?<>
            <input hidden type="file" accept="image/*" capture="environment" ref={camera} aria-label="Take photo" onChange={e=>{void pick(e.target.files?.[0]);e.target.value=""}}/>
            <input hidden type="file" accept="image/*" ref={library} aria-label="Upload image" onChange={e=>{void pick(e.target.files?.[0]);e.target.value=""}}/>
            {photo?<div className={s.blueCard}>
              <div className={waiting?s.scan:undefined}><Image src={photo} width={540} height={330} unoptimized className={s.preview} alt="Selected for analysis"/></div>
              <button className={s.primary} type="button" disabled={!canAnalyze} onClick={()=>analyze("photo")}>{waiting?<>{spinner}{food?"Analysing meal…":"Analyzing workout…"}</>:food?"Analyse photo":"Analyze Workout"}</button>
              <button className={s.link} type="button" onClick={()=>setPhoto("")}>Choose another photo</button>
            </div>:food?<section className={s.blueCard}>
              <i><Icon name="photo_camera_back"/></i><h2>Add a meal photo</h2>
              <p>Take a new photo or choose one from your library for nutrition analysis.</p>
              <button className={s.primary} onClick={()=>camera.current?.click()}><Icon name="camera_alt"/>Take Photo</button>
              <button className={s.secondary} onClick={()=>library.current?.click()}><Icon name="photo_library"/>Choose Photo</button>
            </section>:<>
              <button className={s.method} onClick={()=>camera.current?.click()}><i><Icon name="camera_alt"/></i><span><strong>Take Picture</strong><small>Use your camera to photograph a whiteboard or written workout.</small></span></button>
              <button className={s.method} onClick={()=>library.current?.click()}><i><Icon name="photo_library"/></i><span><strong>Upload Picture</strong><small>Choose a workout screenshot or photo from your device.</small></span></button>
            </>}
          </>:<section className={s.voice}>
            <div className={s.line}><i><Icon name="mic_none"/></i><div><h2>{food?"Tell Me Your Meal":"Voice input"}</h2>
              <p>{food?"Say what you ate, rough portions and anything important like sauces, oils or drinks.":"Speak naturally, then make any edits."}</p></div></div>
            <small>Speak for up to 60 seconds. Recordings are sent to OpenAI for transcription. You can also type below.</small>
            <button className={s.primary} type="button" data-recording={listening} onClick={dictate} disabled={phase !== "idle" && !listening}>
              <Icon name={listening?"stop":"mic_none"}/>{listening?"Stop Listening":phase==="starting"?"Starting microphone…":phase==="transcribing"?"Transcribing…":food?"Start Listening":"Speak Workout"}
            </button>
            {error && <p role="alert">{error}</p>}
            <label>{food?"Transcript":"Workout Description"}
              <textarea ref={field} readOnly={phase!=="idle"} aria-label={food?"Describe your meal":"Describe your workout"} rows={6} value={text} maxLength={2500} onChange={e=>setText(e.target.value)}
                placeholder={food?"Example: grilled chicken wrap, medium fries and a diet coke":"Example: 3 sets of 5 back squats at 100 kg, followed by a 500 m row"}/>
            </label>
            <div className={s.line}><small role="status">{listening?"Listening… Tap Stop Listening when you’re done.":phase==="starting"?"Waiting for microphone…":phase==="transcribing"?"Transcribing…":"Review and edit before analysis."}</small>
              {text&&phase==="idle"&&<button className={s.link} onClick={()=>setText("")}>Clear</button>}</div>
            <button className={s.secondary} disabled={!canAnalyze||!text.trim()||phase!=="idle"} onClick={()=>analyze("voice")}>{waiting?<>{spinner}{!food&&"Analyzing Workout…"}</>:food?"Analyze Meal":"Analyze Workout"}</button>
          </section>}
          {search&&<>
            {results?.map((f,i)=><button key={i} className={s.method} type="button" onClick={()=>review([...items,f])}>
              <span><strong>{f.food_name}</strong><small>{f.portion} · {f.calories} kcal</small><small>P {f.protein_g}g · C {f.carbs_g}g · F {f.fats_g}g</small></span><i><Icon name="add"/></i>
            </button>)}
            {results&&<>{!results.length&&<p>No matching foods found.</p>}
              {canAnalyze&&<button className={s.secondary} onClick={()=>analyze("estimate")}>Estimate other portions with AI</button>}</>}
            <div className={s.line}><h2>Current {meal}</h2><span className={s.chip}>{items.length} items</span></div>
            {items.length?<button className={s.secondary} onClick={()=>review(items)}>Review meal</button>:<p className={s.snapshot}>No foods added yet.</p>}
          </>}
          {!canAnalyze&&(!search||results)&&<p role="status" className={s.notice}>AI analysis is unavailable or the limit has been reached. You can still use manual entry{food?" or food search":""}.</p>}
        </>:<form className={s.review} onSubmit={event=>{
          event.preventDefault();
          const data=new FormData(event.currentTarget);
          const row=entrySchema.safeParse({id,day,kind,source:mode,time:food?time:data.get("time"),
            ...(food?{meal,mealName,items}:{title:data.get("title"),minutes:Number(data.get("minutes")),rpe:Number(data.get("rpe")),details:data.get("details")})});
          if(!row.success){
            const issue=row.error.issues[0];
            setError(food?"Check ingredient "+(Number(issue.path[1]??0)+1)+". Enter a name, portion and valid nutrition values.":"Check your workout, duration and effort before saving.");
            return;
          }
          setError("");save(row.data);
        }}>
          {food ? <>
            {timing}
            <div className={s.mealLine}>
              <label>Meal Name<input value={mealName} maxLength={100} onChange={e=>setMealName(e.target.value)} placeholder="Optional"/></label>
              <label>Time<input type="time" value={time} required onChange={e=>setTime(e.target.value)}/></label>
            </div>
            <Ingredients items={items} update={setItems} search={()=>{setText("");setResults(null);setAdding(true)}}/>
          </>:<WorkoutReview draft={draft??{}}/>}
          <button className={s.primary} disabled={food&&!items.length}>{food?"Log Food":"Save Workout"}</button>
        </form>}
      </fieldset>
      {error&&(mode!=="voice"||reviewing||search)&&<p role="alert">{error}</p>}
    </div>
  </div>;
}
