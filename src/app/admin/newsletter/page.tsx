"use client";

import s from "../_components/Dashboard.module.css";
import Link from "next/link";
import AudienceManagement from "./_components/AudienceManagement";
import NewCampaignLink from "./_components/NewCampaignLink";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createBrowserSupabaseClient } from "../../../lib/supabaseClient";

type NewsletterSummary = {
  totalAudience: number;
  eligibleAudience: number;
  draftCount: number;
  pendingEmailCount: number;
  sentEmailCount: number;
};

type NewsletterSummaryResponse =
  | {
      success: true;
      summary: NewsletterSummary;
    }
  | {
      success: false;
      error: string;
    };

const kpiCards: Array<[string, keyof NewsletterSummary]> = [
  ["Active newsletter audience", "totalAudience"],
  ["Eligible recipients","eligibleAudience"],
  ["Draft campaigns", "draftCount"],
  ["Newsletter work remaining", "pendingEmailCount"],
  ["Provider accepted (including legacy)", "sentEmailCount"],
];

function formatCount(value: number | null | undefined) {
  return typeof value === "number" ? value.toLocaleString() : "Unavailable";
}

export default function AdminNewsletterPage() {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [summary, setSummary] = useState<NewsletterSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function loadNewsletterSummary() {
      setIsLoading(true);
      setErrorMessage("");

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

      if (sessionError) {
        if (isMounted) {
          setErrorMessage(sessionError.message);
          setIsLoading(false);
        }
        return;
      }

      const session = sessionData.session;

      if (!session) {
        router.replace("/login");
        return;
      }

      try {
        const response = await fetch("/api/admin/newsletter/summary", {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });
        const payload = (await response.json()) as NewsletterSummaryResponse;

        if (!isMounted) {
          return;
        }

        if (!response.ok || !payload.success) {
          setErrorMessage(payload.success ? "Could not load newsletter summary." : payload.error);
          setSummary(null);
        } else {
          setSummary(payload.summary);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(error instanceof Error ? error.message : "Could not load newsletter summary.");
          setSummary(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadNewsletterSummary();

    return () => {
      isMounted = false;
    };
  }, [router, supabase]);

  const [audience,setAudience]=useState({status:"",revision:0});
  const destinations=["#audience","#audience","/admin/newsletter/drafts","/admin/newsletter/analytics","/admin/newsletter/analytics"];
  return <main className={s.page}>
    <div className={s.head}><h1>Newsletter</h1><NewCampaignLink className={s.primary}>New campaign</NewCampaignLink></div>
    {errorMessage&&<p role="alert" className={s.error}>{errorMessage}</p>}
    <div className={s.cards}>{kpiCards.map(([label,key],i)=>
      <Link key={key} href={destinations[i]} className={s.card} onClick={i<2?()=>setAudience({status:i===0?"subscribed":"eligible",revision:audience.revision+1}):undefined}><span>{label}</span>
        {isLoading||summary?.[key]==null?<small>{isLoading?"Loading…":"Unavailable"}</small>:<strong>{formatCount(summary[key])}</strong>}
      </Link>)}</div>
    <details className={s.box}><summary>Permission and delivery safeguards</summary>
      <p>Registration source alone cannot establish consent. Review subscription and suppression status in the directory. The delivery service rechecks eligibility. Service communications have separate preferences.</p>
      <Link href="/admin/marketing?section=newsletter">Acquisition & historical comparisons →</Link>
    </details>
    <div id="audience"><AudienceManagement key={audience.revision} initialStatus={audience.status}/></div>
  </main>;
}
