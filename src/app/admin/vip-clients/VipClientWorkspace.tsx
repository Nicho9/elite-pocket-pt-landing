"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { coachingRequest } from "@/lib/vipCoaching/client";
import type { CoachingClient } from "@/lib/vipCoaching/types";
import { useVipCoachingAccess } from "@/lib/vipCoaching/access";
import { useCoachingState } from "@/lib/vipCoaching/useCoachingState";
import TrainingEditor from "./TrainingEditor";
import ManagementState from "../_components/ManagementState";
import styles from "../_components/Management.module.css";
import local from "./VipClients.module.css";

export default function VipClientWorkspace({ userId, section }: { userId: string; section: string }) {
  const access = useVipCoachingAccess();
  if (access.status !== "authorized") return <ManagementState error={access.error} onRetry={access.retry} />;
  return <Workspace key={`${access.actorId}:${userId}`} client={access.client!} owner={access.actorId} userId={userId} section={section} />;
}

function Workspace({ client, owner, userId, section }: { client: SupabaseClient; owner: string; userId: string; section: string }) {
  const [result, setResult] = useCoachingState<{ client?: CoachingClient; error?: string } | undefined>(owner, `client:${userId}`, undefined);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    coachingRequest<{ client: CoachingClient }>(client, `/${userId}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ error: error instanceof Error ? error.message : "Unable to load this client." }); });
    return () => controller.abort();
  }, [client, userId, attempt, setResult]);

  return <main className={styles.workspace}><div className={styles.container}>
    <Link className={styles.textLink} href="/admin/vip-clients">← VIP Clients</Link>
    {!result && <p className={styles.empty} role="status">Loading client…</p>}
    {result?.error && <div className={styles.empty} role="alert"><p>{result.error}</p><button className={styles.button} onClick={() => { setResult(undefined); setAttempt((value) => value + 1); }}>Try again</button></div>}
    {result?.client && <>
      <div className={styles.pageHeading}><div>
        <p className={styles.eyebrow}>Personal coaching</p>
        <h1>{result.client.full_name || "Client programming"}</h1>
        <p className={styles.intro}>{result.client.email}</p>
      </div></div>
      <nav className={local.tabs} aria-label="Client programming">
        <Link className={styles.button} href={`/admin/vip-clients/${userId}/training`} aria-current={section === "training" ? "page" : undefined}>Training Programme</Link>
        <Link className={styles.button} href={`/admin/vip-clients/${userId}/nutrition`} aria-current={section === "nutrition" ? "page" : undefined}>Nutrition Programme</Link>
      </nav>
      {section === "training" ? <TrainingEditor client={client} owner={owner} userId={userId} /> : <section className={styles.panel} aria-labelledby="programme-title"><div className={styles.empty}>
        <h2 id="programme-title">Nutrition Programme</h2>
        <p>Nutrition editing will be available in a later stage. Your training draft is kept in this tab.</p>
      </div></section>}
    </>}
  </div></main>;
}
