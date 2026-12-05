"use client";
import type {Anthropometry,MetabolicSession,AssessmentInterpretation} from "../../../../lib/consultations/contracts";
import {deviceFields,skinfoldSites} from "../../../../lib/consultations/contracts";
import type {ReportSnapshot} from "../../../../lib/consultations/reportTypes";
import {representative,siteGuidance,display} from "../../../../lib/consultations/science";
import {NumberField,TextField,SelectField,Check,Metric,Issues} from "../../../consultations/_components/Fields";
import styles from "../Consultation.module.css";
import SkinfoldDiagram from "./SkinfoldDiagram";
import AssessmentAnalysis from "./AssessmentAnalysis";
import CalibreAssessmentGuide from "./CalibreAssessmentGuide";
import {CurrentTimeField,RecordingDuration} from "./EquipmentSettings";
export default function MeasurementSections({a,report,activeTab,setBody,setSession,setInterpretation,plan,onCompleteCalibre}:{
 a:{body:Anthropometry;metabolic:MetabolicSession;interpretation:AssessmentInterpretation};report:ReportSnapshot;activeTab:string;
 setBody:(patch:Partial<Anthropometry>)=>void;setSession:(patch:Partial<MetabolicSession>)=>void;setInterpretation:(patch:Partial<AssessmentInterpretation>)=>void;
 onCompleteCalibre:()=>void;
  plan:{appointmentMinutes:number|null;recordingMinutes:number|null};onPlanChange?:(key:"appointmentMinutes"|"recordingMinutes",value:number|null)=>void;
}){const body=report.body.value,skinfold=report.skinfold.value;return <>
    {activeTab==="Body composition"&&<><div className={styles.panel}><h2>Body measurements</h2><div className={styles.fields}><SelectField label="Sex for calculation" value={a.body.sex??""} onChange={v=>setBody({sex:v as Anthropometry["sex"]})}><option value="">Missing</option><option value="male">Male equation</option><option value="female">Female equation</option></SelectField>{([["age","Age at assessment (years)"],["weightKg","Bodyweight (kg)"],["heightCm","Height (cm)"],["waistCm","Waist (cm)"],["hipCm","Hip (cm)"],["restingHeartRate","Resting heart rate (optional, bpm)"],["systolic","Systolic pressure (optional, mmHg)"],["diastolic","Diastolic pressure (optional, mmHg)"]] as const).map(([key,label])=><NumberField key={key} label={label} value={a.body[key]} onChange={v=>setBody({[key]:v})}/>)}</div><p className={styles.small}>Waist: midpoint between lowest palpable rib and iliac crest. Hip: widest buttock circumference. Height in cm, weight in kg. Record consistent landmarks and equipment.</p></div>
      <div className={styles.three}><Metric label="Sum of seven skinfolds" value={skinfold?`${display(skinfold.sumMm)} mm`:"Incomplete"} kind="Independent longitudinal measurement"/><Metric label="Estimated body fat" value={body?`${display(body.bodyFatPercent)}%`:"Unavailable"} kind="JP7 + Siri estimate"/><Metric label="Fat-free mass" value={body?`${display(body.fatFreeKg)} kg`:"Unavailable"} kind="Not skeletal muscle mass"/></div><details className={styles.panel}>
      <summary>Calculation checks and scientific limitations</summary>
      <Issues errors={report.body.errors} warnings={report.body.warnings}/>
    </details>
      <details className={styles.panel}><summary>Skinfold measurement protocol</summary><p className={styles.small}>Proposed 2 mm repeatability SOP. Right side, upright; maintain the pinch, place the caliper approximately 1 cm from the fingers and read after 1–2 seconds. Rotate sites. Caliper-specific range and final operational protocol still require approval.</p></details>
      <div className={styles.grid}>{skinfoldSites.map(site=>{const readings=a.body.skinfolds[site],rep=representative(readings);return <section className={styles.panel} key={site}><h2 style={{textTransform:"capitalize"}}>{site}</h2><SkinfoldDiagram site={site} sex={a.body.sex}/><div className={styles.readings}>{readings.map((v,i)=><NumberField key={i} label={`Reading ${i+1} (mm)`} value={v} onChange={value=>setBody({skinfolds:{...a.body.skinfolds,[site]:readings.map((old,j)=>j===i?value:old)}})}/>)}</div><p className={styles.small}>Representative: {rep.value?`${display(rep.value.mm)} mm · readings ${rep.value.indices.map(i=>i+1).join(" & ")}`:"Repeat / incomplete"}</p>{readings[0]!=null&&readings[1]!=null&&<Issues errors={rep.errors}/>}<button className={styles.button} disabled={readings.length>=30||readings.some(v=>v===null)} onClick={()=>setBody({skinfolds:{...a.body.skinfolds,[site]:[...readings,null]}})}>Additional reading</button></section>;})}</div></>}
    
    {activeTab==="Calibre"&&
      <CalibreAssessmentGuide
        session={a.metabolic}
        report={report}
        onChange={setSession} onComplete={onCompleteCalibre}
      />}

    {activeTab==="Interpretation"&&
      <AssessmentAnalysis report={report} onImport={setInterpretation}/>}
    {activeTab==="Interpretation"&&<section className={styles.panel}><h2>Professional interpretation of findings</h2><p className={styles.muted}>Explain the scientific results, their limitations and assessment follow-up. The consultation does not include nutrition strategies, calorie prescriptions, macronutrient targets or individual training programmes. Those belong to separate paid app or VIP coaching services.</p>{(["bodyComposition","restingMetabolism","fuelUtilisation","limitations","followUp"] as const).map(key=><div key={key} style={{marginBottom:20}}><TextField label={{bodyComposition:"Body composition interpretation",restingMetabolism:"Resting metabolism interpretation",fuelUtilisation:"Fuel utilisation interpretation",limitations:"Assessment limitations",followUp:"Assessment follow-up"}[key]} value={report.interpretation[key]} multiline onChange={v=>setInterpretation({[key]:v})}/></div>)}</section>}
  </>;
}
