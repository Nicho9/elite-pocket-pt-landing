import Link from "next/link";
import RegistrationWorkflow from "../_components/RegistrationWorkflow";
import styles from "../Consultations.module.css";
export const metadata={title:'Consultation registration | Elite Pocket PT',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export const dynamic='force-dynamic';
export default function RegistrationPage() { return <main className={styles.page}><div className={styles.container}><header className={styles.header}><Link href="/consultations" className={styles.brand}>Elite Pocket PT · Consultations</Link></header><section className={styles.section}><p className={styles.eyebrow}>Your consultation profile</p><h1 style={{fontSize:"2.5rem",marginBottom:24}}>Consultation registration</h1><RegistrationWorkflow/></section></div></main>; }
