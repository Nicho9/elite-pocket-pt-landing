"use client";
import { useCallback } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabaseClient";
import AnalysisPanel, { analysisUrl } from "../../marketing/AnalysisPanel";
import { useReportSection } from "../../marketing/useReportSection";
import s from "../../_components/Dashboard.module.css";
export default function Analysis() {
  const token = useCallback(async () => {
    const session = (await createBrowserSupabaseClient().auth.getSession()).data.session;
    if (!session) throw Error();
    return session.access_token;
  }, []);
  const analysis = useReportSection<Record<string, number>>(analysisUrl, token, true);
  return (
    <main className={s.page}>
      <h1 className="mb-4">Nutrition & Exercise</h1>
      <AnalysisPanel analysis={analysis} getBusinessToken={token} revision={0} />
    </main>
  );
}
