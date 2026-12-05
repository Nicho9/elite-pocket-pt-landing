"use client";

import { useId, useState, type ReactNode } from "react";
import { PostWorkoutImage, PostWorkoutTextBody } from "./PostWorkoutWebinarContent";
import { isApprovedSalesPhoto, type SalesMediaConfig } from "./postWorkoutSalesAssets";

function ProfileIcon({ kind = "connected" }: { kind?: string }) {
  const paths: Record<string, ReactNode> = {
    credentials: <><path d="m2 8 10-5 10 5-10 5L2 8Zm4 2v7c4 3 8 3 12 0v-7M22 8v8" /></>,
    training: <><path d="m6 6 12 12M4 8l4-4m8 16 4-4M2 6l4-4m12 20 4-4" /></>,
    nutrition: <><path d="M12 7c-5-4-10 0-8 6 2 7 5 8 8 6 3 2 6 1 8-6 2-6-3-10-8-6Zm0 0c0-3 2-5 5-5" /></>,
    recovery: <><path d="M20 8h-4l-3 8-3-12-3 8H2" /><path d="M4 4a10 10 0 1 1-1 13" /></>,
    individual: <><circle cx="12" cy="6" r="3" /><path d="M5 21v-3a7 7 0 0 1 14 0v3" /></>,
    consistency: <><path d="M3 11a9 9 0 0 1 15-7l3 3M21 3v4h-4M21 13A9 9 0 0 1 6 20l-3-3M3 21v-4h4" /></>,
    connected: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /><path d="M14 6h4v4M6 14v4h4" /></>,
  };
  return <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[kind] || paths.connected}</svg>;
}

export function SalesAccordion({ title, subtitle, icon, sourceId, kind, children }: {
  title: string; subtitle: string; icon: string; sourceId?: string; kind: string; children: ReactNode;
}) {
  return <details data-sales-accordion={kind} data-sales-source={sourceId}>
    <summary><span data-accordion-icon><ProfileIcon kind={icon} /></span><span><span data-accordion-title>{title}</span><span data-accordion-subtitle>{subtitle}</span></span>
      <svg data-accordion-chevron aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
    </summary><div data-accordion-content>{children}</div>
  </details>;
}

const principles = [
  ["Training progression", "training"], ["Exercise selection", "training"], ["Recovery", "recovery"],
  ["Nutrition", "nutrition"], ["Individual circumstances", "individual"], ["Long-term consistency", "consistency"],
] as const;

export function CoachingPhilosophyDiagram() {
  const id = useId();
  const nodes = [
    { label: "Training", x: 160, y: 44 }, { label: "Nutrition", x: 252, y: 135 },
    { label: "Health", x: 222, y: 318 }, { label: "Recovery", x: 92, y: 318 }, { label: "Consistency", x: 68, y: 135 },
  ];
  return <figure data-coaching-diagram>
    <div><p data-sales-label>The Elite Pocket PT philosophy</p><h4>Everything working together.</h4>
      <p>The individual and their goals sit at the centre of training, nutrition, health, recovery and consistency.</p>
    </div>
    <svg role="img" aria-labelledby={`${id}-title ${id}-description`} aria-describedby={`${id}-caption`} viewBox="0 0 320 370" width="320" height="370">
      <title id={`${id}-title`}>An individual-centred coaching philosophy</title>
      <desc id={`${id}-description`}>Five connected principles: training, nutrition, health, recovery and consistency, surrounding the individual and their goals. Connections show a shared coaching focus, not measured effects.</desc>
      <path d="M160 44 252 135 222 318 92 318 68 135Z" fill="none" stroke="#DCE4EF" strokeWidth="2" />
      {nodes.map(({ label, x, y }) => <line key={label} x1="160" y1="202" x2={x} y2={y} stroke="#199DF2" strokeWidth="2" />)}
      <circle cx="160" cy="202" r="57" fill="#0C1729" />
      <text x="160" y="182" textAnchor="middle" fill="#FFFFFF" fontSize="20" fontWeight="700"><tspan x="160">Individual</tspan><tspan x="160" dy="24" fontSize="17">and their</tspan><tspan x="160" dy="23" fontSize="17">goals</tspan></text>
      {nodes.map(({ label, x, y }) => <g key={label}><rect x={x - 64} y={y - 21} width="128" height="42" rx="12" fill="#F3F6FA" stroke="#DCE4EF" /><text x={x} y={y + 7} textAnchor="middle" fill="#0C1729" fontSize="19" fontWeight="600">{label}</text></g>)}
    </svg>
    <figcaption id={`${id}-caption`}>Conceptual coaching graphic — not measured scientific data or a causal model.</figcaption>
  </figure>;
}

// Style explicitly authored paragraphs without rewriting them. Unknown future
// paragraphs pass through the existing renderer, so source updates are retained.
export function CoachProfessionalProfile({ body, sourceId, media }: { body: string; sourceId: string; media: SalesMediaConfig }) {
  const paragraphs = body.trim().split(/\n\s*\n/);
  return <SalesAccordion kind="professional" icon="credentials" title="Explore Coach Mike’s professional background and coaching philosophy"
    subtitle="The expertise behind Elite Pocket PT — qualifications, experience and purpose." sourceId={sourceId}>
    <div data-professional-profile>
      {paragraphs.map((paragraph, index) => {
        if (paragraph.startsWith("YOU HAVE LEARNED THE SCIENCE")) return <p key={index} data-sales-label>{paragraph}</p>;
        if (paragraph === "My professional background includes:") return <h4 key={index}>{paragraph}</h4>;
        if (/^M\.Sc\s*—/.test(paragraph)) return <dl key={index} data-profile-qualifications>{paragraph.split("\n").filter(Boolean).map(line => {
          const [qualification, ...description] = line.split(/\s*—\s*/);
          return <div key={line}><dt>{qualification}</dt><dd><span className="sr-only"> — </span>{description.join(" — ")}</dd></div>;
        })}</dl>;
        if (paragraph.startsWith("I bring more than 20 years")) return <div key={index} data-profile-experience><strong>20+</strong><p>{paragraph}</p>
          {media.peopleWorkedWith?.approved && <p data-sales-people>{media.peopleWorkedWith.label}</p>}</div>;
        if (paragraph.startsWith("My professional experience includes")) return <section key={index} data-profile-sport><h4>Experience across elite sporting environments</h4><p>{paragraph}</p>
          <div data-sales-experience-photos>{Object.entries(media.experiencePhotos).filter(([, photo]) => isApprovedSalesPhoto(photo)).map(([key, photo]) => photo && <PostWorkoutImage key={key} src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} />)}</div>
          <p data-sales-note>Professional experience with athletes; no official partnership or endorsement implied.</p></section>;
        if (paragraph === "GOOD COACHING IS MORE THAN A WORKOUT PLAN.") return <h4 key={index} data-profile-philosophy-title>{paragraph}</h4>;
        if (paragraph.startsWith("It requires understanding training progression")) return <div key={index}><p>{paragraph}</p>
          <ul data-profile-principles>{principles.map(([label, icon]) => <li key={label}><ProfileIcon kind={icon} /><span>{label}</span></li>)}</ul></div>;
        if (paragraph === "The aim is simple:") return <h4 key={index} data-profile-mission-label>{paragraph}</h4>;
        if (paragraph.startsWith("Give more people access")) return <div key={index} data-profile-mission><p>{paragraph}</p></div>;
        return <div key={index} data-profile-prose><PostWorkoutTextBody body={paragraph} headingLevel={4} /></div>;
      })}
      <CoachingPhilosophyDiagram />
    </div>
  </SalesAccordion>;
}

export const reflectionQuestions = [
  "Are your sessions structured appropriately?",
  "Are you progressing rather than simply repeating workouts?",
  "Are your nutrition habits supporting your goals?",
  "Are you paying attention to recovery?",
  "Do you have a clear way to monitor your progress?",
] as const;

export function OptionalSelfReflection() {
  const id = useId();
  const [answers, setAnswers] = useState<Record<number, string>>({});
  return <div data-sales-reflection>
    <header><p data-sales-label>A moment for reflection</p><h4>How well are you applying these principles?</h4><p id={`${id}-note`}>Optional self-reflection, not a validated assessment. There is no score. Responses stay in this view and are not saved or sent anywhere.</p></header>
    {reflectionQuestions.map((question, index) => <fieldset key={question} aria-describedby={`${id}-note`}>
      <legend>{question}</legend><div data-reflection-options>{["Yes", "Sometimes", "No"].map(answer => <label key={answer} data-selected={answers[index] === answer}>
        <input type="radio" name={`${id}-${index}`} value={answer} checked={answers[index] === answer} onChange={() => setAnswers(current => ({ ...current, [index]: answer }))} /><span>{answer}</span>
      </label>)}</div>
    </fieldset>)}
    <button type="button" onClick={() => setAnswers({})}>Clear my responses</button>
  </div>;
}

const recap = [
  ["You now understand why protein", "Protein quantity and timing", "nutrition"],
  ["You understand when carbohydrate", "Carbohydrate replenishment", "training"],
  ["You know why dietary fat", "The role of dietary fat", "nutrition"],
  ["And you have a practical calculator", "Your personalised nutrition blueprint", "connected"],
] as const;

export function KnowledgeIntoAction({ body, sourceId }: { body: string; sourceId: string }) {
  const paragraphs = body.trim().split(/\n\s*\n/);
  const recapText = paragraphs.filter(p => recap.some(([start]) => p.startsWith(start)));
  const connection = paragraphs.findIndex(p => p === "THIS IS WHERE ELITE POCKET PT COMES IN.");
  // Only transform the known complete source structure; preserve any unfamiliar
  // future version intact rather than dropping material based on a loose guess.
  const questionIndex = paragraphs.indexOf(reflectionQuestions[0]);
  const knownQuestions = questionIndex >= 0 && reflectionQuestions.every((q, i) => paragraphs[questionIndex + i]?.replace(/^And do /, "Do ") === q);
  const structured = recapText.length === 4 && recap.every(([start], i) => paragraphs[i + 1]?.startsWith(start)) && knownQuestions && connection === questionIndex + 5;
  return <SalesAccordion kind="application" icon="connected" title="Knowing what to do is only the beginning."
    subtitle="From education to action — turn knowledge into consistent application." sourceId={sourceId}>
    {structured ? <div data-knowledge-application>
      <h4>Look at what you’ve learned today.</h4><p>{paragraphs[0]}</p>
      <div data-learning-recap>{recap.map(([start, title, icon]) => <div key={title}><ProfileIcon kind={icon} /><h5>{title}</h5><p>{paragraphs.find(p => p.startsWith(start))}</p></div>)}</div>
      {paragraphs.slice(5, questionIndex).map(p => <p key={p} data-application-bridge>{p}</p>)}
      <ol data-application-sequence aria-label="Conceptual relationship between knowledge and application"><li>Knowledge</li><li>Structure</li><li>Consistent application</li></ol>
      <OptionalSelfReflection />
      <div data-connected-system><p data-sales-label>{paragraphs[connection]}</p><h4>One connected coaching system.</h4>
        <ul aria-label="Connected areas"><li>Training</li><li>Nutrition</li><li>Health</li><li>Progress tracking</li></ul>
        {paragraphs.slice(connection + 1).map(p => <p key={p}>{p}</p>)}
      </div>
    </div> : <><PostWorkoutTextBody body={body} headingLevel={4} /><OptionalSelfReflection /></>}
  </SalesAccordion>;
}
