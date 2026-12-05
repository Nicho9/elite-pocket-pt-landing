"use client";

import {useRef,useState} from "react";
import type {SkinfoldSite,EquationSex} from "../../../../lib/consultations/contracts";
import {siteGuidance} from "../../../../lib/consultations/science";
import styles from "../Consultation.module.css";

export default function SkinfoldDiagram({
  site,sex
}:{
  site:SkinfoldSite;
  sex:EquationSex|null;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [opened,setOpened]=useState(false);

  const filename=site==="chest"?
    sex?`skinfold-chest-${sex}.png`:null:
    `skinfold-${site}.png`;

  function show(){
    setOpened(true);
    dialog.current?.showModal();
  }

  return <>
    <button type="button"
      className={styles.diagramButton}
      onClick={show}>
      <svg width="18" height="18" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.7"
        aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="3"/>
        <circle cx="8.5" cy="8.5" r="1.5"/>
        <path d="m21 16-5-5L5 21"/>
      </svg>
      View diagram
    </button>

    <dialog ref={dialog}
      className={styles.diagramModal}
      aria-label={`${site} measurement guide`}
      onClose={()=>setOpened(false)}
      onClick={e=>{
        if(e.target===e.currentTarget)dialog.current?.close();
      }}>
      {opened&&<div className={styles.diagramContent}>
        <header className={styles.diagramHeader}>
          <h2>{site} measurement guide</h2>
          <button type="button"
            className={styles.diagramClose}
            aria-label="Close diagram"
            onClick={()=>dialog.current?.close()}>
            ×
          </button>
        </header>

        {filename?
          <img
            src={`/consultations/skinfolds/${filename}`}
            alt={`${site} anatomical measurement illustration`}
            className={styles.diagramImage}
          />:
          <p>Select the assessment sex to display the correct chest diagram.</p>
        }

        <p className={styles.diagramGuidance}>
          {siteGuidance[site]}
        </p>
        <p className={styles.small}>
          Illustrative reference — confirm anatomical landmarks before measurement.
        </p>
      </div>}
    </dialog>
  </>;
}
