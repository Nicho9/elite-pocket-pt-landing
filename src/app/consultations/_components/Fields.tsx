import type { ReactNode } from "react";
import styles from "../../admin/consultations/Consultation.module.css";
export function NumberField({ label, value, onChange, step = "any", disabled = false }: { label: string; value: number | null; onChange: (v: number | null) => void; step?: string; disabled?: boolean }) {
  return <label className={styles.field}>{label}<input type="number" step={step} value={value ?? ""} disabled={disabled} onChange={e => onChange(e.target.value === "" ? null : Number(e.target.value))} /></label>;
}
export function TextField({ label, value, onChange, multiline = false, disabled = false, type = "text" }: { label: string; value: string; onChange?: (v: string) => void; multiline?: boolean; disabled?: boolean; type?: string }) {
  return <label className={styles.field}>{label}{multiline ? <textarea aria-label={label} value={value} disabled={disabled} maxLength={2500} onChange={e=>onChange?.(e.target.value)} readOnly={!onChange} /> : <input type={type} value={value} disabled={disabled} maxLength={320} onChange={e=>onChange?.(e.target.value)} readOnly={!onChange} />}</label>;
}
export function SelectField({ label, value, onChange, children, disabled=false }: { label: string; value: string; onChange: (v:string)=>void; children:ReactNode; disabled?:boolean }) { return <label className={styles.field}>{label}<select value={value} onChange={e=>onChange(e.target.value)} disabled={disabled}>{children}</select></label>; }
export function Check({ label, checked, onChange, disabled=false }: {label:string;checked:boolean;onChange:(v:boolean)=>void;disabled?:boolean}) { return <label className={styles.check}><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)} disabled={disabled}/>{label}</label>; }
export function Metric({label,value,kind}:{label:string;value:string;kind:string}) { return <div className={styles.metric}><span>{label}</span><strong>{value}</strong><small>{kind}</small></div>; }
export function Issues({errors,warnings=[]}:{errors:string[];warnings?:string[]}) {
  const uniqueErrors=[...new Set(errors)];
  const uniqueWarnings=[...new Set(warnings)].filter(
    warning=>!uniqueErrors.includes(warning)
  );

  return <>
    {uniqueErrors.length>0&&
      <ul className={styles.issues}>
        {uniqueErrors.map(issue=><li key={issue}>{issue}</li>)}
      </ul>}
    {uniqueWarnings.length>0&&
      <details className={styles.small} style={{marginTop:12}}>
        <summary>Measurement notes and limitations</summary>
        <ul>
          {uniqueWarnings.map(issue=><li key={issue}>{issue}</li>)}
        </ul>
      </details>}
  </>;
}
