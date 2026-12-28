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
          <Link href="/admin" className={styles.brand} aria-label="Elite Pocket PT users">
            <Image src={brandIcon} width={42} height={42} alt="" className={styles.brandIcon} />
            <span>Elite Pocket PT<span className={styles.brandCaption}>Management</span></span>
          </Link>
          <button type="button" onClick={signOut} disabled={signingOut} className={styles.signOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
          <nav aria-label="Management" className={styles.navigation}>
            {managementAreas.map((area) => (
              <Link key={area.id} href={area.href} aria-current={active === area.id ? "page" : undefined}>{area.title}</Link>
            ))}
          </nav>
        </div>
      </header>
      {signOutError && <p role="alert" className={styles.signOutError}>{signOutError}</p>}
      <div id="management-content" tabIndex={-1} className={styles.content}>
        <SectionLinks path={pathname} />
        {children}
      </div>
    </div>
  );
}

const secondary: Record<string, string[][]> = {
  vip: [["Existing Clients","vip-clients"],["Applications","vip-clients/applications"]],
  newsletter: [["Audience","newsletter"],["Campaigns","newsletter/drafts"],["Results","newsletter/analytics"],["Automations","newsletter/communications"]],
  leads: [["Lead Magnets","lead-magnets"],["Six-week","transformations"],["Consultations","consultations"],["Webinars","webinars"],["48-hour","lead-magnets/analysis"]],
};
function SectionLinks({path}:{path:string}) {
  const links=secondary[activeManagementArea(path)];
  if (!links || path==="/admin/lead-magnets") return null;
  const selected=path.startsWith("/admin/newsletter/new") ? "newsletter/drafts" :
    path==="/admin/lead-magnets/participants"?"transformations":[...links].reverse().find(([,url])=>path==="/admin/"+url||path.startsWith("/admin/"+url+"/"))?.[1];
  return <nav className={styles.sectionTools} aria-label="Section tools">{links.map(([label,url])=>
    <Link key={url} href={"/admin/"+url} aria-current={selected===url?"page":undefined} prefetch={false}>{label}</Link>)}</nav>;
}
