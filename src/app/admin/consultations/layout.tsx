import type { ReactNode } from "react";
import styles from "./Consultation.module.css";

export default function ConsultationLayout({ children }: { children: ReactNode }) {
  return <div className={styles.admin}>{children}</div>;
}
