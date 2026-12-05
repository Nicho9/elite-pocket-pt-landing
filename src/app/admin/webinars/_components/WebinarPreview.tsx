"use client";

import { useState } from "react";
import type { EditorBlock, EditorQuestion, WebinarDocument } from "../../../../lib/webinarEditorModel";
import { PostWorkoutTextBody } from "../../../vip-webinars/_components/PostWorkoutWebinarContent";
import PostWorkoutNutritionCalculator from "../../../vip-webinars/_components/PostWorkoutNutritionCalculator";
import PostWorkoutSales from "../../../vip-webinars/_components/PostWorkoutSales";
import PostWorkoutProteinRequirements, { isProteinRequirementsBlock } from "../../../vip-webinars/_components/PostWorkoutProteinRequirements";
import blueprintStyles from "../../../vip-webinars/_components/PostWorkoutWebinar.module.css";
import styles from "./WebinarEditor.module.css";
import PreviewMedia from "./PreviewMedia";


function PreviewQuiz({ questions }: { questions: EditorQuestion[] }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  if (!questions.length) return null;
  return <section className={styles.previewQuiz} aria-label="Quiz preview"><h3>Knowledge check</h3>
    {questions.map((q, i) => <fieldset key={q.id}><legend>{i + 1}. {q.text || "Untitled question"}</legend>
      {q.options.length ? q.options.map((option, index) => <label key={index}><input type="radio" name={`preview-${q.id}`} checked={answers[q.id] === String(index)} onChange={() => { setAnswers({ ...answers, [q.id]: String(index) }); setChecked(false); }} />{option || `Option ${index + 1}`}</label>)
        : <label>Response<textarea value={answers[q.id] || ""} onChange={(e) => { setAnswers({ ...answers, [q.id]: e.target.value }); setChecked(false); }} /></label>}
      {checked && <p role="status">{!q.options.length || !q.answer ? "Reflection recorded for this preview only." : q.options[Number(answers[q.id])] === q.answer ? "Correct." : `Review this answer. Correct answer: ${q.answer}`}{q.explanation && ` ${q.explanation}`}</p>}
    </fieldset>)}
    <button type="button" className={styles.primary} disabled={questions.some((q) => answers[q.id] === undefined || answers[q.id] === "")} onClick={() => setChecked(true)}>Check answers</button>
    <p className={styles.help}>Preview only. Answers and completion are never saved.</p>
  </section>;
}

function Block({ block, blueprint }: { block: EditorBlock; blueprint: boolean }) {
  const body = blueprint ? <PostWorkoutTextBody body={block.body} /> : <p className={styles.previewText}>{block.body}</p>;
  if (block.kind === "dropdown") return <div>{block.items.length ? block.items.map((item) => <details key={item.id}><summary>{item.title || "Untitled dropdown"}</summary><p className={styles.previewText}>{item.body}</p></details>) : <details><summary>{block.title || "More information"}</summary>{body}</details>}</div>;
  return <div className={styles.previewBlock}>
    {block.title && <h3>{block.title}</h3>}
    {["image", "infographic", "video"].includes(block.kind) && <PreviewMedia key={block.mediaUrl} url={block.mediaUrl} title={block.title} video={block.kind === "video"} />}
    {block.body && body}
    {block.kind === "unsupported" && <p>Specialised block: {block.originalKind || "unknown type"}. Its original content is retained.</p>}
  </div>;
}

// Presentation only. Never import the public page: it owns registration,
// subscription routing, progress persistence and automatic assessment email.
export default function WebinarPreview({ document: doc }: { document: WebinarDocument }) {
  return <div className={`${styles.previewCanvas} ${doc.protected ? blueprintStyles.masterclass : ""}`} data-webinar-preview data-post-workout={doc.protected || undefined} onAuxClick={(event) => { if (event.target instanceof Element && event.target.closest("a")) event.preventDefault(); }} onClick={(event) => { if (event.target instanceof Element && event.target.closest("a")) event.preventDefault(); }}>
    {doc.cover && <div className={styles.previewCover}><PreviewMedia key={doc.cover} url={doc.cover} title={doc.title} /></div>}
    <header className={styles.previewIntro}><p className={styles.eyebrow}>Elite Pocket PT · {doc.access === "vip" ? "VIP education" : "Free education"}</p>
      <h1>{doc.title || "Untitled webinar"}</h1><p>{doc.shortDescription || "Your short description will appear here."}</p>
      {doc.duration && <span>{doc.duration} minutes</span>}{doc.fullDescription && <p className={styles.previewText}>{doc.fullDescription}</p>}
    </header>
    {!doc.sections.length && <div className={styles.empty}>Add your first section to start building this webinar.</div>}
    {doc.sections.map((section, index) => <section className={styles.previewSection} key={section.id}>
      <p className={styles.eyebrow}>Section {index + 1} of {doc.sections.length}</p><h2>{section.title || "Untitled section"}</h2>
      {section.description && <p className={styles.previewText}>{section.description}</p>}
      {doc.protected && section.id === "33b4fdd3-ec70-4c67-9e52-fba704bce6a2" ? <PostWorkoutSales blocks={section.blocks.map((b) => ({ id: b.id, title: b.title, body: b.body, type: b.kind, mediaUrl: b.mediaUrl }))} /> : section.blocks.map((block) =>
        isProteinRequirementsBlock(doc.slug, section.id, block.id) ? <PostWorkoutProteinRequirements key={block.id} title={block.title} body={block.body} researchReference={section.blocks.flatMap((b) => b.body.split("\n")).find((line) => line.trim().startsWith("Trommelen J et al."))?.trim()} /> : <Block key={block.id} block={block} blueprint={doc.protected} />)}
      {doc.protected && section.id === "00805478-28a2-4fc3-9e97-08fbe62cdf10" && <PostWorkoutNutritionCalculator />}
      <PreviewQuiz key={JSON.stringify(section.questions)} questions={section.questions} />
    </section>)}
  </div>;
}
