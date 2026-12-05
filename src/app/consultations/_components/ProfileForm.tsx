"use client";

import {TextField, Check, SelectField} from "./Fields";
import styles from "../../admin/consultations/Consultation.module.css";
import type {Profile} from "../../../lib/consultations/database";
import {consentChoices} from "../../../lib/consultations/database";

export const consentLabels = ["Privacy acknowledgement", "Assessment-data processing", "Physical body composition assessment", "Metabolic assessment", "Newsletter and marketing (optional)", "Sensitive assessment summary by email (optional)", "Encrypted PDF attachment (optional)"];

const goals = [
  "Lose body fat",
  "Build muscle",
  "Improve fitness",
  "Improve health",
  "Improve sports performance",
  "Understand my metabolism"
];

export default function ProfileForm({consents=[],onConsent,live}:{
  consents?:boolean[];
  onConsent?:(index:number,value:boolean)=>void;
  live:{
    profile:Profile;
    email:string;
    enabled:boolean;
    busy:boolean;
    onChange:(p:Partial<Profile>)=>void;
    saveProfile:()=>void;
    saveConsents:()=>void;
  }
}) {
  const p=live.profile;
  const disabled=live.busy;

  function dropdown(
    key:'dailyActivity'|'trainingExperience'|'trainingType',
    label:string,
    options:string[]
  ){
    const values=Array.from(new Set([
      ...options,...(p[key]?[p[key]]:[])
    ]));
    return <SelectField label={label} value={p[key]}
      onChange={v=>live.onChange({[key]:v})}
      disabled={disabled}>
      <option value="">Select</option>
      {values.map(v=><option key={v} value={v}>{v}</option>)}
    </SelectField>;
  }

  function screening(
    key:'healthScreening'|'medications'|'recentIllness',
    label:string
  ){
    const value=p[key];
    const answer=!value?'':value==='No'?'No':'Yes';
    return <div key={key}>
      <SelectField label={label} value={answer}
        disabled={disabled}
        onChange={v=>live.onChange({
          [key]:v==='Yes'?'Yes — ':v
        })}>
        <option value="">Select</option>
        <option value="No">No</option>
        <option value="Yes">Yes</option>
      </SelectField>
      {answer==='Yes'&&<TextField
        label="Please provide details"
        value={value.startsWith('Yes — ')?value.slice(6):value}
        onChange={v=>live.onChange({[key]:'Yes — '+v})}
        disabled={disabled}
        multiline/>}
    </div>;
  }

  const screeningComplete=(
    ['healthScreening','medications','recentIllness'] as const
  ).every(key=>p[key].trim()&&p[key].trim()!=='Yes —');

  return <div>
    <section className={styles.panel}>
      <h2>Before we begin</h2>
      <p>Please review our <a href="/privacy"
        target="_blank" rel="noreferrer">privacy notice</a>.</p>
      {consentChoices.slice(0,5).map((choice,index)=>
        <Check key={choice.purpose}
          label={choice.label}
          checked={consents[index]??false}
          onChange={value=>onConsent?.(index,value)}
          disabled={live.busy}/>
      )}

    </section>

    <section className={styles.panel}>
      <h2>About you</h2>
      <div className={styles.fields}>
        {([
          ['firstName','First name'],
          ['surname','Surname'],
          ['phone','Phone number'],
          ['dateOfBirth','Date of birth']
        ] as const).map(([key,label])=>
          <TextField key={key} label={label}
            type={key==='dateOfBirth'?'date':
              key==='phone'?'tel':'text'}
            value={p[key]}
            onChange={v=>live.onChange({[key]:v})}
            disabled={disabled}/>
        )}
        <SelectField label="Sex for assessment calculations"
          value={p.equationSex??''}
          onChange={v=>live.onChange({
            equationSex:v===''?null:v as Profile['equationSex']
          })}
          disabled={disabled}>
          <option value="">Select</option>
          <option value="male">Male</option>
          <option value="female">Female</option>
        </SelectField>
        <TextField label="Occupation" value={p.occupation}
          onChange={v=>live.onChange({occupation:v})}
          disabled={disabled}/>
      </div>
    </section>

    <section className={styles.panel}>
      <h2>Lifestyle &amp; goals</h2>
      <div className={styles.fields}>
        {dropdown('dailyActivity','Daily activity',[
          'Mostly seated','Lightly active',
          'Moderately active','Very active'
        ])}
        {dropdown('trainingExperience','Training experience',[
          'Beginner','Intermediate','Advanced'
        ])}
        {dropdown('trainingType','Main training type',[
          'None','Strength training','Functional fitness',
          'Endurance','Sports','Mixed training','Other'
        ])}
        <SelectField label="Training sessions per week"
          value={p.trainingFrequency===null?'':String(p.trainingFrequency)}
          onChange={v=>live.onChange({
            trainingFrequency:v===''?null:Number(v)
          })}
          disabled={disabled}>
          <option value="">Select</option>
          {Array.from(new Set([
            ...Array.from({length:15},(_,i)=>i),
            ...(p.trainingFrequency===null?[]:[p.trainingFrequency])
          ])).map(n=>
            <option key={n} value={n}>{n}</option>
          )}
        </SelectField>
      </div>
      <h3>What are your goals?</h3>
      {Array.from(new Set([...goals,...p.goals]))
        .filter(Boolean).map(goal=>
        <Check key={goal} label={goal}
          checked={p.goals.includes(goal)}
          disabled={disabled}
          onChange={checked=>live.onChange({
            goals:checked?
              [...p.goals,goal]:
              p.goals.filter(g=>g!==goal)
          })}/>
      )}
    </section>

    <section className={styles.panel}>
      <h2>Health screening</h2>
      <p className={styles.small}>
        Please tell us about anything relevant to your
        assessment. Do not change prescribed medication.
      </p>
      <div className={styles.fields}>
        {screening('healthScreening',
          'Any relevant health conditions?')}
        {screening('medications',
          'Taking any relevant medications?')}
        {screening('recentIllness',
          'Have you been unwell recently?')}
      </div>
      <button className={styles.primary}
        disabled={disabled||!consents[0]||!consents[1]||!p.firstName.trim()||
          !p.surname.trim()||!p.dateOfBirth||
          !p.equationSex||!screeningComplete}
        onClick={live.saveProfile}>
        Complete registration
      </button>
    </section>
  </div>;
}
