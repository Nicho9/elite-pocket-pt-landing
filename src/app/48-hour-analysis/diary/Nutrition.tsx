import { type Food, type Profile, round, type summary } from "@/lib/analysis/diary";
import { predictions } from "@/lib/consultations/science";
import s from "./app.module.css";

export function MealTotals({ items }: { items: Food[] }) {
  const sum = (field: "calories"|"protein_g"|"carbs_g"|"fats_g"|"fiber_g") =>
    round(items.reduce((n,item)=>n+(item[field]||0),0));
  return <section className={s.snapshot} aria-label="Meal totals">
    <div className={s.line}><strong>Meal totals</strong><b>{Math.round(sum("calories"))} kcal</b></div>
    <div className={s.mini}>
      <div>Protein<b>{sum("protein_g")}g</b></div><div>Carbs<b>{sum("carbs_g")}g</b></div>
      <div>Fats<b>{sum("fats_g")}g</b></div>
      {items.length>0 && items.every(i=>i.fiber_g!==null)&&<div>Fibre<b>{sum("fiber_g")}g</b></div>}
    </div>
  </section>;
}

export function Nutrition({ totals:t, profile }: { totals:ReturnType<typeof summary>; profile:Profile }) {
  // Only the recorded macro split is available. There is no subscriber plan for guests.
  const contributions=[t.protein*4, t.carbs*4-(t.fibre??0)*2, t.fat*9];
  const total=contributions.reduce((a,b)=>a+b,0);
  const share=contributions.map(x=>total?100*x/total:0);
  const resting=predictions({
    sex:profile.sex==="other"?null:profile.sex, age:profile.age, weightKg:profile.weightKg, heightCm:profile.heightCm,
    waistCm:null,hipCm:null,restingHeartRate:null,systolic:null,diastolic:null,
    skinfolds:{chest:[],midaxillary:[],triceps:[],subscapular:[],abdominal:[],suprailiac:[],thigh:[]},
  },null).value?.mifflin;
  return <section className={s.card}>
    <div className={s.line}>
      <div><h2>Daily Nutrition</h2><p>{t.food.length ? "Your recorded energy split by macronutrient." : "Log a meal to see your calories and macros."}</p></div>
      <div className={s.ring} style={total?{background:`conic-gradient(#0950d1 0 ${share[0]}%,#139654 0 ${share[0]+share[1]}%,#f5a623 0)`}:undefined}>
        <div><strong>{t.kcal}</strong>kcal</div>
      </div>
    </div>
    <div className={s.pills}><span>{t.food.length} {t.food.length===1?"meal":"meals"}</span><span>{t.minutes} min exercise</span>
      {t.fibre!==null && <span>{t.fibre}g fibre</span>}
    </div>
    {["Protein","Carbs","Fat"].map((label,i)=><div className={s.macro} key={label}>
      <div className={s.line}><strong>{label}</strong><span>{[t.protein,t.carbs,t.fat][i]}g {total>0&&<small> · {Math.round(share[i])}%</small>}</span></div>
      <div className={s.track}><span style={{width:share[i]+"%"}}/></div>
    </div>)}
    {resting && <details className={s.about}><summary>About your energy figures</summary>
      <p>Your estimated resting energy use is {Math.round(resting).toLocaleString("en-GB")} kcal per day, before activity. The ring shows how your logged food energy is split. It does not set a calorie target.</p></details>}
  </section>;
}
