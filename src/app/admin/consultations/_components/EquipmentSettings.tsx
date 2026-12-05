"use client";

import {useEffect,useState} from "react";
import {NumberField,TextField,SelectField} from "../../../consultations/_components/Fields";
import styles from "../Consultation.module.css";

type Equipment={
  equipmentId:string;
  calibrationRecordId:string;
  instrumentMaximumMm:number|null;
};

type Provenance=Equipment&{
  landmarkProtocolVersion:string;
  measuredAt:string;
};

export function dubaiCurrentTime(){
  const parts=new Intl.DateTimeFormat("en-GB",{
    timeZone:"Asia/Dubai",
    year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23"
  }).formatToParts(new Date());
  const get=(key:string)=>parts.find(p=>p.type===key)?.value??"";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function CurrentTimeField({label,value,onChange}:{
  label:string;value:string;onChange:(v:string)=>void;
}){
  return <div>
    <TextField label={label} type="datetime-local"
      value={value} onChange={onChange}/>
    <button type="button" className={styles.button}
      style={{marginTop:8}}
      onClick={()=>onChange(dubaiCurrentTime())}>
      Use current time
    </button>
    <p className={styles.small}>Dubai local time</p>
  </div>;
}

export function RecordingDuration({value,onChange,planned}:{
  value:number|null;onChange:(v:number|null)=>void;
  planned:number|null;
}){
  const presets=[10,15,20,25,30,35,40,45,60];
  const [custom,setCustom]=useState(
    value!==null&&!presets.includes(value/60)
  );

  return <div>
    <SelectField label="Actual recording duration"
      value={custom?"custom":value===null?"":String(value)}
      onChange={v=>{
        setCustom(v==="custom");
        onChange(v==="custom"||v===""?null:Number(v));
      }}>
      <option value="">Select actual duration</option>
      {presets.map(n=><option key={n} value={n*60}>
        {n} minutes
      </option>)}
      <option value="custom">Custom duration</option>
    </SelectField>
    {custom&&<NumberField label="Actual duration (seconds)"
      value={value} onChange={onChange}/>}
    <p className={styles.small}>
      Planned: {planned??30} minutes.
      Confirm actual recording duration.
    </p>
  </div>;
}

export default function EquipmentSettings({value,onChange}:{
  owner:string;value:Provenance;
  onChange:(patch:Partial<Provenance>)=>void;
}){
  useEffect(()=>{
    const patch:Partial<Provenance>={};

    if(!value.equipmentId)
      patch.equipmentId="MEDca Skinfold Caliper";

    if(!value.calibrationRecordId)
      patch.calibrationRecordId="Not independently verified";

    if(value.instrumentMaximumMm===null)
      patch.instrumentMaximumMm=70;

    if(!value.landmarkProtocolVersion)
      patch.landmarkProtocolVersion="jp7-seven-site";

    if(!value.measuredAt)
      patch.measuredAt=dubaiCurrentTime();

    if(Object.keys(patch).length)
      onChange(patch);
  },[value,onChange]);

  return <section className={styles.panel}>
    <h2>Measurement details</h2>
    <p className={styles.small}>
      {value.equipmentId || "MEDca Skinfold Caliper"}
      {" · "}
      Jackson–Pollock seven-site
    </p>
    <CurrentTimeField label="Measurement time"
      value={value.measuredAt}
      onChange={v=>onChange({measuredAt:v})}/>
    <p className={styles.small}>
      Calibration: {value.calibrationRecordId || "Not independently verified"}.
    </p>
  </section>;
}
