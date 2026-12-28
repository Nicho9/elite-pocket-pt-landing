"use client";

import Link from "next/link";
import s from "../_components/Dashboard.module.css";
import { useReport } from "../_components/useReport";
import type { Report } from "@/lib/admin/membership";

type Count = number | null | undefined;
type Activity = {
  schema_version: number;
  available: boolean;
  appointments?: Count;
  assessments?: Count;
  webinars?: { slug: string; recorded_registrations?: Count; server_completions?: Count }[];
};
type Analysis = {
  schema_version: number;
  data?: { registrations?: Count; completed?: Count; delivered?: Count };
};
const valid = (n: Count): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

const programmes = [
  [
    "Six-Week Transformation",
    "Evergreen",
    "Registration and payment counts are per order. Active participants are distinct.",
    "transformations",
    "lead-magnets/participants",
    "Participant reconciliation",
  ],
  [
    "Consultations",
    "Private workspace",
    "All appointment statuses and recorded assessments.",
    "consultations",
    "marketing?section=consultations",
    "Acquisition report",
  ],
  [
    "Webinars",
    "Catalogue",
    "Dedicated intro sign-ups and server completions across the catalogue.",
    "webinars",
    "marketing?section=webinars",
    "Registration activity",
  ],
  [
    "48-Hour Nutrition & Exercise Analysis",
    "Website only",
    "Diaries opened in the last 30 days. Delivery requires confirmation.",
    "lead-magnets/analysis",
    "marketing?section=leads",
    "Lead activity",
  ],
];
export default function LeadMagnets() {
  const members = useReport<Report>("/api/admin/members");
  const consult = useReport<Activity>("/api/admin/marketing/business?section=consultations");
  const webinar = useReport<Activity>("/api/admin/marketing/business?section=webinars");
  const analyses = useReport<Analysis>("/api/admin/marketing/analysis");
  const visits = consult.data?.schema_version === 1 && consult.data.available ? consult.data : null;
  const catalogue = webinar.data?.schema_version === 1 && webinar.data.available
    && Array.isArray(webinar.data.webinars) ? webinar.data.webinars : [];
  const intro = catalogue.find((w) => w.slug === "an-introduction-to-performance-nutrition");
  const blueprint = catalogue.find((w) => w.slug === "post-workout-nutrition");
  const completed = catalogue.map((w) => w.server_completions);
  const analysis = analyses.data?.schema_version === 1 ? analyses.data.data : null;
  const reports = [members, consult, webinar, analyses];
  const metrics: [string, Count][][] = [
    [["Registrations", members.data?.sixWeek?.registrations], ["Paid orders", members.data?.sixWeek?.paidOrders],
      ["Active participants", members.data?.counts?.[5]]],
    [["Appointments", visits?.appointments], ["Assessments", visits?.assessments]],
    [["Intro registrations", intro?.recorded_registrations], ["Blueprint registrations", blueprint?.recorded_registrations],
      ["Account completions", completed.length && completed.every(valid) ? completed.reduce((a, b) => a + b) : null]],
    [["Registrations", analysis?.registrations], ["Submitted", analysis?.completed], ["Delivered", analysis?.delivered]],
  ];
  return (
    <main className={s.page}>
      <h1>Lead Magnets</h1>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {programmes.map(([title, kind, info, path, report, label], i) => (
          <article key={path} className={s.panel + " flex flex-col items-start gap-3"}>
            <span className={s.badge}>{kind}</span>
            <h2>
              <Link href={"/admin/" + path} prefetch={false}>{title} →</Link>
            </h2>
            <dl className={s.programmeCounts} aria-live="polite">
              {metrics[i].map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{valid(value) ? value.toLocaleString("en-GB") : (
                    <small>{reports[i].data || reports[i].error ? "Unavailable" : "Loading…"}</small>
                  )}</dd>
                </div>
              ))}
            </dl>
            {reports[i].error && <button className={s.action} onClick={reports[i].retry}>Retry counts</button>}
            <small className="grow">{info}</small>
            <Link className="text-sm" href={"/admin/" + report} prefetch={false}>{label}</Link>
          </article>
        ))}
      </div>
      <Link className="mt-5 inline-block" href="/admin/marketing?section=leads">
        Other interest lists & lead sources →
      </Link>
    </main>
  );
}
