import { useState } from "react";
import { diaryInstructions, goals, profileSchema, round } from "@/lib/analysis/diary";
import { Icon, type Glyph } from "./Brand";
import s from "./app.module.css";

const activity = {
  sedentary: "Sedentary", lightly_active: "Lightly Active", moderately_active: "Moderately Active",
  very_active: "Very Active", extremely_active: "Extremely Active",
};
const sex = {male: "Male", female: "Female", other: "Other"};
const days = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i+1, String(i+1)]));

function Choices({ label, name, options, icons }: {
  label: string; name: string; options: Record<string,string>; icons?: Glyph[];
}) {
  return <fieldset className={s.choice} data-name={name}>
    <legend>{label}</legend>
    <div>{Object.entries(options).map(([value, text], i) =>
      <label key={value}>
        <input type="radio" name={name} value={value} required />
        <span>{icons?.[i] && <Icon name={icons[i]} />}{text}</span>
      </label>
    )}</div>
  </fieldset>;
}

export default function ProfileForm({ save, busy }: { save: (value: object) => void; busy: boolean }) {
  const [imperial, setImperial] = useState(false);
  const [height, setHeight] = useState(""), [inches, setInches] = useState(""), [weight, setWeight] = useState("");
  const [error, setError] = useState("");
  function changeUnits(next: boolean) {
    if (imperial === next) return;
    if (weight) setWeight(String(round(Number(weight) * (next ? 1/0.45359237 : 0.45359237))));
    if (height) {
      const total = round(Number(height)/2.54);
      setHeight(next ? String(Math.floor(total / 12)) : String(round((Number(height)*12+Number(inches))*2.54)));
      setInches(next ? String(round(total%12)) : "");
    }
    setImperial(next);
  }
  return <form data-registration className={s.profile} onSubmit={e=>{
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const age = Number(data.get("age"));
    if (!Number.isInteger(age) || age<18 || age>100) return setError("Enter an age from 18 to 100. This assessment is for adults.");
    if (imperial && (!Number.isInteger(Number(height)) || Number(inches)>=12)) return setError("Enter whole feet and fewer than 12 inches.");
    const parsed=profileSchema.safeParse({
      name: data.get("name"), age, sex:data.get("sex"),
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      heightCm: imperial ? round((Number(height)*12+Number(inches))*2.54) : Number(height),
      weightKg: imperial ? round(Number(weight)*0.45359237) : Number(weight),
      goal:data.get("goal"), dailyActivity:data.get("dailyActivity"),
      sessionsPerWeek:Number(data.get("sessionsPerWeek")), consent:data.has("consent"), newsletter:data.has("newsletter"),
    });
    if (!parsed.success) return setError("Check your name and measurements in the selected units.");
    setError(""); save(parsed.data);
  }}>
    <div className={s.intro}>
      <h1>Let&apos;s personalise your assessment</h1>
      <p>{diaryInstructions}</p>
    </div>
    <div className={s.profileGrid}>
      <section className={s.card}>
        <h2><i><Icon name="person"/></i>Personal Details</h2>
        <div className={s.pair} style={{gridTemplateColumns:"2fr 1fr"}}>
          <label>Full Name<input name="name" required maxLength={80} autoComplete="name" placeholder="Your name"/></label>
          <label>Age<input name="age" required inputMode="numeric" maxLength={3} pattern="[0-9]{2,3}" placeholder="18+" /></label>
        </div>
        <Choices label="Sex" name="sex" options={sex} />
        <div className={s.line}>
          <h2><i><Icon name="bar_chart"/></i>Body Stats</h2>
          <div className={s.units}>
            {["Metric","Imperial"].map((u,i)=><button type="button" key={u} aria-pressed={imperial===!!i} onClick={()=>changeUnits(!!i)}>{u}</button>)}
          </div>
        </div>
        <div className={s.pair}>
          <label>Weight ({imperial?"lb":"kg"})<input name="weightKg" inputMode="decimal" pattern="[0-9]+([.][0-9]+)?" required value={weight} onChange={e=>setWeight(e.target.value)} /></label>
          <div className={s.pair} style={{gridTemplateColumns:imperial?"1fr 1fr":"1fr"}}>
            <label>Height ({imperial?"ft":"cm"})<input name="heightCm" inputMode="decimal" pattern="[0-9]+([.][0-9]+)?" required value={height} onChange={e=>setHeight(e.target.value)}/></label>
            {imperial && <label>Inches<input value={inches} inputMode="decimal" placeholder="0" pattern="[0-9]+([.][0-9]+)?" onChange={e=>setInches(e.target.value)} /></label>}
          </div>
        </div>
      </section>
      <section className={s.card}>
        <h2><i><Icon name="track_changes"/></i>Goals &amp; Activity</h2>
        <Choices label="Primary Goal" name="goal" options={goals} icons={["local_fire_department","fitness_center","bolt","track_changes"]}/>
        <Choices label="Activity Level" name="dailyActivity" options={activity}/>
        <Choices label="Training Days per Week" name="sessionsPerWeek" options={days}/>
      </section>
    </div>
    <div className={s.consent}>
      <label><input type="checkbox" name="consent" required/><span>I’m 18+ and agree to EPPT using my details and diary for an AI-assisted assessment and emailing my report with three coaching options. <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy notice</a></span></label>
      <label><input type="checkbox" name="newsletter"/><span>Email me EPPT tips and offers. Optional, unsubscribe anytime.</span></label>
      {error && <p role="alert">{error}</p>}
      <button className={s.primary} disabled={busy}>Start my 48-hour diary <Icon name="arrow_forward"/></button>
    </div>
  </form>;
}
