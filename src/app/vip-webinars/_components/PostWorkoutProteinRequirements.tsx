"use client";

import { useId, useState } from "react";
import { CoachInsight, PostWorkoutEditorial } from "./PostWorkoutWebinarContent";
import styles from "./PostWorkoutProteinRequirements.module.css";

export const PROTEIN_REQUIREMENTS_BLOCK_ID = "154f1a98-2cb5-4bdf-9b60-99fafb818ce7";
export const PROTEIN_REQUIREMENTS_SECTION_ID = "4b0373cd-000f-4475-9615-3ed3b2b34170";
export function isProteinRequirementsBlock(slug: string, sectionId: string, blockId: string) {
  return slug === "post-workout-nutrition" && sectionId === PROTEIN_REQUIREMENTS_SECTION_ID && blockId === PROTEIN_REQUIREMENTS_BLOCK_ID;
}

export const proteinWorkedExamples = [60, 80, 100].map((mass) => ({ mass, lower: mass * 0.25, upper: mass * 0.40 }));
// Percentage coordinates keep the same linear 0–50 g domain at every width.
// No viewBox scaling: SVG labels retain their CSS font size on narrow phones.
export const proteinGraphX = (grams: number) => `${20 + grams / 50 * 75}%`;

export function parseProteinRequirements(body: string) {
  const paragraphs = body.trim().replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  if (paragraphs.length !== 25 || paragraphs[1] !== "0.25–0.40 GRAMS OF PROTEIN PER KILOGRAM OF BODY MASS." ||
      paragraphs[4] !== "LET'S MAKE IT PRACTICAL." || paragraphs[14] !== "WHY A RANGE?" || paragraphs[21] !== "THE COACHING APPLICATION") return null;
  for (const [i, example] of proteinWorkedExamples.entries()) {
    const offset = 5 + i * 3;
    if (paragraphs[offset] !== `If you weigh ${example.mass} kg:` ||
        paragraphs[offset + 1] !== `${example.mass} × 0.25 = ${example.lower} g\n${example.mass} × 0.40 = ${example.upper} g` ||
        paragraphs[offset + 2] !== `Practical starting range: ${example.lower}–${example.upper} g.`) return null;
  }
  const factors = paragraphs[16].match(/^(Age), (body size), (training demands), (energy availability), (protein quality) and (the amount of muscle exercised) (can influence the response\.)$/);
  if (!factors || !paragraphs[18].includes("100-gram protein feeding") || !paragraphs[19].includes("100 grams") || !paragraphs[20].includes("20-gram threshold")) return null;
  return { paragraphs, factors: factors.slice(1, 7), factorConclusion: factors[7] };
}

type IconKind = "person" | "calendar" | "scale" | "dumbbell" | "battery" | "nutrition" | "physiology" | "microscope" | "quote";
export function TeachingIcon({ kind }: { kind: IconKind }) {
  // Uses the website's existing inline-SVG, 24-unit / 1.75px stroke convention.
  const paths: Record<IconKind, React.ReactNode> = {
    person: <><circle cx="12" cy="4" r="2" /><path d="M6 9h12M9 9v6l-2 6m8-12v6l2 6M9 15h6" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2m-8 3h2" /></>,
    scale: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M7 10a5 5 0 0 1 10 0H7Zm5-1 2-3" /></>,
    dumbbell: <><path d="m7 7 10 10M3 7l4-4 4 4-4 4-4-4Zm10 10 4-4 4 4-4 4-4-4ZM2 4l2-2m16 20 2-2" /></>,
    battery: <><rect x="2" y="6" width="17" height="12" rx="2" /><path d="M22 10v4M6 10v4m4-4v4m4-4v4" /></>,
    nutrition: <><path d="M20 4c-8-1-14 2-14 8 0 4 5 6 8 3 3-3 5-7 6-11ZM4 21l10-11M7 16l-3-4" /></>,
    physiology: <><circle cx="12" cy="4" r="2" /><path d="m8 8 4 2 4-2 4 4m-12-4-4 4m4-4 1 7-3 6m10-13-1 7 3 6m-9-6h6M9 11h6" /></>,
    microscope: <><path d="m9 3 5 3-4 7-5-3 4-7Zm4 5a7 7 0 0 1-1 13H5m7-5H3m9 5h9M9 13l-1 2" /></>,
    quote: <><path d="M9 5H4v7h5v6H3m18-13h-5v7h5v6h-6" /></>,
  };
  return <svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg>;
}

export function ProteinRangeGraph() {
  const id = useId();
  return <figure data-protein-graph>
    <h4>Body mass and post-workout protein</h4><p>Comparison of the three worked examples</p>
    <svg role="img" aria-labelledby={`${id}-title ${id}-description`} width="100%" height="254" data-domain="0 50">
      <title id={`${id}-title`}>Practical protein starting ranges by body mass</title>
      <desc id={`${id}-description`}>60 kg: 15–24 g. 80 kg: 20–32 g. 100 kg: 25–40 g. Horizontal intervals show lower and upper reference values, not measured physiological responses.</desc>
      {[0, 10, 20, 30, 40, 50].map((grams) => <g key={grams}>
        <line x1={proteinGraphX(grams)} x2={proteinGraphX(grams)} y1="22" y2="218" stroke="#DCE4EF" />
        <text x={proteinGraphX(grams)} y="242" textAnchor="middle">{grams}</text>
      </g>)}
      {proteinWorkedExamples.map(({ mass, lower, upper }, i) => <g key={mass} data-protein-interval={mass} data-lower={lower} data-upper={upper}>
        <text x="0" y={57 + i * 64} fontWeight="700">{mass} kg</text>
        <rect x={proteinGraphX(lower)} y={48 + i * 64} width={`${(upper - lower) / 50 * 75}%`} height="12" rx="6" fill="#0055FF" />
        <circle cx={proteinGraphX(lower)} cy={54 + i * 64} r="4" fill="#0C1729" /><circle cx={proteinGraphX(upper)} cy={54 + i * 64} r="4" fill="#0C1729" />
        <text x={proteinGraphX(lower)} y={37 + i * 64} textAnchor="middle">{lower}</text><text x={proteinGraphX(upper)} y={37 + i * 64} textAnchor="middle">{upper}</text>
      </g>)}
    </svg>
    <p data-protein-axis>Protein per feeding (g)</p>
    <figcaption>Calculated worked examples, not measured physiological response data or absolute protein requirements.</figcaption>
  </figure>;
}

export function ProteinWorkedExample() {
  const id = useId();
  const [mass, setMass] = useState(80);
  const lower = mass * 0.25, upper = mass * 0.40;
  return <section data-protein-interactive aria-labelledby={`${id}-title`}>
    <p data-protein-eyebrow>Interactive worked example</p><h4 id={`${id}-title`}>See how the calculation works.</h4>
    <p>Change the example body mass to explore the existing protein reference range.</p>
    <fieldset><legend>Example body mass (kg)</legend><div data-protein-choices>
      {proteinWorkedExamples.map(({ mass: value }) => <label key={value} data-selected={mass === value || undefined}>
        <input type="radio" name={`${id}-mass`} value={value} checked={mass === value} onChange={() => setMass(value)} /><span>{value} kg</span>
      </label>)}
    </div></fieldset>
    <div data-protein-example-results>
      <div><span>Lower end</span><p>{mass} × 0.25</p><strong>{lower} g</strong></div>
      <div><span>Upper end</span><p>{mass} × 0.40</p><strong>{upper} g</strong></div>
      <div><span>Practical starting range</span><output aria-live="polite" aria-atomic="true">{lower}–{upper} g<span>Protein per feeding</span></output></div>
    </div>
    <p data-protein-caption>Educational illustration of the existing formula, not an individual nutritional prescription.</p>
  </section>;
}

export default function PostWorkoutProteinRequirements({ title, body, researchReference }: { title: string; body: string; researchReference?: string }) {
  const id = useId();
  const parsed = parseProteinRequirements(body);
  // If the source structure changes, show the complete original instead of
  // silently dropping new prose or displaying stale worked examples.
  if (!parsed) return <PostWorkoutEditorial title={title} body={body} />;
  const { paragraphs: p, factors, factorConclusion } = parsed;
  const icons: IconKind[] = ["calendar", "scale", "dumbbell", "battery", "nutrition", "physiology"];
  return <article className={styles.lesson} data-pwn-protein aria-labelledby={`${id}-title`}>
    <header data-protein-intro><p data-protein-eyebrow>Applied sports nutrition</p><h3 id={`${id}-title`}>{title}</h3><p>{p[0]}</p></header>
    <div data-protein-feature>
      <p data-protein-eyebrow>Post-workout protein</p>
      <p data-protein-reference><strong>0.25–0.40</strong> <span>{p[1].slice("0.25–0.40 ".length)}</span></p>
      <p>Practical per-feeding reference range</p>
      <svg width="100%" height="64" role="img" aria-labelledby={`${id}-scale`}>
        <title id={`${id}-scale`}>Reference range 0.25–0.40 g/kg on a linear scale from 0 to 0.50 g/kg. Scale endpoints are not physiological limits.</title>
        <line x1="5%" x2="95%" y1="24" y2="24" stroke="#526174" strokeWidth="4" />
        <line x1="50%" x2="77%" y1="24" y2="24" stroke="#199DF2" strokeWidth="10" />
        {[{value:"0",x:"5%"},{value:"0.25",x:"50%"},{value:"0.40",x:"77%"},{value:"0.50",x:"95%"}].map(({value,x})=><g key={value}><line x1={x} x2={x} y1="17" y2="31" stroke="white" /><text x={x} y="53" textAnchor="middle" fill="white">{value}</text></g>)}
      </svg>
      <p data-protein-caption>g/kg of body mass · reference scale, not physiological limits</p>
    </div>
    <div data-protein-qualification><p>{p[2]}</p><p>{p[3]}</p></div>
    <section data-protein-examples><p data-protein-eyebrow>From science to practice</p><h4>{p[4]}</h4>
      <div data-protein-example-grid>{proteinWorkedExamples.map(({mass},i)=>{
        const start=5+i*3;
        return <div key={mass} data-protein-card><TeachingIcon kind="person" /><h5>{p[start]}</h5>
          <div>{p[start+1].split("\n").map(line=><p key={line}>{line}</p>)}</div>
          <p data-protein-card-result><span>Practical starting range: </span><strong>{p[start+2].slice("Practical starting range: ".length)}</strong></p>
        </div>;
      })}</div>
    </section>
    <ProteinRangeGraph /><ProteinWorkedExample />
    <section data-protein-variability><p data-protein-eyebrow>Understanding individual variability</p><h4>{p[14]}</h4><p>{p[15]}</p>
      <ul data-protein-factors>{factors.map((factor,i)=><li key={factor}><TeachingIcon kind={icons[i]} /><span>{factor}<span className="sr-only">{i<4?", ":i===4?" and ":" "}</span></span></li>)}</ul>
      <p>{factorConclusion}</p><p>{p[17]}</p>
    </section>
    <section data-protein-research><p data-protein-eyebrow><TeachingIcon kind="microscope" /> Research spotlight</p><h4>Is there an absolute protein ceiling?</h4>
      <div data-protein-study-comparison aria-label="Conceptual comparison, not measured serving volumes">
        <div><span>Comparison condition</span><strong>Smaller feeding</strong></div><span aria-hidden="true">↔</span><div><span>Large protein feeding</span><strong>100 g</strong></div>
      </div>
      <p data-protein-caption>Conceptual comparison. These panels do not represent measured serving volumes or response magnitudes.</p>
      <p>{p[18]}</p>
      <div data-protein-study-panels><div><h5>What the research does not establish</h5><p>{p[19]}</p></div><div><h5>What the research demonstrates</h5><p>{p[20]}</p></div></div>
      {researchReference && <p data-protein-citation><span>Research reference</span>{researchReference}</p>}
    </section>
    <div data-protein-coaching><CoachInsight><TeachingIcon kind="quote" /><h4>{p[21]}</h4><p data-protein-coaching-lead>{p[22]}</p>
      <ol aria-label="Coaching sequence"><li>Body mass</li><li>Starting range</li><li>Individual considerations</li></ol>
      <p>{p[23]}</p><p>{p[24]}</p>
      <footer><strong>Coach Mike</strong><span>M.Sc, PGCE, BA (Hons), SENr</span><span>Creator of Elite Pocket PT</span></footer>
    </CoachInsight></div>
  </article>;
}
