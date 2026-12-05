"use client";

import { useId } from "react";
import { dailyTrainingDemandOptions, evaluateDailyCarbohydrateReference } from "../../../lib/postWorkoutDailyCarbohydrateReference";

export default function PostWorkoutDailyCarbohydrateReference({ weightKg, trainingDemand, onTrainingDemandChange }: {
  weightKg: string;
  trainingDemand: string;
  onTrainingDemandChange: (value: string) => void;
}) {
  const id = useId();
  const evaluation = evaluateDailyCarbohydrateReference(weightKg, trainingDemand);
  const result = evaluation.status === "ready" ? evaluation : null;
  const invalidCategory = evaluation.status === "invalid-category";
  return (
    <section data-pwn-daily-carbohydrate aria-labelledby={`${id}-title`}>
      <h5 id={`${id}-title`}>Daily carbohydrate reference <span>— g/day</span></h5>
      <div data-pwn-daily-grid>
        <div>
          <label htmlFor={`${id}-demand`}>Overall training demand</label>
          <select id={`${id}-demand`} name="dailyTrainingDemand" autoComplete="off" value={trainingDemand}
            aria-invalid={invalidCategory} aria-describedby={`${id}-choice-help${invalidCategory ? ` ${id}-message` : ""}`}
            onChange={(event) => onTrainingDemandChange(event.target.value)}>
            <option value="">Choose training demand…</option>
            {dailyTrainingDemandOptions.map((band) => <option key={band.value} value={band.value}>{band.label}</option>)}
          </select>
          <p id={`${id}-choice-help`}>Choose for your overall training load, not just this session. No category is selected automatically.</p>
        </div>
        <div data-pwn-daily-output>
          <output aria-live="polite" aria-atomic="true" aria-labelledby={`${id}-title`}>
            {result ? <><span data-pwn-daily-band>{result.band.label} · {result.band.lower}–{result.band.upper} g/kg/day</span>
              <strong data-pwn-daily-quantity>{result.lowerGramsPerDay}–{result.upperGramsPerDay} <span>g/day</span></strong></>
              : <span id={`${id}-message`}>{evaluation.status === "unselected" ? "Select a training-demand category to calculate your daily reference using the body weight entered above." : evaluation.message}</span>}
          </output>
          {result && <p data-pwn-daily-calculation>{result.weightKg} kg × {result.band.lower}–{result.band.upper} g/kg/day<br />= {result.lowerGramsPerDay}–{result.upperGramsPerDay} g/day, rounded to whole grams.</p>}
        </div>
      </div>
      <p data-pwn-daily-context>These values are educational references based on overall training demands. They are not an individual prescription or a single post-workout meal target. Select the category that best reflects your overall training load.</p>
      <p data-pwn-daily-timing>The hourly recovery strategy is a separate timing recommendation within overall daily intake, not additional carbohydrate to add on top of this daily reference.</p>
      <a data-pwn-daily-source href="https://doi.org/10.1016/j.jand.2015.12.006" target="_blank" rel="noreferrer">Thomas, Erdman &amp; Burke (2016), Nutrition and Athletic Performance</a>
    </section>
  );
}
