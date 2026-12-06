"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";

const satisfaction = [
  [5, "Very satisfied"],
  [4, "Satisfied"],
  [3, "Neither satisfied nor dissatisfied"],
  [2, "Dissatisfied"],
  [1, "Very dissatisfied"],
  [6, "I didn't use them"],
] as const;

const questions = [
  {
    key: "price_rating",
    title: "How did you feel about the subscription price?",
    options: [
      [5, "Excellent value for money"],
      [4, "Good value for money"],
      [3, "Reasonably priced"],
      [2, "Too expensive"],
      [1, "Far too expensive"],
    ],
  },
  {
    key: "training_rating",
    title: "How satisfied were you with the training programmes and workout features?",
    options: satisfaction,
  },
  {
    key: "nutrition_rating",
    title: "How satisfied were you with the nutrition features and guidance?",
    options: satisfaction,
  },
  {
    key: "cancellation_reason",
    title: "What was your main reason for cancelling?",
    options: [
      ["subscription_cost", "Subscription cost"],
      ["lack_of_results", "Lack of results"],
      ["difficulty_using_app", "Difficulty using the app"],
      ["missing_features", "Missing features"],
      ["technical_issues", "Technical issues"],
      ["lack_of_time_or_motivation", "Lack of time or motivation"],
      ["personal_circumstances", "Personal circumstances"],
      ["another_app_or_coach", "Switched to another app or coach"],
      ["other", "Other"],
    ],
  },
  {
    key: "return_likelihood",
    title: "How likely would you be to subscribe again in the future?",
    options: [
      [5, "Very likely"],
      [4, "Likely"],
      [3, "Unsure"],
      [2, "Unlikely"],
      [1, "Very unlikely"],
    ],
  },
];

export default function CancellationFeedbackPage() {
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("loading");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState("");
  const [otherReason, setOtherReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1))
      .get("token") || "";
    if (!/^[a-f0-9]{64}$/.test(value)) {
      setStatus("invalid");
      return;
    }

    setToken(value);

    fetch("/api/cancellation-feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "validate", token: value }),
      cache: "no-store",
    })
      .then(r => r.json())
      .then(data => setStatus(data.status))
      .catch(() => setStatus("unavailable"));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    if (!questions.every(q => answers[q.key])) {
      setError("Please answer all five questions.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/cancellation-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          token,
          answers: {
            ...answers,
            additional_feedback: [
              answers.cancellation_reason === "other"
                ? "Other cancellation reason: " + otherReason.trim()
                : "",
              feedback.trim(),
            ].filter(Boolean).join("\\n\\n"),
          },
        }),
      });

      const data = await response.json();

      if (data.status === "submitted" ||
          data.status === "already_submitted") {
        setStatus("submitted");
        window.history.replaceState(null, "", window.location.pathname);
      } else if (data.status === "expired" ||
                 data.status === "invalid") {
        setStatus(data.status);
      } else {
        setError("Unable to submit your feedback. Please try again.");
      }
    } catch {
      setError("Unable to submit your feedback. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#F5F7FB] px-4 py-10 text-[#111827]">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl bg-white shadow-lg">
        <img
          src="/hero/customer-welcome-email-header.jpg"
          alt="Elite Pocket PT"
          className="block h-auto w-full"
        />

        <div className="p-6 sm:p-10">
          {status === "loading" && <p>Loading your survey...</p>}

          {(status === "submitted" ||
            status === "already_submitted") && (
            <div className="py-10 text-center">
              <h1 className="text-3xl font-bold">Thank you.</h1>
              <p className="mt-4 text-gray-600">
                Your feedback will help me make Elite Pocket PT better.
              </p>
              <p className="mt-6 font-bold">Coach Mike</p>
            </div>
          )}

          {(status === "invalid" || status === "expired") && (
            <p>This survey link is invalid or has expired.</p>
          )}

          {status === "unavailable" && (
            <p>The survey is temporarily unavailable. Please try again later.</p>
          )}

          {status === "valid" && (
            <>
              <h1 className="text-3xl font-bold">
                I'd really value your feedback.
              </h1>

              <p className="mt-4 text-gray-600">
                Five quick questions to help me improve Elite Pocket PT.
                Your feedback is genuinely appreciated.
              </p>

              <form onSubmit={submit} className="mt-8 space-y-8">
                {questions.map((question, index) => (
                  <fieldset key={question.key}>
                    <legend className="mb-4 text-lg font-bold">
                      {index + 1}. {question.title}
                    </legend>

                    <div className="space-y-2">
                      {question.options.map(([value, label]) => (
                        <label
                          key={value}
                          className="flex cursor-pointer items-center gap-3 rounded-xl border border-gray-200 p-3 hover:border-blue-500"
                        >
                          <input
                            type="radio"
                            name={question.key}
                            value={String(value)}
                            checked={answers[question.key] === String(value)}
                            onChange={() =>
                              setAnswers(previous => ({
                                ...previous,
                                [question.key]: String(value),
                              }))
                            }
                            required
                            className="h-4 w-4 accent-blue-600"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  {question.key === "cancellation_reason" &&
                      answers.cancellation_reason === "other" && (
                        <input
                          type="text"
                          aria-label="Other cancellation reason"
                          placeholder="Please tell us why you cancelled"
                          value={otherReason}
                          onChange={event => setOtherReason(event.target.value)}
                          required
                          maxLength={500}
                          className="mt-3 w-full rounded-xl border border-gray-300 p-4"
                        />
                    )}
                  </fieldset>
                ))}

                <div>
                  <label htmlFor="feedback" className="font-bold">
                    What could we do to make Elite Pocket PT better?
                  </label>

                  <textarea
                    id="feedback"
                    value={feedback}
                    onChange={event => setFeedback(event.target.value)}
                    maxLength={2400}
                    rows={4}
                    placeholder="Optional additional feedback"
                    className="mt-3 w-full rounded-xl border border-gray-300 p-4"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-sm text-red-600">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-[#1157D8] px-6 py-4 font-bold text-white disabled:opacity-50"
                >
                  {busy ? "Submitting..." : "Submit feedback"}
                </button>
              </form>

              <p className="mt-8 font-bold">Coach Mike</p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
