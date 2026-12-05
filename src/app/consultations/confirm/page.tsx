import ConsultationVerificationReturn from '../_components/ConsultationVerificationReturn';
import styles from '../Consultations.module.css';

export const metadata={
  title:'Complete your registration | Elite Pocket PT',
  robots:{index:false,follow:false},
  referrer:'no-referrer' as const
};

export default function ConsultationConfirmation(){
  return <main className={styles.page}>
    <div className={styles.container}>
      <h1>Complete your registration</h1>
      <ConsultationVerificationReturn/>
    </div>
  </main>;
}
