"use client";

import Image from "next/image";
import { Fragment, useEffect, useId, useRef, useState, type HTMLAttributes, type ReactNode } from "react";

// An optimiser failure must never strand an approved figure in a blank frame.
// Retain responsive optimisation first, then retry the exact original asset.
export function PostWorkoutImage({ src, alt, priority = false, width = 1672, height = 941, sizes = "(min-width: 1200px) 1120px, calc(100vw - 40px)" }: {
  src: string; alt: string; priority?: boolean; width?: number; height?: number; sizes?: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(priority);
  const [delivery, setDelivery] = useState<"optimized" | "original">("optimized");
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (visible || !frame.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "600px" });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [visible]);
  useEffect(() => {
    if (!visible || status !== "loading") return;
    const timer = window.setTimeout(() => {
      if (delivery === "optimized") setDelivery("original");
      else setStatus("failed");
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [visible, status, delivery, attempt]);
  return <div ref={frame} data-pwn-image data-pwn-image-state={status} data-pwn-delivery={delivery}
    style={status === "failed" ? undefined : { aspectRatio: `${width} / ${height}` }}>
    {status !== "failed" && <Image key={`${src}-${delivery}-${attempt}`} src={src} alt={alt} fill sizes={sizes}
      unoptimized={delivery === "original"} loading={visible ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined}
      className="object-contain" onLoad={() => setStatus("loaded")}
      onError={() => delivery === "optimized" ? setDelivery("original") : setStatus("failed")} />}
    {status === "loading" && <span data-pwn-image-loading role="status">Loading image…</span>}
    {status === "failed" && <div data-pwn-image-error role="status">
      <p><strong>Image unavailable</strong></p><p>{alt}</p>
      <p>The image could not be loaded. You can retry or open the original.</p>
      <button type="button" onClick={() => { setDelivery("original"); setAttempt((value) => value + 1); setStatus("loading"); }}>Retry image</button>
      <a href={src} target="_blank" rel="noopener noreferrer">Open original image <span className="sr-only">(opens in a new tab)</span></a>
    </div>}
  </div>;
}

type TextBlock =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "ordered" | "unordered"; items: Array<{ text: string; number?: number }> };

const numberedItem = /^(\d+)[.)]\s+(.+)$/;
const bulletItem = /^(?:•|-|\*)\s+(.+)$/;
const teachingPanel = /^(?:(?:SCENARIO|CASE|SITUATION|QUESTION)\s+\d+\b|(?:ATHLETE|PERSON|EXAMPLE|MEAL)\s+[A-Z]\s*[—–:])/i;
const takeawayHeading = /(?:TAKEAWAY|THINGS TO REMEMBER|IMPORTANT DISTINCTION|FINAL PRINCIPLE|PRACTICAL ACTION)/i;
const questionText = (text: string) => /\?["”']?$/.test(text.trim());
const referenceText = (text: string) => /(?:et al\.|\b(?:19|20)\d{2}\.$|https?:\/\/)/.test(text);

function headingText(line: string) {
  const markdown = line.match(/^#{1,6}\s+(.+)$/);
  if (markdown) return markdown[1];
  if (teachingPanel.test(line)) return line;
  // The authored webinar uses short, standalone uppercase section headings.
  return line.length <= 140 && /\p{L}/u.test(line) && line === line.toLocaleUpperCase() ? line : null;
}

function parseTextRun(body: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  let paragraph: string[] = [];
  function flushParagraph() {
    if (paragraph.length) blocks.push({ kind: "paragraph", text: paragraph.join("\n") });
    paragraph = [];
  }
  for (const rawLine of body.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line) { flushParagraph(); continue; }
    const numbered = line.match(numberedItem);
    const bullet = line.match(bulletItem);
    if (numbered && headingText(numbered[2])) {
      flushParagraph();
      blocks.push({ kind: "heading", text: line });
    } else if (numbered || bullet) {
      flushParagraph();
      const kind = numbered ? "ordered" : "unordered";
      const item = numbered ? { number: Number(numbered[1]), text: numbered[2] } : { text: bullet![1] };
      const previous = blocks.at(-1);
      if (previous?.kind === kind && (kind === "unordered" || item.number === (previous.items.at(-1)?.number ?? 0) + 1)) {
        previous.items.push(item);
      } else {
        blocks.push({ kind, items: [item] });
      }
    } else {
      const heading = headingText(line);
      if (heading) {
        flushParagraph();
        blocks.push({ kind: "heading", text: heading });
      } else {
        const previous = blocks.at(-1);
        if (/^\s+/.test(rawLine) && !paragraph.length && (previous?.kind === "ordered" || previous?.kind === "unordered")) {
          previous.items[previous.items.length - 1].text += `\n${line}`;
        } else {
          paragraph.push(line);
        }
      }
    }
  }
  flushParagraph();
  return blocks;
}

export function parsePostWorkoutText(body: string): TextBlock[] {
  // This webinar uses a single blank line even between consecutive sentences.
  // Reflow only short prose runs. Preserve multi-sentence paragraphs, references,
  // questions, lists, label/value lines and explicit larger paragraph breaks.
  return body.replace(/\r\n?/g, "\n").split(/\n(?:[ \t]*\n){2,}/).flatMap((run) => {
    const grouped: TextBlock[] = [];
    let sourceParagraphs = 0;
    let previousWasShortProse = false;
    for (const block of parseTextRun(run)) {
      const text = block.kind === "paragraph" ? block.text : "";
      const shortProse = !!text && text.length <= 280 && !/[\n:]|[.!?]\s+[A-Z]/.test(text) &&
        !questionText(text) && !referenceText(text) && !/^(?:Person|Athlete) [A-Z]\b/.test(text);
      const previous = grouped.at(-1);
      if (shortProse && previousWasShortProse && previous?.kind === "paragraph" &&
          sourceParagraphs < 3 && previous.text.length + text.length < 520) {
        previous.text += ` ${text}`;
        sourceParagraphs++;
      } else {
        grouped.push(block);
        sourceParagraphs = 1;
      }
      previousWasShortProse = shortProse;
    }
    return grouped;
  });
}

function TextLines({ text }: { text: string }) {
  const lines = text.split("\n");
  if (lines.length > 1 && lines.every((line) => /[.!]["”']?$/.test(line) && !referenceText(line))) return <>{lines.join(" ")}</>;
  return text.split("\n").map((line, index) => <Fragment key={index}>{index > 0 && <br />}{line}</Fragment>);
}

export function PostWorkoutTextBody({ body, headingLevel = 4 }: { body: string; headingLevel?: 4 | 5 }) {
  const Heading = headingLevel === 5 ? "h5" : "h4";
  const blocks = parsePostWorkoutText(body);
  function renderBlock(block: TextBlock, index: number) {
    if (block.kind === "heading") return <Heading key={index}>{block.text}</Heading>;
    if (block.kind === "paragraph") return <p key={index}><TextLines text={block.text} /></p>;
    const List = block.kind === "ordered" ? "ol" : "ul";
    return (
      <List key={index} start={block.kind === "ordered" ? block.items[0].number : undefined}
        className={block.kind === "ordered" ? "list-decimal" : "list-disc"}>
        {block.items.map((item, itemIndex) => <li key={itemIndex} value={item.number}><TextLines text={item.text} /></li>)}
      </List>
    );
  }
  const content = [];
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (block.kind === "heading" && /^(?:PRIORITY \d+|\d+\. (?:REPAIR|REFUEL|REHYDRATE|DIGESTION|GLUCOSE|GLYCOGEN|POST-EXERCISE))\b/.test(block.text)) {
      const end = blocks.findIndex((next, nextIndex) => nextIndex > index && next.kind === "heading");
      const nextIndex = end < 0 ? blocks.length : end;
      content.push(<section key={index} data-pwn-process-step>{blocks.slice(index, nextIndex).map(renderBlock)}</section>);
      index = nextIndex - 1;
    } else if (block.kind === "heading" && /REFERENCES/.test(block.text)) {
      const end = blocks.findIndex((next, nextIndex) => nextIndex > index && next.kind === "heading");
      const nextIndex = end < 0 ? blocks.length : end;
      content.push(<ResearchReferences key={index} title={block.text}>{blocks.slice(index + 1, nextIndex).map(renderBlock)}</ResearchReferences>);
      index = nextIndex - 1;
    } else if (block.kind === "heading" && /^(?:ATHLETE|PERSON|EXAMPLE|MEAL)\s+[A-Z]\s*[—–:]/i.test(block.text)) {
      const panels: ReactNode[] = [];
      let cursor = index;
      while (cursor < blocks.length) {
        const start = blocks[cursor];
        if (start.kind !== "heading" || !/^(?:ATHLETE|PERSON|EXAMPLE|MEAL)\s+[A-Z]\s*[—–:]/i.test(start.text)) break;
        const end = blocks.findIndex((next, nextIndex) => nextIndex > cursor && next.kind === "heading");
        const nextIndex = end < 0 ? blocks.length : end;
        panels.push(<section key={cursor}>{blocks.slice(cursor, nextIndex).map(renderBlock)}</section>);
        cursor = nextIndex;
      }
      content.push(<EducationalComparison key={index}>{panels}</EducationalComparison>);
      index = cursor - 1;
    } else if (block.kind === "heading" && /COACHING (?:TAKEAWAY|APPLICATION|EXAMPLE|PRINCIPLE)/.test(block.text)) {
      const end = blocks.findIndex((next, nextIndex) => nextIndex > index && next.kind === "heading");
      const nextIndex = end < 0 ? blocks.length : end;
      content.push(<CoachInsight key={index}>{blocks.slice(index, nextIndex).map(renderBlock)}</CoachInsight>);
      index = nextIndex - 1;
    } else if (block.kind === "heading" && (teachingPanel.test(block.text) || takeawayHeading.test(block.text) || /(?:KEY PRINCIPLES|KEY TAKEAWAYS)/.test(block.text))) {
      const end = blocks.findIndex((next, nextIndex) => nextIndex > index && next.kind === "heading");
      const nextIndex = end < 0 ? blocks.length : end;
      content.push(<section key={index} data-pwn-teaching={/PRACTICAL ACTION/.test(block.text) ? "application" : takeawayHeading.test(block.text) || /KEY PRINCIPLES|KEY TAKEAWAYS/.test(block.text) ? "takeaway" : "scenario"}>
        {blocks.slice(index, nextIndex).map(renderBlock)}
      </section>);
      index = nextIndex - 1;
    } else if (block.kind === "paragraph" && /^(?:Person|Athlete) [A-Z]\b/.test(block.text)) {
      const comparison: TextBlock[] = [block];
      while (blocks[index + 1]?.kind === "paragraph" && /^(?:Person|Athlete) [A-Z]\b/.test((blocks[index + 1] as { text: string }).text)) comparison.push(blocks[++index]);
      content.push(<EducationalComparison key={`comparison-${index}`}>
        {comparison.map((item, itemIndex) => {
          const parts = item.kind === "paragraph" ? item.text.match(/^((?:Person|Athlete) [A-Z])\b([\s\S]*)$/) : null;
          return <div key={itemIndex}>{parts ? <><Heading>{parts[1]}</Heading><p><TextLines text={parts[2].trim()} /></p></> : renderBlock(item, itemIndex)}</div>;
        })}
      </EducationalComparison>);
    } else if (block.kind === "paragraph" && questionText(block.text)) {
      const questions: TextBlock[] = [block];
      while (blocks[index + 1]?.kind === "paragraph" && questionText((blocks[index + 1] as { text: string }).text)) questions.push(blocks[++index]);
      content.push(<div key={`question-${index}`} data-pwn-question>{questions.map(renderBlock)}</div>);
    } else {
      content.push(renderBlock(block, index));
    }
  }
  return (
    <div data-pwn-prose className="mx-auto w-full min-w-0 max-w-[70ch] break-words text-base leading-[1.75] text-[#344359] sm:text-[1.0625rem]">
      {content}
    </div>
  );
}

// Only media explanations use this filter. Teaching text and quiz questions are
// never rewritten. Explicit production-note paragraphs/comments are not lessons.
const internalNote = /^(?:\[\s*)?(?:(?:internal(?:[- ]only)?|production|filming|development|developer|editorial|design)\s*(?:notes?|instructions?|comments?)?(?:\s*[:—-]|\s*$)|todo\b|reserved for\b|film (?:after|once|when)\b|filming (?:will|to)\b|(?:video|image|infographic) to be added\b|(?:add|insert|replace|generate|upload) (?:the |an? |this )?(?:video|image|infographic|placeholder)\b|do not generate\b)/i;

// Legacy Section 4 video brief: only these authored production paragraphs are
// instructions. Keep the educational script and any later lesson text intact;
// in particular, do not discard everything after the "Filming note" heading.
const legacyVideoInstructions = new Set([
  "COACH MIKE VIDEO — TO BE FILMED",
  "Suggested duration: 45–60 seconds.",
  "Teaching objective:",
  "Suggested script:",
  "Coach Mike speaks directly to camera in a premium training environment.",
  "No artificial presenter, no generated voice and no fabricated app interface.",
]);

export function learnerFacingMediaBody(body: string, title = "") {
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const paragraphs = body.replace(/<!--[^]*?-->/g, "").replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  return paragraphs.flatMap((paragraph) => {
    const trimmed = paragraph.trim();
    if (!trimmed || internalNote.test(trimmed) || legacyVideoInstructions.has(trimmed.replace(/\s+/g, " "))) return [];
    // Remove the directive while retaining its educational point.
    if (trimmed === "Explain that carbohydrate recovery requirements are not identical after every workout.") {
      return ["Carbohydrate recovery requirements are not identical after every workout."];
    }
    const lines = trimmed.split("\n").flatMap((line) => line.trim().split(/(?<=[.!?])\s+(?=(?:internal|production|filming|development|developer|editorial|design|TODO|reserved for|film after|do not generate)\b)/i));
    // Drop an explicit note and its following lines, never just its heading.
    const noteIndex = lines.findIndex((line) => internalNote.test(line));
    const visible = (noteIndex < 0 ? lines : lines.slice(0, noteIndex)).join("\n");
    return visible && normalize(visible) !== normalize(title) ? [visible] : [];
  }).join("\n\n");
}

export function PostWorkoutInfographicExplanation({ body, title }: { body: string; title: string }) {
  const explanation = learnerFacingMediaBody(body, title);
  if (!explanation) return null;
  return (
    <details open data-pwn-disclosure data-pwn-science className="mt-5 rounded-xl bg-[#F5F8FC] p-4 sm:p-5">
      <summary className="min-h-12 cursor-pointer py-2 font-bold text-[#1157D8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
        Read the infographic explanation
      </summary>
      <div className="mt-4"><PostWorkoutTextBody body={explanation} /></div>
    </details>
  );
}

type DropdownPart = { title: string | null; body: string };

export function splitPostWorkoutDropdown(body: string): DropdownPart[] {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const isPanelHeading = (line: string) => /^(?:MYTH|SCENARIO|CASE|SITUATION)\s+\d+\s*[:.—–)-]/i.test(line.trim());
  // No inferred boundaries: unfamiliar content stays intact in one panel.
  if (lines.filter(isPanelHeading).length < 2) return [{ title: null, body }];
  const parts: DropdownPart[] = [];
  let title: string | null = null;
  let current: string[] = [];
  function flush() {
    if (title || current.some((line) => line.trim())) parts.push({ title, body: current.join("\n").trim() });
    current = [];
  }
  for (const line of lines) {
    if (isPanelHeading(line)) {
      flush();
      title = line.trim();
    } else if (/^(?:THE )?(?:COACHING )?TAKEAWAY\b/i.test(line.trim())) {
      flush();
      title = null;
      current.push(line);
    } else {
      current.push(line);
    }
  }
  flush();
  return parts;
}

export function PostWorkoutDropdown({ title, body }: { title: string; body: string }) {
  const parts = splitPostWorkoutDropdown(body);
  const hasPanels = parts.some((part) => part.title);
  return (
    <section data-pwn-dropdown className="min-w-0 space-y-3">
      {hasPanels && title && <h3 className="text-xl font-bold text-[#101B35]">{title}</h3>}
      {parts.map((part, index) => part.title || !hasPanels ? (
        <details data-pwn-disclosure data-pwn-myth={/^MYTH\b/i.test(part.title || "") || undefined} key={index} className="rounded-xl bg-[#F5F8FC] p-4 sm:p-5">
          <summary className="min-h-12 cursor-pointer py-2 text-base font-bold leading-7 text-[#101B35] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#155EDB]">
            {part.title || title || "More detail"}
          </summary>
          <div className="mt-4"><PostWorkoutTextBody body={part.body} /></div>
        </details>
      ) : <PostWorkoutTextBody key={index} body={part.body} />)}
    </section>
  );
}

export function PostWorkoutVideoPlaceholder() {
  // Placeholder bodies are authoring notes; never expose them or a fake player.
  return (
    <div data-pwn-video className="flex min-h-36 items-center justify-center rounded-xl bg-[#101B35] px-6 py-8 text-center">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#A9CAFF]">A message from your coach</p>
        <h3 className="mt-3 text-xl font-bold text-white">Coach Mike video coming soon</h3>
      </div>
    </div>
  );
}

export function PostWorkoutSectionHero({ src, alt }: { src: string; alt: string }) {
  return (
    <div data-pwn-hero className="relative mt-7 w-full overflow-hidden rounded-xl bg-[#EAF2FF]">
      <PostWorkoutImage key={src} src={src} alt={alt} />
    </div>
  );
}

export function EducationalComparison({ children }: { children: ReactNode }) {
  return <div data-pwn-comparison className="grid min-w-0 gap-4 sm:grid-cols-2">{children}</div>;
}

export function CoachInsight({ children }: { children: ReactNode }) {
  // Only wraps authored coaching content. Never manufactures a quotation.
  return <aside data-pwn-insight><p data-pwn-eyebrow>Coach Mike’s insight</p>{children}</aside>;
}

export function ResearchReferences({ title, children }: { title: string; children: ReactNode }) {
  return <details data-pwn-references><summary>{title}</summary><div>{children}</div></details>;
}

export function ScientificFigure(props: HTMLAttributes<HTMLElement>) {
  return <figure {...props} data-pwn-figure />;
}

export function PostWorkoutEditorial({ title, body }: { title: string; body: string }) {
  // This exact authored passage is given emphasis, without changing its words or order.
  const insightStart = body.indexOf('Instead of asking, "What\'s the most important meal?"');
  const insightEnd = insightStart < 0 ? -1 : body.indexOf("That question changes everything.", insightStart);
  const end = insightEnd < 0 ? -1 : insightEnd + "That question changes everything.".length;
  return <article data-pwn-text data-pwn-recap={/^Section \d/.test(title) || undefined}>
    {title && <header><h3>{title}</h3></header>}
    {end < 0 ? <PostWorkoutTextBody body={body} /> : <>
      <PostWorkoutTextBody body={body.slice(0, insightStart)} />
      <CoachInsight><PostWorkoutTextBody body={body.slice(insightStart, end)} /></CoachInsight>
      <PostWorkoutTextBody body={body.slice(end)} />
    </>}
  </article>;
}

export function KnowledgeCheck({ question, options, correctAnswer, explanation }: {
  question: string; options: string[]; correctAnswer: string; explanation?: string;
}) {
  const id = useId();
  const [selected, setSelected] = useState("");
  const [submitted, setSubmitted] = useState(false);
  // Uses an existing approved question and its exact answer matching; no progress callbacks.
  if (!question || !correctAnswer || !options.some((option) => option.trim() === correctAnswer.trim())) return null;
  const correct = selected.trim() === correctAnswer.trim();
  return <section data-pwn-practice aria-labelledby={`${id}-title`}>
    <p data-pwn-eyebrow>Put the science into practice</p>
    <h3 id={`${id}-title`}>A quick knowledge check</h3>
    <p data-pwn-practice-note>Optional practice. Your section quiz and progress are unchanged.</p>
    <form onSubmit={(event) => { event.preventDefault(); if (selected) setSubmitted(true); }}>
      <fieldset><legend>{question}</legend>
        <div data-pwn-practice-options>{options.map((option, index) => <label key={index} data-selected={selected === option || undefined}>
          <input type="radio" name={`${id}-practice`} value={option} checked={selected === option}
            onChange={() => { setSelected(option); setSubmitted(false); }} />
          <span>{option}</span>
        </label>)}</div>
      </fieldset>
      <button type="submit" disabled={!selected}>Check my understanding</button>
    </form>
    <div role="status" aria-live="polite" aria-atomic="true">
      {submitted && <div data-pwn-practice-feedback={correct ? "correct" : "review"}>
        <p><strong>{correct ? "Correct." : "Review this answer."}</strong> {correct ? "You’ve identified the key principle." : `The correct answer is: ${correctAnswer}`}</p>
        {explanation && <p>{explanation}</p>}
      </div>}
    </div>
  </section>;
}

// Verbatim lesson excerpts, not generated answer rationales. Only return an
// excerpt while its source passage is still present in the loaded section.
const practiceLessonExcerpts: Record<string, string> = {
  "5db5a436-4260-4118-96e8-6400de127166": "But here's the problem: we don't know enough about either person's overall diet, training demands or recovery needs.",
  "b3e3bcf6-ed03-4382-bdb1-b49373e382bf": "If your next demanding session is four hours away, rapid glycogen replenishment may be important.",
  "9fe96c9e-d5b5-42dd-9e9e-c1e29dc9e008": "Practical starting range: 20–32 g.",
  "d885ef42-57f6-4fcb-b2ec-f92293ecaf4e": "If the first session meaningfully reduced muscle glycogen and the second session is also demanding, a structured rapid-replenishment strategy is appropriate.",
  "6e8ef9c6-162f-44df-bf58-a96dd8439499": "For rapid refuelling, a lower-fat meal can sometimes be a more practical option.",
};
export function approvedPracticeExplanation(questionId: string, lessonBodies: string[]) {
  const excerpt = practiceLessonExcerpts[questionId];
  return excerpt && lessonBodies.some((body) => body.includes(excerpt)) ? excerpt : "";
}

export function WebinarProgress({ completed, total, children }: { completed: number; total: number; children: ReactNode }) {
  const percent = total ? Math.round(completed / total * 100) : 0;
  return <div data-pwn-progress-shell>
    <div data-pwn-progress-heading><span>Your nutrition masterclass</span><span>{completed} of {total} sections completed <strong>{percent}%</strong></span></div>
    <progress max={total || 1} value={completed} aria-label="Completed webinar sections" />
    {children}
  </div>;
}

export function SectionTransition({ complete, nextTitle, nextDescription, nextId, children }: {
  complete: boolean; nextTitle?: string; nextDescription?: string; nextId?: string; children: ReactNode;
}) {
  return <footer data-pwn-transition>
    <div><p data-pwn-eyebrow>{complete ? "Section complete" : "Bring it together"}</p>
      {nextTitle ? <><p data-pwn-next-label>Your next learning objective</p><h3>{nextTitle}</h3>{nextDescription && <p>{nextDescription}</p>}</>
        : <p>{complete ? "Revisit your learning whenever you need a refresher." : "Review your learning and complete the masterclass."}</p>}
    </div>
    <div data-pwn-transition-actions>{children}{complete && nextId && <a href={`#lesson-${nextId}`}>Continue learning <span aria-hidden="true">→</span></a>}</div>
  </footer>;
}

// These four screenshots already appear on the website's approved landing page.
// Captions retain the corresponding Section 7 infographic descriptions.
export const postWorkoutProductScreens = [
  { title: "Home", src: "/hero/Home-PageV2.PNG", caption: "Your central starting point for accessing the system and navigating your training, nutrition and health information." },
  { title: "Workout", src: "/hero/workout-pageV2.png", caption: "Follow structured training sessions, record completed work and monitor progression." },
  { title: "Nutrition", src: "/hero/nutrition-main.png", caption: "Track food intake and use nutrition feedback to support your individual goals." },
  { title: "Health", src: "/hero/health-dashboardV2.png", caption: "Review available health and recovery information to better understand your training context." },
];

export function PostWorkoutProductGallery() {
  return <section data-pwn-product aria-label="Inside Elite Pocket PT">
    <header><p data-pwn-eyebrow>Inside Elite Pocket PT</p><h3>One app. One complete system.</h3>
      <p>The app brings training, nutrition, health information and progress tracking into one connected experience.</p></header>
    <div data-pwn-gallery>{postWorkoutProductScreens.map((screen) => <figure key={screen.title}>
      <h4>{screen.title}</h4>
      <a href={screen.src} target="_blank" rel="noopener noreferrer" aria-label={`Enlarge ${screen.title} app screenshot (opens in a new tab)`}>
        <PostWorkoutImage src={screen.src} alt={`Elite Pocket PT ${screen.title} app screen`} width={1320} height={2868}
          sizes="(min-width: 1200px) 250px, (min-width: 768px) 23vw, (min-width: 480px) 44vw, 80vw" />
      </a><figcaption>{screen.caption}</figcaption>
    </figure>)}</div>
    <p data-pwn-product-note>Features that depend on compatible devices, permissions or connected health data require the relevant setup.</p>
  </section>;
}

export function PostWorkoutDemoMedia({ title, description, src, poster, captions }: {
  title: string; description: string; src?: string; poster?: string; captions?: string;
}) {
  const [failed, setFailed] = useState(false);
  // Never attach unrelated footage or a decorative play button to a missing demo.
  return <figure data-pwn-demo><h4>{title}</h4>
    {src && !failed ? <video controls preload="none" playsInline src={src} poster={poster} aria-label={title} onError={() => setFailed(true)}>
      {captions && <track kind="captions" src={captions} srcLang="en" label="English" default />}
      Your browser does not support this video.
    </video> : <div data-pwn-demo-unavailable><span aria-hidden="true">—</span><p>{failed ? "Demonstration temporarily unavailable" : "Demonstration video coming soon"}</p>
      {failed && <button type="button" onClick={() => setFailed(false)}>Retry video</button>}</div>}
    <figcaption>{description}</figcaption>
  </figure>;
}

export function PostWorkoutProductDemos() {
  return <section data-pwn-product-demos aria-labelledby="pwn-demo-title">
    <p data-pwn-eyebrow>See the experience</p><h3 id="pwn-demo-title">Training and nutrition in practice</h3>
    <div><PostWorkoutDemoMedia title="Exercise demonstration" description="A demonstration from the Elite Pocket PT exercise library." />
      <PostWorkoutDemoMedia title="Food-logging demonstration" description="A walkthrough of logging food in Elite Pocket PT." /></div>
  </section>;
}

export function PostWorkoutProductLesson({ title, body, coach = false }: { title: string; body: string; coach?: boolean }) {
  // The complete approved text remains in the DOM, in its original sequence.
  const credentials = coach ? body.split("\n").map((line) => line.trim()).filter((line) => /^(?:M\.Sc|BA \(Hons\)|PGCE|SENr)\s*[—–]/.test(line)) : [];
  return <section data-pwn-product-lesson>
    {coach && <header data-pwn-coach-authority><p data-pwn-eyebrow>Built by Coach Mike</p><h3>{title}</h3>
      <ul>{credentials.map((credential) => <li key={credential}>{credential}</li>)}</ul></header>}
    <details><summary>{coach ? "Read Coach Mike’s background and coaching approach" : title}</summary>
      <PostWorkoutTextBody body={body} /></details>
  </section>;
}

export function PostWorkoutMembershipOffer({ children }: { children: ReactNode }) {
  return <div data-pwn-membership>
    <p data-pwn-eyebrow>Your next step</p><h3>Now put it to work.</h3>
    <p>Elite Pocket PT brings together programming, nutrition tools, recovery information and progress tracking in one app.</p>
    <p data-pwn-price><strong>$29</strong> <span>USD / month</span></p>
    <p>Standard monthly membership. Elite Pocket PT is an app-based coaching system, not an unlimited one-to-one personal coaching subscription.</p>
    {children}
    <p data-pwn-offer-note>Choose the monthly membership on the pricing page and follow the subscription instructions.</p>
  </div>;
}
