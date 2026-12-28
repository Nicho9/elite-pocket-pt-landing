"use client";

import { useEffect, useRef, type ReactNode } from "react";

export type PostWorkoutSaveStatus = "idle" | "saving" | "registration" | "account" | "browser" | "failed";
export type PostWorkoutQuizResult = {
  sectionId: string;
  sectionTitle: string;
  passed: boolean;
  correct: number;
  graded: number;
  finalSection: boolean;
  webinarComplete: boolean;
  responses: Array<{
    id: string;
    question: string;
    answer: string;
    correctAnswer: string | null;
    correct: boolean | null;
    explanation: string;
  }>;
};

// Native modal semantics supply focus containment, Escape and an inert
// background. Reset the inner scroll and focus whenever grading changes view.
export function PostWorkoutQuizDialog({ children, focusKey, onClose }: {
  children: ReactNode;
  focusKey: "quiz" | "result";
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const panel = ref.current?.querySelector<HTMLElement>("[data-pwn-quiz]");
    if (panel) panel.scrollTop = 0;
    ref.current?.querySelector<HTMLElement>("[data-pwn-dialog-focus]")?.focus({ preventScroll: true });
  }, [focusKey]);
  return (
    <dialog ref={ref} data-pwn-dialog aria-labelledby={focusKey === "result" ? "pwn-result-title" : "pwn-quiz-title"}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )).filter((element) => element.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = document.activeElement;
        if (!first) { event.preventDefault(); return; }
        // Explicitly contain Tab even in browsers that send the last native
        // dialog stop to browser chrome. The heading is the initial focus stop.
        if (event.shiftKey && (active === first || !controls.includes(active as HTMLElement))) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (active === last || !controls.includes(active as HTMLElement))) {
          event.preventDefault(); first.focus();
        }
      }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      {children}
    </dialog>
  );
}

export function PostWorkoutProgressStatus({ status, onRetry }: { status: PostWorkoutSaveStatus; onRetry: () => void }) {
  if (status === "idle") return null;
  return (
    <div data-pwn-save-status={status} role={status === "failed" ? "alert" : "status"} aria-live={status === "failed" ? "assertive" : "polite"}>
      <p>{status === "saving" ? "Saving your progress…"
        : status === "registration" ? "Progress saved to your webinar registration."
        : status === "account" ? "Progress saved to your account."
        : status === "browser" ? "Progress saved in this browser. Clearing browser data will remove it."
        : "Progress is not saved. Your completion is available for this visit, but may be lost if you leave or reload. Please retry saving."}</p>
      {status === "failed" && <button type="button" onClick={onRetry}>Retry saving progress</button>}
    </div>
  );
}

export function PostWorkoutQuizResults({ result, saveStatus, onContinue, onReview, onClose, onRetry }: {
  result: PostWorkoutQuizResult;
  saveStatus: PostWorkoutSaveStatus;
  onContinue: () => void;
  onReview: () => void;
  onClose: () => void;
  onRetry: () => void;
}) {
  const ungraded = result.responses.length - result.graded;
  return (
    <section data-pwn-results={result.passed ? "passed" : "review"}>
      <header>
        <p data-pwn-result-eyebrow>{result.passed ? "Knowledge into practice" : "Keep building your understanding"}</p>
        <h2 id="pwn-result-title" data-pwn-dialog-focus tabIndex={-1}>
          {result.passed ? result.webinarComplete ? "Masterclass complete" : "Section complete" : "Review your answers"}
        </h2>
        <p data-pwn-result-section>{result.sectionTitle}</p>
      </header>
      {result.graded > 0 && (
        <div data-pwn-result-score aria-label={`${result.correct} of ${result.graded} correct; ${Math.round(result.correct / result.graded * 100)} percent correct`}>
          <strong>{result.correct}/{result.graded}</strong>
          <span>{Math.round(result.correct / result.graded * 100)}% correct</span>
        </div>
      )}
      <p data-pwn-result-message>{result.passed
        ? result.webinarComplete ? "Well done. You’ve completed every section of The Post-Workout Nutrition Blueprint. Keep applying what you’ve learned."
          : result.graded > 0 ? "Well done. You’ve answered every graded question correctly and completed this section. You’re ready for the next step."
            : "Section complete. Take what you’ve learned into your next workout, then continue when you’re ready."
        : result.correct > 0 ? "You’re making progress. Review the answers below, then try again. Every automatically graded answer must be correct to complete this section."
          : "Take another look at the key ideas, then try again. Every automatically graded answer must be correct to complete this section."}</p>
      {ungraded > 0 && <p data-pwn-ungraded>{ungraded} {ungraded === 1 ? "response is" : "responses are"} not automatically graded and {ungraded === 1 ? "is" : "are"} excluded from the score.</p>}
      <PostWorkoutProgressStatus status={saveStatus} onRetry={onRetry} />
      <div data-pwn-result-actions>
        {result.passed ? (
          <button type="button" data-pwn-primary onClick={onContinue} disabled={saveStatus === "saving"}>
            {result.finalSection ? "View coaching options" : "Continue to next section"}
          </button>
        ) : <button type="button" data-pwn-primary onClick={onReview}>Review and try again</button>}
        <button type="button" onClick={onClose}>Return to this section</button>
      </div>
      {result.responses.length > 0 && (
        <section data-pwn-answer-review aria-labelledby="pwn-review-title">
          <h3 id="pwn-review-title">Your answer review</h3>
          <ol>
            {result.responses.map((response, index) => (
              <li key={response.id} data-pwn-answer-state={response.correct === null ? "ungraded" : response.correct ? "correct" : "incorrect"}>
                <p data-pwn-answer-label>Question {index + 1} · {response.correct === null ? "Not automatically graded" : response.correct ? "Correct" : "Incorrect"}</p>
                <h4>{response.question}</h4>
                <p><span>Your answer: </span>{response.answer || "No answer provided"}</p>
                {response.correct === false && <p><span>Correct answer: </span>{response.correctAnswer}</p>}
                {response.explanation && <p data-pwn-answer-explanation>{response.explanation}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </section>
  );
}
