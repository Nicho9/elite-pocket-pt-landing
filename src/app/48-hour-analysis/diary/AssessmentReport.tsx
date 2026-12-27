import Image from "next/image";
import {barWidth, type Comparison, displayValue, type Report} from "@/lib/analysis/diary";
import {ComparisonBars} from "../../consultations/_components/ReportView";
import base from "../../admin/consultations/Consultation.module.css";
import s from "./report.module.css";

function SectionTitle({icon,children}:{icon:"nutrition"|"training"|"recovery";children:string}){
  return <h2><span className={s.icon}><Image src={"/hero/coaching-icons/"+icon+".png"} width={20} height={20} alt=""/></span>{children}</h2>
}

function PairedBars({rows,label}:{rows:Comparison[],label:string}){
  const max=Math.max(...rows.flatMap(row=>row.values.map(n=>n??0)));
  return <div role="group" aria-label={label}>
    <div className={s.legend}><span>Day 1</span><span>Day 2</span></div>
    {rows.map(row=><div key={row.label} className={s.pair}>
      <strong>{row.label}</strong>
      {row.values.map((n,i)=><div className={s.series} key={i}>
        <span className={base.bar} aria-hidden="true">{n!==null&&<span style={{width:barWidth(n,max)+"%"}}/>}</span>
        <span><span className="sr-only">Day {i+1} </span>{n===null?"—":displayValue(n)+" g"}</span>
      </div>)}
    </div>)}
  </div>
}

export default function AssessmentReport({report:r}:{report:Report}){
  const [intro,...observations]=r.sections;
  const [energy,protein]=r.nutrients;
  return <article className={s.report} aria-label="48-hour nutrition and exercise analysis">
    <header className={s.masthead}>
      <div className={s.brand}><Image src="/app-tutorials-logo.png" width={72} height={48} alt=""/>Elite Pocket PT</div>
      <div className={s.kicker}>48-hour nutrition &amp; exercise analysis</div>
      <h1>{r.title}</h1>
      <div>{r.dates.join(" – ")} <span aria-hidden="true"> · </span> {r.goal}</div>
    </header>
    <div className={s.content}>
      <section className={s.card}>
        <h2>Executive summary</h2>
        <div className={s.stats}>
          <div><b>{displayValue(energy.average)}</b>kcal per day</div>
          <div><b>{displayValue(protein.average)} g</b>protein per day</div>
          <div><b>{r.activity.length?r.minutes+" min":"—"}</b>exercise logged</div>
        </div>
        <p>{intro.body}</p>
      </section>
      <section className={s.card}>
        <SectionTitle icon="nutrition">Your nutrition</SectionTitle>
        <table className={base.table} aria-label="Daily nutrition and averages">
          <thead><tr><th scope="col">Nutrient</th><th scope="col">Day 1</th><th scope="col">Day 2</th><th scope="col">Average</th></tr></thead>
          <tbody>{r.nutrients.map(row=><tr key={row.label}>
            <th scope="row">{row.label} <small>{row.unit}</small></th>
            {row.values.map((v,i)=><td key={i}>{displayValue(v)}</td>)}<td>{displayValue(row.average)}</td>
          </tr>)}</tbody>
        </table>
        {r.nutrients.some(n=>n.average===null)&&<small>— indicates incomplete nutrient data.</small>}
        <div className={s.charts}>
          <div><h3>Energy intake</h3>
            <ComparisonBars items={energy.values.map((value,i)=>({label:"Day "+(i+1),value}))} unit="kcal"/>
          </div>
          <div><h3>Macronutrients</h3>
            <PairedBars rows={r.nutrients.slice(1,4)} label="Macronutrients in grams"/>
          </div>
        </div>
      </section>
      {r.protein.length>0&&<section className={s.card}>
        <SectionTitle icon="nutrition">Protein by meal</SectionTitle>
        <PairedBars rows={r.protein} label="Protein by meal type in grams"/>
        <small>Totals combine entries of the same meal type. A dash means no entry was logged.</small>
      </section>}
      <section className={s.card}>
        <SectionTitle icon="training">Exercise and activity</SectionTitle>
        <table className={base.table+" "+s.activity} aria-label="Recorded exercise">
          <thead><tr><th scope="col">Day</th><th scope="col">Activity</th><th scope="col">Minutes</th><th scope="col">Effort</th></tr></thead>
          <tbody>{r.dates.map((date,i)=>{
            const workouts=r.activity.filter(w=>w.day===i);
            return workouts.length?workouts.map((w,j)=><tr key={date+j}>
              <th scope="row">Day {i+1}</th><td>{w.title}<small> · {w.time}</small></td><td>{w.minutes}</td><td>{w.rpe}/10</td>
            </tr>):<tr key={date}><th scope="row">Day {i+1}</th><td colSpan={3}>No workout logged</td></tr>
          })}</tbody>
        </table>
      </section>
      <section className={s.card}>
        <SectionTitle icon="recovery">Your coaching observations</SectionTitle>
        {observations.map(note=><div key={note.heading} className={s.note}><h3>{note.heading}</h3><p>{note.body}</p></div>)}
      </section>
      <section className={s.priorities}>
        <div className={s.kicker}>Your three priorities</div>
        <h2>What to try next</h2>
        <ol>{r.actions.map((a,i)=><li key={i}><span aria-hidden="true">{i+1}</span>{a}</li>)}</ol>
      </section>
      <footer>Automated educational analysis using Coach Mike’s approach. Two days of entries cannot establish your usual intake or progress. This is not a medical assessment.</footer>
    </div>
  </article>
}
