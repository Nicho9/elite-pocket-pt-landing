"use client";

import {useEffect,useState} from "react";
import type {MetabolicSession} from "../../../../lib/consultations/contracts";
import {deviceFields as allDeviceFields} from "../../../../lib/consultations/contracts";

const hiddenDeviceFields = new Set<string>([
  "averageKcalMin",
  "peakKcalMin",
  "rer",
  "carbPercent",
  "peakFatPercent",
  "peakCarbPercent",
  "fatKcal",
  "carbKcal",
  "averageMinuteVolume",
  "averageTidalVolume",
  "peakTidalVolume",
  "respiratoryUniformity",
  "tidalUniformity"
]);

const deviceFields = allDeviceFields.filter(
  ([key]) => !hiddenDeviceFields.has(key)
);
import type {ReportSnapshot} from "../../../../lib/consultations/reportTypes";
import {calibreProtocolVersion,display} from "../../../../lib/consultations/science";
import {NumberField,TextField,SelectField,Metric,Issues} from "../../../consultations/_components/Fields";
import {CurrentTimeField,RecordingDuration,dubaiCurrentTime} from "./EquipmentSettings";
import styles from "../Consultation.module.css";

const stages=[
  "Client preparation",
  "Device preparation",
  "Resting assessment",
  "Calibre results",
  "RMR analysis",
  "Review results",
  "Complete assessment"
];

const preparation=[
  "Fasting preparation reviewed",
  "No exercise on testing day",
  "No caffeine or stimulants on testing day"
];

const conditions=[
  "Quiet and comfortable environment",
  "No direct airflow",
  "Client relaxed and reclined or lying down"
];

const calibration=[
  "Device cleaned according to manufacturer instructions",
  "Calibration completed",
  "Sensor stabilisation completed",
  "Mask fit and seal checked"
];

function Checklist({items,value,onChange}:{
  items:string[];
  value:string;
  onChange:(v:string)=>void;
}){
  const lines=value.split("\n");

  return <div className={styles.fields}>
    {items.map(item=>{
      const current=lines.find(line=>line.startsWith(item+": "));
      return <SelectField key={item} label={item}
        value={current?.slice(item.length+2)??""}
        onChange={v=>onChange([
          ...lines.filter(line=>line&&!line.startsWith(item+": ")),
          ...(v?[item+": "+v]:[])
        ].join("\n"))}>
        <option value="">Select</option>
        <option value="Yes">Yes</option>
        <option value="No">No</option>
        <option value="Unknown">Unknown</option>
      </SelectField>;
    })}
  </div>;
}

function allConfirmed(items:string[],value:string){
  return items.every(item=>value.split("\n").includes(item+": Yes"));
}

export default function CalibreAssessmentGuide({
  session,report,onChange,onComplete
}:{
  session:MetabolicSession;
  report:ReportSnapshot;
  onChange:(patch:Partial<MetabolicSession>)=>void;
  onComplete:()=>void;
}){
  const [step,setStep]=useState(0);
  const [started,setStarted]=useState<number|null>(null);
  const [elapsed,setElapsed]=useState(0);
  const methodPrefix="Calibre analysis method: ";
  const methodLine=session.coachNotes.split("\n")
    .find(line=>line.startsWith(methodPrefix));
  const method=methodLine?.slice(methodPrefix.length)??"";
  const reviewNotes=session.coachNotes.split("\n")
    .filter(line=>!line.startsWith(methodPrefix)).join("\n");
  const [low,setLow]=useState<number|null>(null);
  const [high,setHigh]=useState<number|null>(null);

  useEffect(()=>{
    if(started===null)return;
    const tick=()=>setElapsed(
      Math.max(0,Math.floor((Date.now()-started)/1000))
    );
    tick();
    const timer=window.setInterval(tick,1000);
    return ()=>window.clearInterval(timer);
  },[started]);

  const targetSeconds=session.actualDurationSeconds??1800;
  const remaining=Math.max(0,targetSeconds-elapsed);
  const clock=(n:number)=>
    `${Math.floor(n/60)}:${String(n%60).padStart(2,"0")}`;

  function change(patch:Partial<MetabolicSession>){
    if("device" in patch || "actualDurationSeconds" in patch){
      const device={...session.device,...patch.device};
      const seconds="actualDurationSeconds" in patch
        ?patch.actualDurationSeconds
        :session.actualDurationSeconds;
      const total=device.totalKcal;

      patch={
        ...patch,
        device:{
          ...device,
          averageKcalMin:
            typeof seconds==="number" &&
            Number.isFinite(seconds) &&
            seconds>0 &&
            typeof total==="number" &&
            Number.isFinite(total) &&
            total>=0
              ?total*60/seconds
              :null
        }
      };
    }
    const invalidatesAnalysis=[
      "actualDurationSeconds","measuredAt","type","device"
    ].some(key=>Object.prototype.hasOwnProperty.call(patch,key));

    onChange({
      ...patch,
      ...(invalidatesAnalysis?{
        analysisStartSeconds:null,
        analysisEndSeconds:null,
        analysisAverageKcalMin:null,
        coachNotes:reviewNotes,
        evidence:{
          source:"unavailable",
          reference:"",
          vo2CvPercent:null,
          vco2CvPercent:null
        }
      }:{}),
      qualityReviewed:(
        invalidatesAnalysis ||
        ["analysisStartSeconds","analysisEndSeconds",
         "analysisAverageKcalMin","protocolVersion",
         "preparation","conditions","calibration",
         "preparationConfirmed","calibrationConfirmed"]
          .some(key=>Object.prototype.hasOwnProperty.call(patch,key))
      ) ? false : (patch.qualityReviewed??session.qualityReviewed)
    });
  }

  function chooseMethod(v:string){
    change({
      coachNotes:[
        v?methodPrefix+v:"",
        reviewNotes
      ].filter(Boolean).join("\n"),
      protocolVersion:calibreProtocolVersion,
      analysisStartSeconds:v==="consistent"?0:null,
      analysisEndSeconds:v==="consistent"
        ?session.actualDurationSeconds:null,
      analysisAverageKcalMin:v==="consistent"
        ?session.device.averageKcalMin:null,
      evidence:{
        ...session.evidence,
        source:"unavailable",
        reference:"",
        vo2CvPercent:null,
        vco2CvPercent:null
      }
    });
  }

  return <section className={styles.panel}>
    <p className={styles.eyebrow}>
      Guided Calibre metabolic assessment
    </p>
    <h2>Step {step+1} of {stages.length} — {stages[step]}</h2>

    <progress value={step+1} max={stages.length}
      style={{width:"100%",height:12,accentColor:"#2479ed"}}/>

    <div className={styles.actions} style={{margin:"20px 0"}}>
      {stages.map((name,i)=>
        <button type="button" key={name}
          className={i===step?styles.primary:styles.button}
          aria-current={i===step?"step":undefined}
          onClick={()=>setStep(i)}>
          {i+1}. {name}
        </button>
      )}
    </div>

    {step===0&&<>
      <h3>Prepare your client</h3>
      <p>Review fasting, exercise and stimulant intake.
      Calibre recommends approximately 14 hours of fasting
      where appropriate. Water is permitted.
      Do not require fasting when medically inappropriate.</p>

      <Checklist items={preparation}
        value={session.preparation}
        onChange={v=>change({
          preparation:v,
          preparationConfirmed:false
        })}/>

      <TextField label="Preparation details and deviations"
        value={session.preparation} multiline
        onChange={v=>change({
          preparation:v,
          preparationConfirmed:false
        })}/>

      <SelectField label="Preparation requirements satisfied"
        value={session.preparationConfirmed?"yes":"no"}
        onChange={v=>change({
          preparationConfirmed:v==="yes"&&
            allConfirmed(preparation,session.preparation)
        })}>
        <option value="no">Not confirmed</option>
        <option value="yes">Confirmed</option>
      </SelectField>
    </>}

    {step===1&&<>
      <h3>Prepare the device and testing environment</h3>

      <Checklist items={calibration}
        value={session.calibration}
        onChange={v=>change({
          calibration:v,
          calibrationConfirmed:false
        })}/>

      <TextField label="Device identifier and calibration details"
        value={session.calibration} multiline
        onChange={v=>change({
          calibration:v,
          calibrationConfirmed:false
        })}/>

      <Checklist items={conditions}
        value={session.conditions}
        onChange={v=>change({
          conditions:v,
          preparationConfirmed:false
        })}/>

      <SelectField label="Calibration and device preparation confirmed"
        value={session.calibrationConfirmed?"yes":"no"}
        onChange={v=>change({
          calibrationConfirmed:v==="yes"&&
            allConfirmed(calibration,session.calibration)
        })}>
        <option value="no">Not confirmed</option>
        <option value="yes">Confirmed</option>
      </SelectField>

      <SelectField label="Client preparation and testing conditions confirmed"
        value={session.preparationConfirmed?"yes":"no"}
        onChange={v=>change({
          preparationConfirmed:v==="yes"&&
            allConfirmed(preparation,session.preparation)&&
            allConfirmed(conditions,session.conditions)
        })}>
        <option value="no">Not confirmed</option>
        <option value="yes">Confirmed</option>
      </SelectField>
    </>}

    {step===2&&<>
      <h3>Conduct the resting assessment</h3>
      <p>Start the recording in the Calibre app.
      Ask the client to remain relaxed and minimise movement
      and conversation throughout the recording.</p>

      <CurrentTimeField label="Recording start time"
        value={session.measuredAt}
        onChange={v=>change({measuredAt:v})}/>

      <SelectField label="Session type" value={session.type}
        onChange={v=>change({
          type:v as MetabolicSession["type"]
        })}>
        <option value="resting">Resting</option>
        <option value="practice">Practice</option>
        <option value="exercise">Exercise</option>
      </SelectField>

      <div style={{textAlign:"center",padding:30}}>
        <p>Recording timer</p>
        <strong style={{fontSize:64,fontVariantNumeric:"tabular-nums"}}>
          {clock(remaining)}
        </strong>
        <p>Elapsed: {clock(elapsed)}</p>

        <div className={styles.actions}
          style={{justifyContent:"center"}}>
          <button type="button" className={styles.primary}
            disabled={started!==null}
            onClick={()=>{
              setElapsed(0);
              setStarted(Date.now());
              change({
                measuredAt:dubaiCurrentTime()
              });
            }}>Start timer</button>

          <button type="button" className={styles.button}
            disabled={started===null}
            onClick={()=>{
              if(started!==null)
                setElapsed(Math.max(0,Math.floor((Date.now()-started)/1000)));
              setStarted(null);
            }}>
            Stop timer
          </button>
        </div>

        <p className={styles.small}>
          This timer is a coaching aid. It does not control
          Calibre or verify the device recording.
        </p>
      </div>

      <RecordingDuration
        value={session.actualDurationSeconds}
        planned={30}
        onChange={v=>{
          setStarted(null);
          setElapsed(0);
          change({actualDurationSeconds:v});
        }}/>
    </>}

    {step===3&&<>
      <h3>Enter your Calibre results</h3>
      <p>Open the completed recording in the Calibre app.
      Enter the displayed values using the units shown below.
      Leave unavailable measurements blank.</p>

      <div className={styles.fields}>
        {deviceFields.map(([key,label,unit])=>
          <NumberField key={key}
            label={`${label} (${unit})`}
            value={session.device[key]??null}
            onChange={v=>change({
              device:{...session.device,[key]:v},
              ...(key==="averageKcalMin"?{
                analysisAverageKcalMin:null
              }:{})
            })}/>
        )}
      </div>

      <Issues errors={report.deviceIssues}/>

      <p className={styles.small}>
        CSV import will be enabled after the actual export
        format has been verified.
      </p>
    </>}

    {step===4&&<>
      <h3>Review the energy expenditure graph</h3>
      <p>Open the Calibre session graph and identify its pattern.
      Do not estimate missing measurements.</p>

      <SelectField label="Recording pattern"
        value={method} onChange={chooseMethod}>
        <option value="">Select analysis method</option>
        <option value="consistent">Consistent recording</option>
        <option value="plateau">Initial decline followed by plateau</option>
        <option value="variable">Peaks and valleys</option>
      </SelectField>

      {method==="consistent"&&<>
        <p>Use the calculated session-average calorie burn rate
        only after confirming the recording is consistent.</p>
        <Metric label="Session average"
          value={`${display(session.device.averageKcalMin,3)} kcal/min`}
          kind="Calculated from total calories and duration"/>
        <button type="button" className={styles.button}
          onClick={()=>change({
            analysisStartSeconds:0,
            analysisEndSeconds:session.actualDurationSeconds,
            analysisAverageKcalMin:session.device.averageKcalMin
          })}>Use session average</button>
      </>}

      {method==="plateau"&&<>
        <p>Exclude the initial decline. Identify the stable
        portion of the recording and enter its actual average.</p>
        <div className={styles.fields}>
          <NumberField label="Plateau start (minutes)"
            value={session.analysisStartSeconds===null?null:
              session.analysisStartSeconds/60}
            onChange={v=>change({
              analysisStartSeconds:v===null?null:v*60
            })}/>
          <NumberField label="Plateau end (minutes)"
            value={session.analysisEndSeconds===null?null:
              session.analysisEndSeconds/60}
            onChange={v=>change({
              analysisEndSeconds:v===null?null:v*60
            })}/>
          <NumberField label="Plateau average (kcal/min)"
            value={session.analysisAverageKcalMin}
            onChange={v=>change({analysisAverageKcalMin:v})}/>
        </div>
      </>}

      {method==="variable"&&<>
        <p>Calibre describes a midpoint method for variable
        recordings. This is not a verified steady-state average.
        Use it as an exploratory estimate only.</p>

        <div className={styles.fields}>
          <NumberField label="Lowest observed rate (kcal/min)"
            value={low} onChange={setLow}/>
          <NumberField label="Highest observed rate (kcal/min)"
            value={high} onChange={setHigh}/>
        </div>

        <Metric label="Exploratory midpoint estimate"
          value={low!==null&&high!==null&&low>0&&high>=low
            ?`${display((low+high)/2*1440,0)} kcal/day`
            :"Unavailable"}
          kind="Not eligible for the verified assessment result"/>

        <p>Repeat the recording if a defensible resting
        estimate cannot be obtained.</p>
      </>}

      {(method==="consistent"||method==="plateau")&&<>
        <TextField label="Calibre recording reference"
          value={session.evidence.reference}
          onChange={v=>change({
            evidence:{
              ...session.evidence,
              reference:v,
              source:"device_window_report"
            }
          })}/>

        <Metric label="Provisional RMR estimate"
          value={session.analysisAverageKcalMin!==null&&
            session.analysisAverageKcalMin>0
            ?`${display(session.analysisAverageKcalMin*1440,0)} kcal/day`
            :"Unavailable"}
          kind="Selected kcal/min × 1,440"/>
      </>}
    </>}

    {step===5&&<>
      <h3>Professional review</h3>

      <TextField label="Recording quality, graph pattern and limitations"
        value={reviewNotes} multiline
        onChange={v=>change({
          coachNotes:[
            method?methodPrefix+method:"",
            v
          ].filter(Boolean).join("\n")
        })}/>

      <SelectField label="Recording quality reviewed"
        value={session.qualityReviewed?"yes":"no"}
        onChange={v=>onChange({
          qualityReviewed:v==="yes",
          ...(v==="yes" && session.measuredAt &&
              !session.evidence.reference.trim() ? {
            evidence:{
              ...session.evidence,
              source:"device_window_report",
              reference:`Manually transcribed Calibre session — ${session.measuredAt}`
            }
          }:{})
        })}>
        <option value="no">Not confirmed</option>
        <option value="yes">Confirmed</option>
      </SelectField>

      <div className={styles.three}>
        <Metric label="Calibre-derived RMR estimate"
          value={report.rmr.value===null?"Unavailable":
            `${display(report.rmr.value,0)} kcal/day`}
          kind="Not independently verified steady-state RMR"/>
        <Metric label="Fat utilisation"
          value={session.device.fatPercent===null?"Unavailable":
            `${display(session.device.fatPercent)}%`}
          kind="Device-reported"/>
        <Metric label="Carbohydrate utilisation"
          value={session.device.carbPercent===null?"Unavailable":
            `${display(session.device.carbPercent)}%`}
          kind="Device-reported"/>
      </div>

      <Issues errors={report.rmr.errors}/>
      <Issues errors={report.deviceIssues}/>
    </>}

    {step===6&&<>
      <h3>Assessment review</h3>
      <Metric label="Calibre-derived RMR estimate"
        value={report.rmr.value===null?"Unavailable":
          `${display(report.rmr.value,0)} kcal/day`}
        kind="Subject to professional interpretation"/>

      <Issues errors={report.rmr.errors}
        warnings={report.rmr.warnings}/>

      <p>Review the results and outstanding limitations,
      then save and continue to professional interpretation.</p>
    </>}

    <div className={styles.actions} style={{marginTop:30}}>
      <button type="button" className={styles.button}
        disabled={step===0}
        onClick={()=>setStep(step-1)}>Back</button>
      {step===stages.length-1?
        <button type="button" className={styles.primary}
          onClick={onComplete}>
          Save &amp; continue to interpretation
        </button>:
        <button type="button" className={styles.primary}
          onClick={()=>setStep(step+1)}>Continue</button>}
    </div>
  </section>;
}
