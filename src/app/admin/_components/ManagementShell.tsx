"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import brandIcon from "../../icon.png";
import { activeManagementArea, managementAreas } from "../../../lib/managementNavigation";
import { useAdminAccess } from "./useAdminAccess";
import ManagementState from "./ManagementState";
import styles from "./Management.module.css";
import { useConsultationAccess } from "../../consultations/_components/useConsultationAccess";
import ConsultationSignIn from "../../consultations/_components/ConsultationSignIn";
import { VipCoachingAccessProvider, useVipCoachingAccess } from "@/lib/vipCoaching/access";

export default function ManagementShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/admin/vip-clients" || pathname.startsWith("/admin/vip-clients/")) {
    return <VipCoachingAccessProvider><VipManagementShell>{children}</VipManagementShell></VipCoachingAccessProvider>;
  }
  return pathname === "/admin/consultations" || pathname.startsWith("/admin/consultations/")
    ? <ConsultationManagementShell>{children}</ConsultationManagementShell>
    : <SharedManagementShell>{children}</SharedManagementShell>;
}

function VipManagementShell({ children }: { children: ReactNode }) {
  const access = useVipCoachingAccess();
  return <ManagementFrame access={access}>{children}</ManagementFrame>;
}

function SharedManagementShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const access = useAdminAccess({ preserveNewsletterEditor: pathname === "/admin/newsletter" || pathname.startsWith("/admin/newsletter/") });
  return <ManagementFrame access={access}>{children}</ManagementFrame>;
}

function ConsultationManagementShell({ children }: { children: ReactNode }) {
  const access = useConsultationAccess(true);
  if (access.status === "signed-out") return <div className={styles.surface}><ConsultationSignIn /></div>;
  return <ManagementFrame access={access}>{children}</ManagementFrame>;
}

function ManagementFrame({ children, access }: { children: ReactNode; access: {status:string;client:ReturnType<typeof useAdminAccess>["client"];error:string;retry:()=>void} }) {
  const pathname = usePathname();
  const active = activeManagementArea(pathname);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  async function signOut() {
    if (!access.client || signingOut) return;
    setSigningOut(true);
    setSignOutError("");
    try {
      const { error } = await access.client.auth.signOut();
      if (error) throw error;
      // A full navigation also discards mounted client data and router caches.
      window.location.replace(pathname === "/admin/consultations" || pathname.startsWith("/admin/consultations/") ? "/admin/consultations" : "/login");
    } catch {
      setSignOutError("Couldn’t sign out. Please try again.");
      setSigningOut(false);
    }
  }

  if (access.status !== "authorized") {
    return <div className={styles.surface}><ManagementState error={access.error} onRetry={access.retry} /></div>;
  }

  return (
    <div className={styles.shell}>
      <a href="#management-content" className={styles.skipLink}>Skip to content</a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/admin/portal" className={styles.brand} aria-label="Elite Pocket PT management portal">
            <Image src={brandIcon} width={42} height={42} alt="" className={styles.brandIcon} />
            <span>Elite Pocket PT<span className={styles.brandCaption}>Management</span></span>
          </Link>
          <button type="button" onClick={signOut} disabled={signingOut} className={styles.signOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
          <nav aria-label="Management" className={styles.navigation}>
            <Link href="/admin/portal" aria-current={active === "portal" ? "page" : undefined}>Portal</Link>
            {managementAreas.map((area) => (
              <Link key={area.id} href={area.href} aria-current={active === area.id ? "page" : undefined}>{area.title}</Link>
            ))}
          </nav>
        </div>
      </header>
      {signOutError && <p role="alert" className={styles.signOutError}>{signOutError}</p>}
      <div id="management-content" tabIndex={-1} className={styles.content}>
        {active !== "portal" && <div className={styles.returnBar}><Link href="/admin/portal">Return to portal</Link></div>}
        {children}
      </div>
    </div>
  );
}
