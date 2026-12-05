import type {ReactNode} from 'react';
import type {Profile,Consent} from '../../../../lib/consultations/database';
import styles from '../Consultation.module.css';

type Props={
  profile:Partial<Profile>;
  email:string;
  consents?:Consent[];
  actions?:ReactNode;
};

function Detail({label,value}:{label:string;value?:string|number|null}){
  if(value===undefined||value===null||String(value).trim()==='')return null;
  return <div className={styles.profileDetail}>
    <dt>{label}</dt><dd>{value}</dd>
  </div>;
}

function Screening({label,value}:{label:string;value?:string}){
  const answer=value?.trim();
  const clear=answer?.toLowerCase()==='no';
  return <div className={styles.screeningRow}>
    <span>{label}</span>
    <strong className={!answer?styles.profileMissing:
      clear?styles.profileClear:styles.profileFlag}>
      {answer||'Not answered'}
    </strong>
  </div>;
}

export default function ClientProfileCard({
  profile:p,email,consents,actions
}:Props){
  const name=[p.firstName,p.surname].filter(Boolean).join(' ')||'Consultation client';
  const initials=[p.firstName,p.surname]
    .filter(Boolean).map(v=>v!.charAt(0).toUpperCase()).join('')||'C';

  const dob=p.dateOfBirth?new Date(p.dateOfBirth+'T00:00:00Z'):null;
  const now=new Date();
  let age:number|null=null;
  if(dob&&!Number.isNaN(dob.getTime())&&dob<=now){
    age=now.getUTCFullYear()-dob.getUTCFullYear();
    if(now.getUTCMonth()<dob.getUTCMonth()||
      (now.getUTCMonth()===dob.getUTCMonth()&&
       now.getUTCDate()<dob.getUTCDate()))age--;
  }

  const consentItems=[
    ['privacy','Privacy acknowledgement'],
    ['assessment_processing','Assessment data'],
    ['physical_assessment','Body composition'],
    ['metabolic_assessment','Metabolic assessment'],
    ['marketing','Newsletter']
  ];

  return <article className={styles.clientProfile}>
    <header className={styles.profileHeader}>
      <div className={styles.profileIdentity}>
        <div className={styles.profileAvatar}>{initials}</div>
        <div>
          <p className={styles.eyebrow}>Consultation client</p>
          <h2>{name}</h2>
          <p className={styles.muted}>
            {[age!==null?`${age} years`:null,
              p.equationSex==='male'?'Male':
              p.equationSex==='female'?'Female':null]
              .filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>
      {actions}
    </header>

    <div className={styles.profileGrid}>
      <section className={styles.profileSection}>
        <h3>Personal details</h3>
        <dl>
          <Detail label="Email" value={email}/>
          <Detail label="Phone" value={p.phone}/>
          <Detail label="Date of birth" value={
            dob&&!Number.isNaN(dob.getTime())?
            dob.toLocaleDateString('en-GB',{
              day:'numeric',month:'long',year:'numeric',
              timeZone:'UTC'
            }):undefined
          }/>
          <Detail label="Occupation" value={p.occupation}/>
        </dl>
      </section>

      <section className={styles.profileSection}>
        <h3>Lifestyle &amp; training</h3>
        <dl>
          <Detail label="Daily activity" value={p.dailyActivity}/>
          <Detail label="Experience" value={p.trainingExperience}/>
          <Detail label="Training type" value={p.trainingType}/>
          <Detail label="Sessions per week" value={p.trainingFrequency}/>
          <Detail label="Dietary habits" value={p.dietaryHabits}/>
        </dl>
      </section>

      <section className={styles.profileSection}>
        <h3>Personal goals</h3>
        <div className={styles.goalTags}>
          {p.goals?.filter(Boolean).map((goal,i)=>
            <span key={i} className={styles.goalTag}>{goal}</span>
          )}
          {!p.goals?.length&&<p className={styles.small}>No goals recorded.</p>}
        </div>
      </section>

      <section className={styles.profileSection}>
        <h3>Health screening</h3>
        <Screening label="Health conditions" value={p.healthScreening}/>
        <Screening label="Medications" value={p.medications}/>
        <Screening label="Recent illness" value={p.recentIllness}/>
        {p.preparation&&<Screening label="Preparation" value={p.preparation}/>}
      </section>

      <section className={styles.profileConsent}>
        <h3>Consent status</h3>
        <div className={styles.consentGrid}>
          {consentItems.map(([purpose,label])=>{
            const record=consents?.find(c=>c.purpose===purpose);
            return <div key={purpose} className={styles.consentItem}>
              <span>{label}</span>
              <strong className={record?.granted?
                styles.profileClear:styles.profileMissing}>
                {record?.granted?'Confirmed':
                  record?'Not granted':'Not recorded'}
              </strong>
            </div>;
          })}
        </div>
      </section>
    </div>
  </article>;
}
