"use client";

import Link from "next/link";
import TemplateManager from "./TemplateManager";
import DeliveryAnalytics from "./DeliveryAnalytics";
import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabaseClient";

type Feedback = {
  price_rating: number;
  training_rating: number;
  nutrition_rating: number;
  cancellation_reason: string;
  return_likelihood: number;
  additional_feedback: string | null;
  submitted_at: string;
};

type Report = {
  total_responses: number;
  average_price_rating: number | null;
  average_training_rating: number | null;
  average_nutrition_rating: number | null;
  average_return_likelihood: number | null;
  responses: Feedback[];
};

const reasons: Record<string, string> = {
  subscription_cost: "Subscription cost",
  lack_of_results: "Lack of results",
  difficulty_using_app: "Difficulty using the app",
  missing_features: "Missing features",
  technical_issues: "Technical issues",
  lack_of_time_or_motivation: "Lack of time or motivation",
  personal_circumstances: "Personal circumstances",
  another_app_or_coach: "Switched to another app or coach",
  other: "Other",
};

const price = [
  "",
  "Far too expensive",
  "Too expensive",
  "Reasonably priced",
  "Good value",
  "Excellent value",
];

const satisfaction = [
  "",
  "Very dissatisfied",
  "Dissatisfied",
  "Neutral",
  "Satisfied",
  "Very satisfied",
  "Not used",
];

const likelihood = [
  "",
  "Very unlikely",
  "Unlikely",
  "Unsure",
  "Likely",
  "Very likely",
];

export default function CommunicationsPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const supabase = createBrowserSupabaseClient();
        const { data } = await supabase.auth.getSession();

        if (!data.session) {
          window.location.assign("/login");
          return;
        }

        const response = await fetch(
          "/api/admin/newsletter/communications",
          {
            headers: {
              Authorization: `Bearer ${data.session.access_token}`,
            },
            cache: "no-store",
          }
        );

        if (!response.ok) {
          throw new Error("Unable to load communications data.");
        }

        const result = await response.json();
        setReport(result.feedback);
      } catch {
        setError("Unable to load cancellation feedback.");
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  const metrics = [
    ["Responses", report?.total_responses],
    ["Price satisfaction", report?.average_price_rating],
    ["Training satisfaction", report?.average_training_rating],
    ["Nutrition satisfaction", report?.average_nutrition_rating],
    ["Likelihood of returning", report?.average_return_likelihood],
  ] as const;

  return (
    <main className="min-h-screen bg-[#F5F7FB] px-5 py-12 text-[#111827]">
      <section className="mx-auto max-w-7xl">
        <Link href="/admin/newsletter" className="text-sm font-bold text-blue-700">
          Back to Newsletter
        </Link>

        <h1 className="mt-5 text-4xl font-bold">
          Automated Communications
        </h1>
        <details className="my-3 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800">
          <summary>Weekly coaching</summary>
          Weekly coaching uses a separate scheduled service. This screen cannot change its schedule or confirm individual deliveries.
        </details>

        <p className="mt-3 text-gray-600">
          Service emails and cancellation feedback. Marketing opt-outs are tracked separately.
        </p>

        <TemplateManager />

        <DeliveryAnalytics />

        <section className="mt-10">
          <h2 className="text-2xl font-bold">Cancellation feedback</h2>
          <p className="mt-2 text-sm text-gray-600">
            Customer responses only. Test submissions are excluded.
          </p>

          {loading && <p className="mt-6">Loading feedback...</p>}
          {error && <p className="mt-6 text-red-600">{error}</p>}

          {report && (
            <>
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {metrics.map(([label, value], index) => (
                  <div key={label} className="rounded-2xl border bg-white p-5 shadow-sm">
                    <p className="text-sm font-semibold text-gray-600">{label}</p>
                    <p className="mt-3 text-3xl font-bold">
                      {value == null ? "—" : index === 0 ? value : `${Number(value).toFixed(1)}/5`}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-8 rounded-2xl border bg-white p-6">
                <h3 className="text-xl font-bold">Reasons for cancelling</h3>

                {Object.entries(reasons).map(([key, label]) => {
                  const count = report.responses.filter(
                    response => response.cancellation_reason === key
                  ).length;

                  const percentage = report.total_responses
                    ? (count / report.total_responses) * 100
                    : 0;

                  return (
                    <div key={key} className="mt-5">
                      <div className="flex justify-between gap-4 text-sm">
                        <span>{label}</span>
                        <span>{count} ({percentage.toFixed(0)}%)</span>
                      </div>
                      <div className="mt-2 h-2 rounded-full bg-gray-100">
                        <div
                          className="h-2 rounded-full bg-[#1157D8]"
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <h3 className="mt-10 text-xl font-bold">Individual responses</h3>

              {report.responses.length === 0 && (
                <p className="mt-4 rounded-xl border bg-white p-6 text-gray-600">
                  No customer responses yet.
                </p>
              )}

              {report.responses.map((response, index) => (
                <article key={index} className="mt-4 rounded-2xl border bg-white p-6">
                  <p className="text-sm text-gray-500">
                    {new Date(response.submitted_at).toLocaleString("en-GB")}
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <p>Price: <strong>{price[response.price_rating]}</strong></p>
                    <p>Training: <strong>{satisfaction[response.training_rating]}</strong></p>
                    <p>Nutrition: <strong>{satisfaction[response.nutrition_rating]}</strong></p>
                    <p>Reason: <strong>{reasons[response.cancellation_reason]}</strong></p>
                    <p>Return likelihood: <strong>{likelihood[response.return_likelihood]}</strong></p>
                  </div>

                  {response.additional_feedback && (
                    <p className="mt-5 whitespace-pre-wrap rounded-xl bg-gray-50 p-4">
                      {response.additional_feedback}
                    </p>
                  )}
                </article>
              ))}
            </>
          )}
        </section>
      </section>
    </main>
  );
}
