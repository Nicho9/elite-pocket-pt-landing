"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getAdminContinuation, managementAreas } from "../../../lib/managementNavigation";
import ManagementIcon from "../_components/ManagementIcon";
import ManagementState from "../_components/ManagementState";
import { useAdminAccess } from "../_components/useAdminAccess";
import styles from "../_components/Management.module.css";

export default function PortalContent() {
  const access = useAdminAccess();
  const searchParams = useSearchParams();
  const continuation = getAdminContinuation(searchParams.get("continue"));

  if (access.status !== "authorized") return <ManagementState error={access.error} onRetry={access.retry} />;

  return (
    <main className={styles.portal}>
      <div className={styles.container}>
        <div className={styles.pageHeading}>
          <div><p className={styles.eyebrow}>Your workspace</p><h1>Management portal</h1><p className={styles.intro}>Choose an area to manage.</p></div>
          {continuation && <Link href={continuation} prefetch={false} className={styles.continueLink}>Continue to requested page</Link>}
        </div>
        <div className={styles.cardGrid}>
          {managementAreas.map((area) => (
            <Link key={area.id} href={area.href} className={styles.managementCard} data-area={area.id}>
              <span className={styles.cardIcon}><ManagementIcon area={area.id} /></span>
              <span className={styles.cardWatermark}><ManagementIcon area={area.id} /></span>
              <h2>{area.title}</h2>
              <p>{area.description}</p>
              <span className={styles.cardAction}>{area.action}</span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
