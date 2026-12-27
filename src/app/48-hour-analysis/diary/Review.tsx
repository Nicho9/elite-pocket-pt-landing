import { useState } from "react";
import { type Food, type Workout, energy, round, scale } from "@/lib/analysis/diary";
import { Icon } from "./Brand";
import { MealTotals } from "./Nutrition";
import s from "./app.module.css";

export const blank = (): Food => ({
  food_name:"", portion:"", portion_grams:null, protein_g:NaN, carbs_g:NaN,
  fats_g:NaN, fiber_g:null, calories:NaN,
});
const nutrients = [
  ["protein_g","Protein (g)"],["carbs_g","Carbs (g)"],["fats_g","Fat (g)"],
  ["fiber_g","Fibre (g)"],["calories","Calories (kcal)"],
] as const;
const valueOf = (n:number|null) => n===null||!Number.isFinite(n)?"":n;

export function Ingredients({items, update, search}:{
  items:Food[]; update:(rows:Food[])=>void; search:()=>void;
}) {
  const [expanded,setExpanded]=useState(items.findIndex(i=>!i.food_name));
  const [bases,setBases]=useState(items);
  const [nutrition,setNutrition]=useState(expanded);
  function replace(i:number, next:Food, reset=true) {
    const rows=items.slice();rows[i]=next;update(rows);
    if(reset) setBases(prev=>items.map((row,j)=>j===i?next:prev[j]??row));
  }
  function adjust(i:number, factor:number) {
    const base=bases[i]??items[i];
    if(factor<=0 || !Number.isFinite(factor)) return;
    if(base.portion_grams) {
      replace(i,scale(base,round(base.portion_grams*factor)),false);
    } else {
      const row={...base,portion:factor===1?base.portion:factor+" × "+base.portion};
      for(const [k] of nutrients) if(base[k]!==null) row[k]=round(base[k]*factor);
      replace(i,row,false);
    }
  }
  function add() {
    const rows=[...items,blank()];setExpanded(items.length);setNutrition(items.length);setBases(rows);update(rows);
  }
  return <>
    <MealTotals items={items}/>
    <div className={s.line}>
      <h3>Ingredients</h3>
      {items.length<20 && <div className={s.tools}>
        <button type="button" className={s.chip} onClick={search}><Icon name="search"/> Search</button>
        <button type="button" className={s.chip} onClick={add}><Icon name="add"/> Add Item</button>
      </div>}
    </div>
    {items.map((row,i)=>{
      const open=expanded===i, base=bases[i]??row;
      const grams=base.portion_grams;
      const multiplier=grams && row.portion_grams ? row.portion_grams/grams :
        row.portion===base.portion?1:Number(row.portion.split(" × ")[0])||1;
      const ready=Number.isFinite(row.calories);
      return <section className={s.ingredient} key={i}>
        <button type="button" className={s.ingredientTitle} aria-expanded={open} onClick={()=>setExpanded(open?-1:i)}>
          <span>{row.food_name||"Ingredient "+(i+1)}<small>{row.portion||"Set serving size"}</small></span>
          <b>{valueOf(row.calories)||0} kcal</b><Icon name={open?"expand_less":"expand_more"}/>
        </button>
        {open&&<div className={s.inside}>
          <label>Food name<input maxLength={120} value={row.food_name} onChange={e=>replace(i,{...row,food_name:e.target.value})}/></label>
          <div className={s.pair}>
            <label>Portion<input placeholder="1 serving" maxLength={80} value={row.portion} onChange={e=>replace(i,{...row,portion:e.target.value})}/></label>
            <label>Weight (g)<input type="number" inputMode="decimal" step="any" min="0.1" value={row.portion_grams??""}
              onChange={e=>{
                const g=Number(e.target.value);
                if (g>0 && grams && Number.isFinite(base.calories)) replace(i,scale(base,g),false);
                else replace(i,{...row,portion_grams:g||null},!grams);
              }}/></label>
          </div>
          {ready && <div className={s.line}>
            <span>Quantity</span>
            <div className={s.stepper}>
              <button type="button" aria-label="Decrease quantity" disabled={multiplier<=0.25} onClick={()=>adjust(i,Math.round((multiplier-0.25)*100)/100)}><Icon name="remove"/></button>
              <input aria-label="Quantity" type="number" step="any" min="0.01" max="1000" required
                key={String(multiplier)} defaultValue={Math.round(multiplier*100)/100} onBlur={e=>{
                  const amount=Number(e.currentTarget.value);
                  if(amount>0 && amount<=1000 && amount!==Math.round(multiplier*100)/100) adjust(i,amount);
                }}/>×
              <button type="button" aria-label="Increase quantity" onClick={()=>adjust(i,Math.round((multiplier+0.25)*100)/100)}><Icon name="add"/></button>
            </div>
          </div>}
          <details open={nutrition===i} onToggle={e=>{if(e.currentTarget.open) setNutrition(i); else if(nutrition===i) setNutrition(-1)}}>
            <summary>Nutrition per portion</summary>
            <div className={s.numbers}>
              {nutrients.map(([key,label])=><label key={key}>{label}
                <input type="number" inputMode="decimal" min={0} step="any" value={valueOf(row[key])} placeholder={key==="fiber_g"?"Optional":"0"}
                  onChange={e=>{
                    const next={...row,[key]:e.target.value===""?(key==="fiber_g"?null:NaN):Number(e.target.value)};
                    if(key!=="calories") next.calories=energy(next);
                    replace(i,next);
                  }}/>
              </label>)}
            </div>
            <small>Calories update from your macros. You can enter the label value instead.</small>
          </details>
          <button type="button" className={s.remove} onClick={()=>{
            const rows=items.filter((_,j)=>j!==i);
            setBases(rows);setExpanded(-1);setNutrition(-1);update(rows);
          }}><Icon name="delete_outline"/> Remove ingredient</button>
        </div>}
      </section>;
    })}
  </>;
}

export function WorkoutReview({draft}:{draft:Partial<Workout>&{review?:boolean;reason?:string}}) {
  const [lines,setLines]=useState(draft.details?.split("\n").filter(Boolean)??[]);
  const [edit,setEdit]=useState(-1);
  const [effort,setEffort]=useState(draft.rpe);
  return <>
    <section className={s.card}>
      <label>Workout or activity<input name="title" defaultValue={draft.title} placeholder="Strength training" required maxLength={100}/></label>
      <div className={s.pair}>
        <label>Start time<input type="time" required name="time" defaultValue={draft.time??new Date().toTimeString().slice(0,5)}/></label>
        <label>Duration (min)<input type="number" inputMode="numeric" required min={1} max={1440} name="minutes" defaultValue={draft.minutes}/></label>
      </div>
      <fieldset className={s.effort}><legend>Effort (1–10)</legend>
        {Array.from({length:10},(_,i)=><label key={i}><input type="radio" name="rpe" required checked={effort===i+1}
          value={i+1} onChange={()=>setEffort(i+1)}/><span>{i+1}</span></label>)}
      </fieldset>
      <div className={s.line}><small>Easy</small><small>Maximum effort</small></div>
    </section>
    {draft.review&&<p className={s.notice}><Icon name="info_outline"/> {draft.reason || "Check each exercise and confirm what you completed."}</p>}
    <div className={s.line}><h2>Exercises</h2><button className={s.chip} type="button" onClick={()=>{setEdit(lines.length);setLines([...lines,""])}}><Icon name="add"/> Add exercise</button></div>
    <input type="hidden" name="details" value={lines.map(l=>l.trim()).filter(Boolean).join("\n")}/>
    {lines.map((line,i)=>{
      const [name,...details]=line.split(" · ");
      return <section className={s.card} key={i}>
        {edit===i?<label>Exercise and results<textarea aria-label="Exercise and results" rows={3} autoFocus placeholder="Squats, 3 sets × 8 reps at 50 kg" value={line} onChange={e=>setLines(lines.map((v,j)=>i===j?e.target.value:v))}/></label>:
          <><h3><Icon name="fitness_center"/> {name||"Exercise"}</h3>{!!details.length&&<p>{details.join(" · ")}</p>}</>}
        <div className={s.tools}>
          <button type="button" className={s.change} onClick={()=>setEdit(edit===i?-1:i)}>
            <Icon name={edit===i?"check":"edit"}/>{edit===i?"Done":"Change exercise"}
          </button>
          <button type="button" className={s.remove} aria-label="Remove exercise" onClick={()=>{setLines(lines.filter((_,j)=>i!==j));setEdit(-1)}}><Icon name="delete_outline"/></button>
        </div>
      </section>;
    })}
    {!lines.length&&<p>Add the exercises you completed, or just log your activity and duration.</p>}
  </>;
}
