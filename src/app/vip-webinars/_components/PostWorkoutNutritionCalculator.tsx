"use client";

import { useId, useState, type ReactNode } from "react";
import {
  activityOptions,
  emptyPostWorkoutInputs,
  evaluatePostWorkoutNutrition,
  goalOptions,
  numericInputRules,
  recoveryHeuristicsExplanation,
  recoveryOptions,
  sweatOptions,
  type PostWorkoutInputs,
} from "../../../lib/postWorkoutNutritionCalculator";

import PostWorkoutRecoveryEducation from "./PostWorkoutRecoveryEducation";
import PostWorkoutDailyCarbohydrateReference from "./PostWorkoutDailyCarbohydrateReference";
import { calculatePostWorkoutCarbohydrateMeal } from "../../../lib/postWorkoutCarbohydrateMeal";

const controlClass = "mt-2 min-h-12 w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3 py-3 text-base text-[#101B35] outline-none transition focus:border-[#1157D8] focus:ring-2 focus:ring-[#1157D8]/25 aria-invalid:border-red-600";

function Field({ id, label, hint, error, children }: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className="text-sm font-bold text-[#101B35]" htmlFor={id}>{label}</label>
      {children}
      {hint && <p id={`${id}-hint`} className="mt-2 text-sm leading-5 text-[#526174]">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-2 text-sm font-semibold leading-5 text-red-700">{error}</p>}
    </div>
  );
}

export default function PostWorkoutNutritionCalculator() {
  const prefix = useId();
  const [inputs, setInputs] = useState<PostWorkoutInputs>({ ...emptyPostWorkoutInputs });
  const [touched, setTouched] = useState<Partial<Record<keyof PostWorkoutInputs, boolean>>>({});
  const [dailyTrainingDemand, setDailyTrainingDemand] = useState("");
  const evaluation = evaluatePostWorkoutNutrition(inputs);
  const result = evaluation.status === "ready" ? evaluation.result : null;
  const mealCarbohydrate = result && !result.carbohydrate.gramsPerHour ? calculatePostWorkoutCarbohydrateMeal(inputs.weightKg) : null;
  const errors = evaluation.status === "invalid" ? evaluation.errors : {};
  const remaining = Object.keys(errors).length;

  function update(field: keyof PostWorkoutInputs, value: string) {
    setInputs((current) => ({ ...current, [field]: value }));
  }

  function fieldProps(field: keyof PostWorkoutInputs, hint?: string) {
    const id = `${prefix}-${field}`;
    const error = touched[field] ? errors[field] : undefined;
    return {
      id,
      error,
      control: {
        id,
        name: field,
        value: inputs[field],
        required: true,
        "aria-invalid": Boolean(error),
        "aria-describedby": [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined,
        onBlur: () => setTouched((current) => ({ ...current, [field]: true })),
        className: controlClass,
      },
    };
  }

  function numeric(field: "age" | "heightCm" | "weightKg" | "durationMinutes", hint?: string) {
    const rule = numericInputRules[field];
    const props = fieldProps(field, hint);
    return (
      <Field id={props.id} label={`${rule.label} (${rule.unit})`} hint={hint} error={props.error}>
        <input {...props.control} type="number" inputMode={rule.step === 1 ? "numeric" : "decimal"}
          min={rule.min} max={rule.max} step={rule.step} autoComplete="off"
          onChange={(event) => update(field, event.target.value)} />
      </Field>
    );
  }

  function selection(field: keyof PostWorkoutInputs, label: string, options: readonly { value: string; label: string }[], hint?: string) {
    const props = fieldProps(field, hint);
    const selectedLabel = options.find((option) => option.value === inputs[field])?.label;
    return (
      <Field id={props.id} label={label} hint={hint} error={props.error}>
        <select {...props.control} onChange={(event) => update(field, event.target.value)}>
          <option value="">Choose…</option>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        {selectedLabel && selectedLabel.length > 24 && (
          <p data-pwn-selected-option aria-hidden="true" className="mt-2 break-words text-sm leading-6 text-[#344359] sm:hidden">{selectedLabel}</p>
        )}
      </Field>
    );
  }

  return (
    <section data-pwn-calculator aria-labelledby={`${prefix}-title`} className="mt-6 min-w-0 overflow-hidden rounded-[1.5rem] border border-[#D8E4F5] bg-[#F8FAFE] shadow-[0_16px_36px_rgba(15,23,42,0.055)]">
      <header className="border-b border-[#D8E4F5] bg-white p-5 sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1157D8]">Coach Mike’s recovery guide</p>
        <h3 id={`${prefix}-title`} className="mt-3 text-2xl font-bold tracking-tight text-[#101B35] sm:text-3xl">Your personalised targets</h3>
        <p className="mt-3 max-w-2xl text-base leading-7 text-[#475569]">Enter your session details to see your protein, carbohydrate and hydration guidance.</p>
        <p className="mt-3 text-sm font-medium leading-6 text-[#526174]">Your entries stay in this page. Nothing is saved or sent. Reloading clears your entries.</p>
      </header>

      <div data-pwn-calculator-layout>
        <section data-pwn-calculator-stage="1" aria-labelledby={`${prefix}-details`}>
          <p data-pwn-eyebrow>Stage 1</p><h4 id={`${prefix}-details`}>Your details</h4>
          <form noValidate autoComplete="off" onSubmit={(event) => event.preventDefault()}>
            <fieldset>
              <legend className="sr-only">Your details and workout</legend>
              <div data-pwn-input-grid>
                {numeric("age", "For adults aged 18 and over.")}
                {numeric("heightCm", "Context only; height does not change your targets.")}
                {numeric("weightKg")}
                {selection("goal", "Primary goal", goalOptions)}
                {selection("activity", "Training activity", activityOptions)}
                {numeric("durationMinutes", "This guide covers sessions of 1–360 minutes.")}
                {selection("rpe", "Session RPE (1–10)", Array.from({ length: 10 }, (_, i) => ({
                  value: String(i + 1), label: i === 0 ? "1 · Very easy" : i === 9 ? "10 · Maximal effort" : String(i + 1),
                })), "Rate the whole session, not just its hardest moment.")}
                {selection("sweat", "Perceived sweat amount", sweatOptions, "Your impression helps guide advice; it cannot measure fluid loss.")}
                {selection("recoveryWindow", "Next demanding training session", recoveryOptions, "Count from the end of this workout.")}
              </div>
            </fieldset>
            <button type="button" onClick={() => { setInputs({ ...emptyPostWorkoutInputs }); setTouched({}); setDailyTrainingDemand(""); }}
              className="min-h-12 rounded-xl border border-[#CBD5E1] bg-white px-5 py-3 text-sm font-bold text-[#334155] transition hover:border-[#1157D8] hover:text-[#1157D8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1157D8]">
              Clear my entries
            </button>
            {result && <button type="button" className="ml-2 min-h-12 rounded-lg bg-[#1157D8] px-4 font-semibold text-white"
              onClick={() => {
                const targets = document.getElementById(prefix + "-results");
                targets?.focus({ preventScroll: true });
                targets?.scrollIntoView({ block: "start" });
              }}>See my targets ↓</button>}
          </form>
        </section>

        <section data-pwn-calculator-stage="2" data-pwn-calculator-results aria-labelledby={`${prefix}-results`}>
          <p data-pwn-eyebrow>Stage 2</p><h4 id={`${prefix}-results`} tabIndex={-1} className="scroll-mt-10">Your recovery targets</h4>
          <p data-pwn-session-summary>{result ? result.sessionSummary : `Complete the nine session inputs for recovery guidance. ${remaining} ${remaining === 1 ? "field needs" : "fields need"} a valid answer.`}</p>
          <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {result ? `Recovery guidance updated. Protein ${result.protein.minGrams} to ${result.protein.maxGrams} grams per feeding. ${result.carbohydrate.label}.${result.carbohydrate.gramsPerHour ? ` Conditional carbohydrate range ${result.carbohydrate.gramsPerHour.min} to ${result.carbohydrate.gramsPerHour.max} grams per hour.` : mealCarbohydrate ? ` Practical meal-planning carbohydrate range ${mealCarbohydrate.minGrams} to ${mealCarbohydrate.maxGrams} grams per post-workout meal.` : ""} ${result.hydration.advice}` : "Recovery guidance will appear when all inputs are valid."}
          </p>
          <div data-pwn-target-grid>
            <article data-pwn-target="protein">
              <h5>Protein</h5>
              {result ? <><p data-pwn-quantity>{result.protein.minGrams}–{result.protein.maxGrams} <span>g</span></p><p data-pwn-target-unit>per feeding · practical starting range</p><p>{result.protein.explanation}</p></> : <p>A practical per-feeding range will appear here when your details are complete.</p>}
            </article>
            <article data-pwn-target="carbohydrate">
              <h5>{result?.carbohydrate.gramsPerHour ? "Rapid glycogen restoration — g/hour" : "Post-workout carbohydrates"}</h5>
              {result?.carbohydrate.gramsPerHour ? <><p data-pwn-result-label>{result.carbohydrate.label}</p>
                <p data-pwn-quantity>{result.carbohydrate.gramsPerHour.min}–{result.carbohydrate.gramsPerHour.max} <span>g/hour</span></p><p data-pwn-target-unit>Only when rapid replenishment is warranted</p>
                <p>{result.carbohydrate.explanation}</p>
              </> : mealCarbohydrate ? <>
                <p data-pwn-quantity data-pwn-meal-quantity>{mealCarbohydrate.minGrams}–{mealCarbohydrate.maxGrams} <span>g/meal</span></p>
                <p data-pwn-target-unit data-pwn-meal-label>Practical meal-planning range</p>
                <p data-pwn-meal-calculation>{mealCarbohydrate.weightKg} kg × 0.5–0.7 g/kg per post-workout meal, rounded to whole grams.</p>
                <p>This is a practical coaching estimate for planning a carbohydrate-containing recovery meal, not a universal physiological requirement. Adjust according to training demands, previous intake and the next session.</p>
                <p data-pwn-meal-daily>Meal carbohydrate is part of overall daily intake; do not add this amount on top of the daily reference.</p>
              </> : <p>Your session and recovery window guide the refuelling strategy.</p>}
            </article>
            <article data-pwn-target="hydration">
              <h5>Hydration</h5><p data-pwn-result-label>Respond to your recovery needs</p>
              <p>{result ? result.hydration.advice : "Perceived sweating guides practical advice, not a calculated fluid deficit."}</p>
            </article>
          </div>
          <details className="mt-4">
            <summary className="min-h-12 cursor-pointer py-3 font-bold text-[#1157D8]">Estimate my full day’s carbohydrate needs</summary>
            <PostWorkoutDailyCarbohydrateReference weightKg={inputs.weightKg} trainingDemand={dailyTrainingDemand} onTrainingDemandChange={setDailyTrainingDemand} />
          </details>
        </section>

        <section data-pwn-calculator-stage="3" aria-labelledby={`${prefix}-understand`}>
          <p data-pwn-eyebrow>Stage 3</p><h4 id={`${prefix}-understand`}>Understand your targets</h4>
          <p data-pwn-session-summary>Educational guidance for your recovery, not an individual clinical prescription.</p>
          {result && <details>
            <summary className="min-h-12 cursor-pointer py-3 font-bold text-[#1157D8]">Why these targets suit this session</summary>
            <div data-pwn-interpretation>
              <div><h5>Your protein feeding</h5><p>{result.ageGuidance}</p></div>
              <div><h5>Why this guidance: carbohydrate</h5><p>{result.carbohydrate.reason}</p>{mealCarbohydrate && <p>{result.carbohydrate.explanation}</p>}</div>
              <div><h5>Why this guidance: hydration</h5><p>{result.hydration.reason}</p></div>
              <div><h5>Make it work for your goal</h5><p>{result.goalGuidance}</p><p>{result.heightGuidance}</p></div>
            </div>
          </details>}
          <details className="mt-4">
            <summary className="min-h-12 cursor-pointer py-3 font-bold text-[#1157D8]">More on recovery and protein quality</summary>
            <PostWorkoutRecoveryEducation />
          </details>
        </section>
      </div>

      <footer className="border-t border-[#D8E4F5] bg-white p-5 text-sm leading-6 text-[#526174] sm:p-7">
        <p><strong className="text-[#101B35]">A starting point for healthy adults.</strong> This tool cannot measure glycogen depletion, fluid deficit or individual nutrient requirements. Prior meals, training history and health can change your needs. Medical conditions or prescribed fluid/protein restrictions require individual advice.</p>
        <details className="mt-4 rounded-xl border border-[#D8E4F5] p-4">
          <summary className="cursor-pointer font-bold text-[#1157D8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1157D8]">How this guidance is chosen</summary>
          <p className="mt-3">{recoveryHeuristicsExplanation}</p>
          <p className="mt-3">Body weight scales the displayed ranges. Age and goal change coaching context; height adds no numerical adjustment. The protein range is not a maximum effective dose or daily target. The daily carbohydrate reference uses only body weight and your explicitly selected training demand; it is separate from conditional hourly recovery guidance.</p>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li><a href="https://link.springer.com/article/10.1186/s12970-017-0189-4" target="_blank" rel="noreferrer" className="underline underline-offset-2">ISSN: nutrient timing</a></li>
            <li><a href="https://pubmed.ncbi.nlm.nih.gov/25056502/" target="_blank" rel="noreferrer" className="underline underline-offset-2">Protein feeding and older adults</a></li>
            <li><a href="https://pubmed.ncbi.nlm.nih.gov/26891166/" target="_blank" rel="noreferrer" className="underline underline-offset-2">ACSM / Academy / Dietitians of Canada: nutrition and athletic performance</a></li>
            <li><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5634236/" target="_blank" rel="noreferrer" className="underline underline-offset-2">NATA: fluid replacement</a></li>
          </ul>
        </details>
      </footer>
    </section>
  );
}
