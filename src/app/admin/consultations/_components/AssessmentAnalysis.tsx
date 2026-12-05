"use client";

import {useState} from 'react';
import type {ReportSnapshot} from '../../../../lib/consultations/reportTypes';
import type {AssessmentInterpretation} from '../../../../lib/consultations/contracts';
import styles from '../Consultation.module.css';

const keys=[
  'bodyComposition',
  'restingMetabolism',
  'fuelUtilisation',
  'limitations',
  'followUp'
] as const;

export default function AssessmentAnalysis({
  report,onImport
}:{
  report:ReportSnapshot;
  onImport:(value:AssessmentInterpretation)=>void;
}){
  const [input,setInput]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');

  function analysisText(){
    const data={
      calculationVersions:report.versions,
      assessmentStatus:'Provisional — professional review required',
      lifestyle:{
        activity:report.profile.activity,
        training:report.profile.training
      },
      measurements:report.raw,
      skinfoldResults:report.skinfold,
      bodyComposition:report.body,
      predictedRestingEnergy:report.predicted,
      restingMetabolismEstimate:report.rmr,
      deviceMeasurements:report.device,
      deviceValidationIssues:report.deviceIssues,
      recordingQuality:report.quality,
      metabolicComparisons:report.comparisons
    };

    return `ELITE POCKET PT — PROFESSIONAL ASSESSMENT ANALYSIS

Act as a sports-science and performance-nutrition assessment analyst.

Interpret the supplied measurements and deterministic calculations using evidence-based scientific reasoning.

REQUIREMENTS:
- Explain body composition, fat mass and fat-free mass.
- Interpret available resting metabolic rate estimates according to their recorded methodology and quality limitations. Do not describe Calibre-derived estimates as independently validated steady-state RMR.
- Compare measured and predicted resting energy where available.
- Explain device-reported fuel utilisation cautiously.
- Distinguish measured, estimated and predicted results.
- Identify missing data and scientific limitations.
- Do not invent measurements or alter calculations.
- Do not diagnose medical conditions.
- Do not prescribe calories, macronutrients, diets or training programmes.
- Provide assessment-related follow-up only.
- Use clear professional British English.
- Address the client directly using "you".
- Return valid JSON only, without Markdown.
- Each field must contain a string of at most 2000 characters.

Required JSON structure:
{
  "bodyComposition": "",
  "restingMetabolism": "",
  "fuelUtilisation": "",
  "limitations": "",
  "followUp": ""
}

ASSESSMENT DATA:
${JSON.stringify(data,null,2)}`;
  }

  function download(){
    const blob=new Blob([analysisText()],{
      type:'text/plain;charset=utf-8'
    });
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;
    link.download='elite-pocket-pt-assessment-analysis.txt';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setMessage('Assessment analysis file exported.');
    setError('');
  }

  async function copy(){
    try{
      await navigator.clipboard.writeText(analysisText());
      setMessage('Assessment data and AI instructions copied.');
      setError('');
    }catch{
      setError('Clipboard unavailable. Use Download instead.');
    }
  }

  function importAnalysis(){
    setError('');
    setMessage('');
    try{
      const cleaned=input.trim()
        .replace(/^```(?:json)?\s*/i,'')
        .replace(/\s*```$/,'');
      const parsed=JSON.parse(cleaned);

      if(!parsed||typeof parsed!=='object'||
        Array.isArray(parsed)||
        Object.keys(parsed).length!==keys.length||
        keys.some(k=>typeof parsed[k]!=='string'||
          !parsed[k].trim()||parsed[k].length>2000)){
        throw new Error('Invalid interpretation');
      }

      const result=Object.fromEntries(
        keys.map(k=>[k,parsed[k]])
      ) as AssessmentInterpretation;

      if(!window.confirm(
        'Replace the current interpretation with this AI-generated draft?'
      ))return;

      onImport(result);
      setInput('');
      setMessage(
        'Analysis imported. Review and edit all five sections before approval.'
      );
    }catch{
      setError(
        'Invalid analysis format. Paste the complete JSON response containing all five interpretation fields.'
      );
    }
  }

  return <section className={styles.panel}>
    <p className={styles.eyebrow}>Assessment intelligence</p>
    <h2>AI-assisted analysis</h2>
    <p className={styles.muted}>
      Export your assessment results for AI interpretation,
      then import the analysis for professional review.
    </p>

    <div className={styles.actions}>
      <button className={styles.primary} onClick={()=>void copy()}>
        Copy for AI analysis
      </button>
      <button className={styles.button} onClick={download}>
        Download assessment data
      </button>
    </div>

    <p className={styles.small}>
      Direct identifiers are excluded. Measurements remain
      sensitive health information. Use only an approved AI
      service with appropriate data-processing authorisation.
      Results are provisional until professionally reviewed.
    </p>

    <details style={{marginTop:24}}>
      <summary>Import AI interpretation</summary>
      <label className={styles.field} style={{marginTop:16}}>
        Paste the AI-generated JSON response
        <textarea value={input}
          onChange={e=>setInput(e.target.value)}
          maxLength={30000}
          placeholder="Paste analysis here..."
          style={{minHeight:180}}/>
      </label>
      <button className={styles.primary}
        disabled={!input.trim()}
        onClick={importAnalysis}>
        Import analysis
      </button>
    </details>

    {message&&<p role="status" className={styles.notice}>{message}</p>}
    {error&&<p role="alert" className={styles.notice}>{error}</p>}
  </section>;
}
