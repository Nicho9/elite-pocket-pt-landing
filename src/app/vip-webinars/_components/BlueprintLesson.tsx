"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { billingOptions, offers, usd } from "@/lib/commercialOffers";
import { routes, validSnapshot } from "@/lib/vipCoaching/intake";
import { useVipAvailability } from "@/app/_components/VipCapacity";
import { useChallengeWindow } from "@/app/6-week-transformation/useChallengeWindow";
import { PostWorkoutImage, PostWorkoutTextBody, PostWorkoutDropdown, PostWorkoutInfographicExplanation } from "./PostWorkoutWebinarContent";
import ProteinRequirements, { isProteinRequirementsBlock, TeachingIcon } from "./PostWorkoutProteinRequirements";
import { lessons, resumeLesson } from "./blueprintCourse";
import { ApprovedMemberTestimonials, CoachPhilosophySeries, type ClipProps } from "./PostWorkoutSalesMedia";
import { postWorkoutSalesMedia } from "./postWorkoutSalesAssets";
import styles from "./BlueprintLesson.module.css";

type Block = { id: string; title: string; body: string; type: string; url: string; poster?: string };

function LessonVideo({ video, fallback }: { video?: Block; fallback?: string }) {
  const [failed, setFailed] = useState(false);
  if (!video?.url) return <p role="status">Video unavailable. You can still use the lesson notes below.</p>;
  return <>
    <video controls playsInline preload="none" aria-label={video.title} src={video.url}
      className={styles.video} poster={video.poster || fallback} onError={() => setFailed(true)} />
    {failed && <p role="status">Playback interrupted. <a className="underline" href={video.url} target="_blank" rel="noopener noreferrer">Open the video in a new tab</a></p>}
  </>;
}

// Navigation aids drawn from the lesson summaries, with the complete
// explanations and their qualifiers retained directly below.
const topics = [
  [["dumbbell", "Repair", "Building blocks for repair."], ["energy", "Refuel", "Restore energy and performance."], ["cycle", "Recover", "Get ready for your next session."]],
  [["nutrition", "Your last meal", "Protein before training"], ["clock", "Timing", "Fasted sessions"], ["cycle", "Recovery", "Fluid and sodium losses"]],
  [["scale", "Body weight", "Grams per kilogram"], ["nutrition", "Protein", "A starting range per meal"], ["calendar", "Daily intake", "Your full day"]],
  [["battery", "Training", "Glycogen demands"], ["clock", "Recovery time", "Your next hard session"], ["nutrition", "Carbohydrate", "Rapid or regular refuelling"]],
  [["nutrition", "Meal balance", "The role of fat"], ["clock", "Digestion", "Stomach emptying"], ["calendar", "Your schedule", "Training or rest day"]],
  [["dumbbell", "Protein", "Per feeding"], ["energy", "Carbohydrate", "Your recovery window"], ["cycle", "Hydration", "Your session needs"]],
] as const;

function LearningTopics({ index }: { index: number }) {
  return <ul className={styles.topics} aria-label="Learning outcomes">
    {topics[index].map(([icon, label, detail]) => <li key={label}>
      {icon === "energy" || icon === "cycle" || icon === "clock"
        ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
          {icon === "energy" ? <path d="M14 1 4 14h7l-1 9L20 9h-7z" />
            : icon === "clock" ? <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>
            : <path d="M3 11a9 9 0 0 1 15-7l3 3M21 3v4h-4M21 13A9 9 0 0 1 6 20l-3-3M3 21v-4h4"/>}
        </svg>
        : <TeachingIcon kind={icon} />}
      <div><strong>{label}</strong><span>{detail}</span></div>
    </li>)}
  </ul>;
}

function NoteIcon({ kind }: { kind: "science" | "guide" | "application" | "references" }) {
  const paths = {
    science: "M9 3h6M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 14h8M11 17h1",
    guide: "M3 13h4v8H3zM10 8h4v13h-4zM17 3h4v18h-4z",
    application: "m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
    references: "M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6",
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind]} /></svg>;
}

function LessonNotes({ blocks, section }: { blocks: Block[]; section: string }) {
  const references = blocks.flatMap(block => block.body.split(/^(?:KEY )?SCIENTIFIC REFERENCES\s*$/m).slice(1));
  const notes = blocks.filter(block => block.type === "text" && !/^Section \d+ [–—]/.test(block.title));
  const figures = blocks.filter(block => block.type === "infographic");
  return <div className={styles.notes}>
    <details>
      <summary><NoteIcon kind="science" />Explore the science</summary>
      {notes.map(block => isProteinRequirementsBlock("post-workout-nutrition", section, block.id)
        ? <ProteinRequirements key={block.id} title={block.title} body={block.body}
            researchReference={references.join("\n").split("\n").find(line => line.startsWith("Trommelen J et al."))} />
        : <section key={block.id}><h3>{block.title}</h3><PostWorkoutTextBody body={block.body} /></section>)}
    </details>
    {figures.length > 0 && <details>
      <summary><NoteIcon kind="guide" />Visual guide</summary>
      {figures.map(block => <figure key={block.id}>
        {block.url && <a href={block.url} target="_blank" rel="noopener noreferrer" aria-label={"Enlarge " + block.title + " (new tab)"}>
          <PostWorkoutImage alt={block.title} src={block.url} sizes="(min-width: 900px) 740px, 95vw" />
        </a>}
        <PostWorkoutInfographicExplanation title={block.title} body={block.body} />
      </figure>)}
    </details>}
    {blocks.filter(block => block.type === "dropdown").map(block =>
      <details key={block.id}><summary><NoteIcon kind="application" />{block.title}</summary><PostWorkoutDropdown title="" body={block.body} /></details>)}
    {references.length > 0 && <details><summary><NoteIcon kind="references" />Research references</summary>
      <PostWorkoutTextBody body={references.join("\n\n")} /></details>}
  </div>;
}

// Keep the actual player in the dialog so play() runs in the user's click
// (including mobile Safari), without starting a second stream for the preview.
function VideoCard({ title, poster, duration, children, founder = false }: ClipProps & { founder?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const scroll = useRef(0);
  const [failed, setFailed] = useState(false);

  function open() {
    const panel = dialog.current;
    const video = panel?.querySelector("video");
    if (!panel || !video || panel.open) return;
    scroll.current = window.scrollY;
    panel.showModal();
    panel.querySelector("button")?.focus({ preventScroll: true });
    // The controls stay available when a browser requires a second gesture.
    void video.play().catch(() => { if (video.error) setFailed(true); });
  }
  function restore() {
    dialog.current?.querySelector("video")?.pause();
    if (!trigger.current?.isConnected) return;
    trigger.current.focus({ preventScroll: true });
    window.scrollTo({ top: scroll.current, behavior: "instant" });
  }
  return <>
    <button type="button" className={styles.clip} ref={trigger} onClick={open}
      aria-label={`Play ${title}${duration ? ", " + duration : ""}`} aria-haspopup="dialog">
      <span className={styles.cover} style={poster ? { backgroundImage: `url(${JSON.stringify(poster)})` } : undefined} />
      {!founder && <span className={styles.clipTitle}>{title}</span>}
      <span className={styles.play} aria-hidden="true" />
      {duration && <span className={styles.time}>{duration}</span>}
      {founder && <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5" />
      </svg>}
    </button>
    <dialog className={styles.viewer} data-wide={founder} ref={dialog} aria-label={title}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
      onClose={restore} onErrorCapture={event => { if (event.target instanceof HTMLVideoElement) setFailed(true); }}>
      <div>
        <header><strong>{title}</strong>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close video">Close <span aria-hidden="true">×</span></button>
        </header>
        <figure>{children}</figure>
        {failed && !founder && <p role="status">Playback interrupted. <button type="button" onClick={() => {
          const video = dialog.current?.querySelector("video");
          setFailed(false);
          video?.load();
          void video?.play().catch(() => setFailed(true));
        }}>Retry video</button></p>}
      </div>
    </dialog>
  </>;
}

function OfferIcon({ kind }: { kind: "app" | "vip" | "challenge" }) {
  return <svg aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    {kind === "app" ? <><rect x="10" y="3" width="20" height="34" rx="3"/><path d="M11 8h18M11 31h18M19 34h2"/></>
      : kind === "vip" ? <><circle cx="20" cy="10" r="6"/><path d="M10 35v-7a10 10 0 0 1 20 0v7zM15 28v7m10-7v7M9 22a7 7 0 0 0-7 7v3h4m25-10a7 7 0 0 1 7 7v3h-4"/><circle cx="6" cy="15" r="4"/><circle cx="34" cy="15" r="4"/></>
      : <><path d="M34 17a16 16 0 1 1-11-11M28 21a10 10 0 1 1-10-10M22 21a4 4 0 1 1-4-4m0 4L35 4m-8 8 1-6 4-4v5h6l-5 5z"/></>}
  </svg>;
}

function CoachingOptions() {
  const live = useVipAvailability();
  const { challenge } = useChallengeWindow();
  const { promotionCents, standardCents, code, detailsPath } = offers.challenge;
  const full = live?.state === "full";
  const promo = challenge?.amountCents === promotionCents;
  return <section id="pwn-options" tabIndex={-1} data-pwn-options className={styles.options} aria-label="Coaching options">
    <header>
      <p className={styles.nextStep}>Your next step</p>
      <h2>Put your knowledge into practice.</h2>
      <p>Three ways to work with Elite Pocket PT.</p>
      <span className="sr-only">Prices in USD</span>
    </header>
    <div className={styles.offers}>
      <article data-offer="membership">
        <header><OfferIcon kind="app" /><span>Train independently</span><h3>Elite Pocket PT App</h3></header>
        <p><strong>{billingOptions.monthly.price}</strong> / month</p>
        <ul><li>Complete training, nutrition and health coaching</li><li>Track your progress</li><li>Build long-term habits</li><li>All in one place</li></ul>
        <Link href="/#get-started" prefetch={false}>Explore the App</Link>
      </article>
      <article data-offer="vip">
        <header><OfferIcon kind="vip" /><span>Personal coaching</span><h3>VIP Coaching</h3></header>
        <p><strong>{usd(offers.vip.monthlyCents)}</strong> / month</p>
        <ul><li>Individualised training programme</li><li>Personalised nutrition plan</li><li>Two monthly coaching calls</li><li>Direct coaching with Coach Mike</li></ul>
        <a href={full ? routes.wait : routes.apply} onClick={event => {
          if (full && !validSnapshot(live)) event.currentTarget.href = routes.apply;
        }}>{full ? offers.vip.waitingAction : live?.state === "open" ? "Apply for VIP Coaching" : "Check VIP availability"}</a>
      </article>
      <article data-offer="challenge">
        {promo && <span className={styles.discount}>{Math.round(100 * (1 - promotionCents / standardCents))}% off</span>}
        <header><OfferIcon kind="challenge" /><span>Structured transformation</span><h3>Six-Week Transformation</h3></header>
        <p><strong>{usd(promo ? promotionCents : standardCents)}</strong> once {promo && <s>{usd(standardCents)}</s>}</p>
        <ul><li>Six weeks of structured training</li><li>Full Elite Pocket PT app access</li><li>Sign in within 7 days of payment to begin 42 days of access</li><li>One payment, no automatic renewal.</li></ul>
        {promo && <small>First transformation only · Code <b>{code}</b></small>}
        <a href={detailsPath + (promo ? "#registration" : "")} onClick={event => {
          if (challenge && Date.now() >= challenge.expiresAt) event.currentTarget.href = detailsPath;
        }}>{promo ? "Start Your Transformation" : "View Transformation details"}</a>
      </article>
    </div>
    <p>Look better now. Feel better now. <span>Be independent for longer.</span></p>
  </section>;
}

type Props = {
  title: string; index: number; blocks: Block[]; completed: string[]; questions: number;
  onSelect: (index: number) => void; onCheck: () => void; calculator: ReactNode;
  saving: boolean; failed: boolean; resumeUnavailable: boolean;
};

export default function BlueprintLesson({ title, index, blocks, completed, questions, onSelect, onCheck, calculator, saving, failed, resumeUnavailable }: Props) {
  const article = useRef<HTMLElement>(null);
  const lesson = lessons[index];
  const video = blocks.find(block => block.type === "video");
  const last = resumeLesson(completed, "");
  const isDone = completed.includes(lesson.id);
  const final = index === lessons.length - 1;
  const [openLesson, setOpenLesson] = useState<number | null>(null);
  const expanded = index === openLesson;
  function select(next: number) {
    setOpenLesson(null);
    if (next === index) {
      article.current?.querySelector("h2")?.focus();
      return;
    }
    onSelect(next);
  }
  const action = isDone ? "Review answers" : questions === 1 ? "Check your understanding" : "Take the " + questions + "-question quiz";
  const previous = index > 0 && <button type="button" onClick={() => select(index - 1)}>← Previous</button>;
  const player = <LessonVideo video={video} fallback={blocks.find(block => block.type === "image")?.url} />;
  return <div className={`${styles.course} ${final ? styles.finale : styles.education}`}>
    <header className={styles.head}>
      <Link prefetch={false} href="/vip-webinars" aria-label="Back to webinars" className={styles.brand}>Elite Pocket <span>PT</span></Link>
      <div>
        <h1>{title}</h1>
        {!final && <p className={styles.label}>Nutrition Masterclass</p>}
      </div>
      <div className={final ? "sr-only" : styles.progress}>
        <span aria-live="polite">{completed.length} of {lessons.length} complete</span>
        <progress value={completed.length} max={lessons.length} aria-label="Lessons completed" />
      </div>
    </header>
    {resumeUnavailable && <p role="status">Progress unavailable. Refresh to resume or start the first lesson.</p>}
    <div className={styles.layout}>
      <nav className={styles.rail} aria-label="Your lessons" onKeyDown={event => {
        if (expanded && event.key === "Escape") {
          setOpenLesson(null);
          event.currentTarget.querySelector("button")?.focus();
        }
      }} onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpenLesson(null);
      }}>
        <h2>Your lessons</h2>
        <button type="button" className={styles.toggle} aria-expanded={expanded} aria-controls="blueprint-menu"
          onClick={event => {
            event.currentTarget.focus({ preventScroll: true });
            setOpenLesson(expanded ? null : index);
          }}>
          {final ? <>{isDone ? "Masterclass Complete" : `Lesson ${index + 1} of ${lessons.length}`} <span aria-hidden="true">{expanded ? "−" : isDone ? "✓" : "⌄"}</span><span className="sr-only"> Your lessons</span></>
            : <>Lesson {index + 1} of {lessons.length}<span>{expanded ? "Close lessons −" : "All lessons +"}</span></>}
        </button>
        <ol id="blueprint-menu" data-open={expanded}>
          {lessons.map((item, i) => {
            const done = completed.includes(item.id);
            return <li key={item.id}>
              <button type="button" disabled={i > last} aria-current={index === i ? "step" : undefined}
                onClick={() => select(i)}>
                <span aria-hidden="true">{i + 1}{done && <b>✓</b>}</span>
                <span><span className="sr-only">Lesson {i + 1}{done ? ", complete" : i > last ? ", locked" : ""}. </span>{item.label}</span>
                <small>{item.duration}</small>
              </button>
            </li>;
          })}
        </ol>
        {final && isDone && expanded && previous}
      </nav>
      <article ref={article} id={"lesson-" + lesson.id} data-pwn-section={lesson.id} data-pwn-chapter={index + 1}
        className={styles.lesson} aria-labelledby="lesson-title"
        onPlayCapture={final ? event => {
          const active = event.target;
          event.currentTarget.querySelectorAll("video").forEach(item => {
            if (item !== active || !item.closest("dialog[open]")) item.pause();
          });
        } : undefined}>
        <div key={lesson.id}>
          <div className={styles.titleRow}>
            <p className={styles.label}>Lesson {String(index + 1).padStart(2, "0")}{!final && <span>{lesson.duration}</span>}</p>
            <h2 id="lesson-title" tabIndex={-1}>{lesson.title}</h2>
          </div>
          {final ? <p className={styles.intro}>Explore the different ways to train, get support and continue your progress with Elite Pocket PT.</p> : player}
          {!final && <LearningTopics index={index} />}
          {"summary" in lesson && <div className={styles.summary}>
            <p>{lesson.summary}</p>
            <p>{lesson.action}</p>
          </div>}
        </div>
        {/* Keep private calculator inputs in memory while revisiting an earlier lesson. */}
        <div hidden={index !== 5}>{calculator}</div>
        {index < 5 && <LessonNotes key={"notes-" + lesson.id} blocks={blocks} section={lesson.id} />}
        {final && <div>
          <div className={styles.coaches}>
            {video?.url ? <VideoCard founder title="Why I Created Elite Pocket PT" duration={lesson.duration}
              poster={video.poster || blocks.find(block => block.type === "image")?.url}>{player}</VideoCard> : player}
            <CoachPhilosophySeries Card={VideoCard} />
          </div>
          <section className={styles.community} data-sales-block="7">
            <header><p data-sales-label>The Elite Pocket PT community</p><h3>Real people. Real experiences.</h3></header>
            <ApprovedMemberTestimonials Card={VideoCard} members={postWorkoutSalesMedia.testimonials} />
          </section>
        </div>}
        {(!final || !isDone || questions > 0) && <div className={styles.actions}>
          {previous}
          {(!isDone || questions > 0) && <button type="button" data-pwn-completion disabled={saving} onClick={() => {
            article.current?.querySelectorAll("video").forEach(player => player.pause());
            onCheck();
          }}>
            {questions ? action : final ? "Finish masterclass" : "Complete lesson"}
          </button>}
          {isDone && !final && <button type="button" onClick={() => select(index + 1)}>Next lesson</button>}
        </div>}
      </article>
    </div>
    {final && isDone && !saving && !failed && <CoachingOptions />}
  </div>;
}
