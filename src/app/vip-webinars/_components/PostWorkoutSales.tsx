"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import OfferComparison from "@/app/_components/OfferComparison";
import type { PostWorkoutSaveStatus } from "./PostWorkoutQuizResults";
import { PostWorkoutImage, PostWorkoutTextBody, learnerFacingMediaBody, postWorkoutProductScreens } from "./PostWorkoutWebinarContent";
import { ApprovedMemberTestimonials, ApprovedSalesVideo, CoachPhilosophySeries, FounderVideo, WorkWithUsVideo } from "./PostWorkoutSalesMedia";
import { POST_WORKOUT_APP_DOWNLOADS, isApprovedSalesPhoto, isApprovedSalesVideo, postWorkoutSalesMedia, type SalesMediaConfig } from "./postWorkoutSalesAssets";
import { CoachProfessionalProfile, KnowledgeIntoAction } from "./PostWorkoutSalesAccordions";
import styles from "./PostWorkoutSales.module.css";

export type SalesContentBlock = { id: string; title: string; body: string; type: string; mediaUrl: string };
export const salesSourceIds = {
  hero: "b08d7a77-2525-4484-9e42-a09cba20e137",
  coachVideo: "216803af-c70a-4457-984b-6dc6848502be",
  coach: "7d6c307a-225d-4fad-bdd5-5724e0cfaec7",
  transition: "2dde70e3-bdab-4b0c-95d3-0f6368b51674",
  product: "949b0f6a-de29-46f9-97a5-9f3ea9ff760c",
  benefits: "e8c44c52-dfdb-4659-9bcb-7e974138416d",
  closing: "b152cdeb-b1a2-4b2e-bf39-b540a70dbc76",
} as const;

const benefits = [
  { source: "STRUCTURED TRAINING", title: "Train with purpose", icon: "training" },
  { source: "NUTRITION SUPPORT", title: "Support your nutrition", icon: "nutrition" },
  { source: "HEALTH AND RECOVERY", title: "Understand your recovery", icon: "recovery" },
  { source: "PROGRESS TRACKING", title: "See your progress", icon: "progress" },
  { source: "FUNCTIONAL LONGEVITY", title: "Build lasting capability", icon: "longevity" },
  { source: "ONE CONNECTED EXPERIENCE", title: "Bring it all together", icon: "connected" },
];

// Split only the six explicitly authored headings. Unknown/updated content stays
// intact in a disclosure instead of being silently dropped by inferred parsing.
export function splitSalesBenefits(body: string) {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const starts = benefits.map(({ source }) => lines.findIndex((line) => line.trim() === source));
  if (starts.some((position, i) => position < 0 || (i > 0 && position <= starts[i - 1])) || lines.slice(0, starts[0]).some((line) => line.trim())) return null;
  return benefits.map((benefit, i) => ({ ...benefit, body: lines.slice(starts[i] + 1, starts[i + 1] ?? lines.length).join("\n").trim() }));
}

function SalesIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    training: <><path d="m6 6 12 12M4 8l4-4m8 16 4-4M2 6l4-4m12 20 4-4" /></>,
    nutrition: <><path d="M12 7c-5-4-10 0-8 6 2 7 5 8 8 6 3 2 6 1 8-6 2-6-3-10-8-6Zm0 0c0-3 2-5 5-5M12 7 9 3" /></>,
    recovery: <><path d="M20 8h-4l-3 8-3-12-3 8H2" /><path d="M4 4a10 10 0 1 1-1 13" /></>,
    progress: <><path d="M3 3v18h18M7 16l5-6 4 2 5-7M17 5h4v4" /></>,
    longevity: <><circle cx="12" cy="4" r="2" /><path d="m4 9 8-2 8 2m-8-2v7m0 0-5 7m5-7 5 7" /></>,
    connected: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /><path d="M14 6h4v4M6 14v4h4" /></>,
  };
  return <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.connected}</svg>;
}

function SalesDetails({ title, body, id }: { title: string; body: string; id?: string }) {
  if (!body.trim()) return null;
  return <details data-sales-detail data-sales-source={id}><summary>{title}</summary>
    <PostWorkoutTextBody body={body} headingLevel={4} /></details>;
}

export function AppDownloadLinks() {
  return <div data-sales-downloads>{POST_WORKOUT_APP_DOWNLOADS.map(store => <a key={store.store} data-sales-cta="membership" data-app-store={store.store}
    href={store.href} target="_blank" rel="noopener noreferrer" aria-label={`${store.label} — Download Elite Pocket PT (opens in a new tab)`}>
    <svg aria-hidden="true" width="28" height="32" viewBox="0 0 28 32" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="5" y="2" width="18" height="28" rx="4" /><path d="M14 8v13m-5-5 5 5 5-5M11 26h6" /></svg>
    <span><span data-download-label>Download Elite Pocket PT</span><strong>{store.label}</strong></span><span data-download-arrow aria-hidden="true">↗</span>
  </a>)}</div>;
}

// Only the legacy invitation has these authored promotional paragraphs.
// Retain the coach background, thanks and any other editorial text in order.
function invitationBody(body: string) {
  const retired = new Set([
    "ELITE POCKET PT",
    "One app. One complete system.",
    "START YOUR ELITE POCKET PT MEMBERSHIP",
    "Visit:",
    "https://www.elitepocketpt.com/#pricing",
    "Choose the monthly membership and follow the subscription instructions.",
  ]);
  return body.trim().split(/\n\s*\n/).filter(paragraph =>
    !retired.has(paragraph.trim()) &&
    !/^You do not need to spend .* a month on personal coaching to access a structured training and nutrition system\.$/.test(paragraph) &&
    !/^\$[\d.]+ USD PER MONTH$/.test(paragraph) &&
    !/^The \$[\d.]+\/month price is the standard monthly subscription, not a webinar-exclusive discount\.$/.test(paragraph)
  ).join("\n\n");
}

function CoachingOptions({ saveStatus }: { saveStatus?: PostWorkoutSaveStatus }) {
  const [choosingPlatform, setChoosingPlatform] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const pending = saveStatus === "failed" || saveStatus === "saving";

  useEffect(() => {
    if (choosingPlatform) panel.current?.focus();
  }, [choosingPlatform]);

  function showPlatforms() {
    if (panel.current) panel.current.focus();
    else setChoosingPlatform(true);
  }

  return <div className={styles.options} data-sales-block="9" id="pwn-options" data-pwn-options
    role="region" aria-label="Coaching options" tabIndex={-1}
    onClickCapture={event => {
      // Do not lose an in-flight or failed save to a same-tab offer link.
      if (!pending || event.metaKey || event.ctrlKey || event.shiftKey || !(event.target instanceof Element) || !event.target.closest('a:not([target="_blank"])')) return;
      event.preventDefault();
      const status = document.querySelector<HTMLElement>("[data-pwn-save-status]");
      status?.scrollIntoView({ block: "center" });
      status?.querySelector("button")?.focus({ preventScroll: true });
    }}>
    <OfferComparison placement="webinar" idPrefix="pwn-section-7" headingLevel={3} onMembership={showPlatforms} />
    {choosingPlatform && <section ref={panel}
      tabIndex={-1} className={styles.sales} data-platforms aria-labelledby="pwn-platform-title">
      <div>
        <h3 id="pwn-platform-title">Start your app membership</h3>
        <p>Choose where to subscribe. Review the price and billing period on your chosen platform before you confirm.</p>
        <AppDownloadLinks />
        <a href="/#get-started" target="_blank" rel="noopener noreferrer" data-web-membership>
          See membership options on the website <span className="sr-only">(opens in a new tab)</span> ↗
        </a>
      </div>
    </section>}
    {pending && <p role="status">Your progress {saveStatus === "saving" ? "is saving" : "could not be saved"}. Save it before leaving this lesson.</p>}
  </div>;
}

const challenges = [
  { id: "training", label: "My training lacks progression", heading: "Give your training a direction.", screen: 1, icon: "training", copy: "Follow structured training sessions, record completed work and monitor progression." },
  { id: "nutrition", label: "I’m unsure about my nutrition", heading: "Make nutrition more purposeful.", screen: 2, icon: "nutrition", copy: "Track food intake and use nutrition feedback to support your individual goals." },
  { id: "recovery", label: "I don’t understand my recovery", heading: "Put recovery in context.", screen: 3, icon: "recovery", copy: "Review available health and recovery information to better understand your training context." },
  { id: "connected", label: "My fitness information is scattered", heading: "Bring the pieces together.", screen: 0, icon: "connected", copy: "Training, nutrition, health information and progress tracking in one connected experience." },
  { id: "cost", label: "Private coaching is too expensive", heading: "Access a structured coaching system.", screen: 0, icon: "connected", copy: "App Membership is our most affordable way to get structured coaching. Follow a plan independently with weekly feedback in the app." },
] as const;

export function SalesProblemSelector({ media }: { media: SalesMediaConfig }) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const challenge = challenges[selected];
  const screen = postWorkoutProductScreens[challenge.screen];
  const photo = media.problemPhotos[challenge.id];
  return <section data-sales-block="4" data-sales-problem>
    <header><p data-sales-label>Find your solution</p><h3>What’s holding you back?</h3></header>
    <div data-sales-problem-layout>
      <fieldset><legend className="sr-only">Choose your biggest fitness challenge</legend>
        {challenges.map((item, index) => <label key={item.id} data-selected={selected === index}>
          <input type="radio" name={`${id}-challenge`} checked={selected === index} aria-controls={`${id}-solution`} onChange={() => setSelected(index)} />
          <SalesIcon name={item.icon} /><span>{item.label}</span><span aria-hidden="true">↗</span>
        </label>)}
      </fieldset>
      <div id={`${id}-solution`} data-sales-solution>
        <div aria-live="polite" aria-atomic="true"><p data-sales-label>How Elite Pocket PT can help</p><h4>{challenge.heading}</h4><p>{challenge.copy}</p></div>
        {challenge.id === "recovery" && <p data-sales-note>Requires relevant connected data, permissions and available functionality. No single metric is a complete readiness assessment.</p>}
        {isApprovedSalesPhoto(photo) && <PostWorkoutImage src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} sizes="(min-width: 768px) 300px, 80vw" />}
        <a data-sales-phone href={screen.src} target="_blank" rel="noopener noreferrer" aria-label={`Enlarge ${screen.title} screenshot (opens in a new tab)`}>
          <PostWorkoutImage key={screen.src} src={screen.src} alt={`Elite Pocket PT ${screen.title} app screen`} width={1320} height={2868} sizes="220px" />
        </a>
        <span data-sales-screen-label>{screen.title} · Actual app screen</span>
      </div>
    </div>
  </section>;
}

export function SalesProductExplorer({ body, sourceId }: { body: string; sourceId?: string }) {
  const id = useId();
  const [active, setActive] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);

  const stories = [
    {
      eyebrow: "YOUR COMPLETE FITNESS SYSTEM",
      headline: "Everything you need. Finally working together.",
      intro: "Stop jumping between workout plans, food trackers and disconnected health apps. Elite Pocket PT brings the important parts of your fitness journey into one organised system, built around your goals.",
      benefits: [
        ["One connected experience", "Access your training, nutrition, health information and progress from one place."],
        ["Know what comes next", "Your daily dashboard gives you a clear starting point instead of another collection of disconnected tools."],
        ["See the bigger picture", "Bring your activity, nutrition and available health information together to make more informed decisions."],
        ["Less confusion. More consistency.", "Spend less time figuring out what to do and more time putting your plan into action."],
      ],
      closing: "Your training has a direction. Your nutrition has a purpose. Your progress has a home.",
    },
    {
      eyebrow: "TRAINING WITH PURPOSE",
      headline: "Walk into the gym knowing exactly what you're doing.",
      intro: "No more searching for random workouts or wondering whether your programme is actually helping you progress. Follow structured training designed around your goals, experience and available equipment.",
      benefits: [
        ["A programme with a plan", "Follow purposeful sessions rather than disconnected exercises."],
        ["Progressive training", "Build on previous sessions with structured progression and measurable training records."],
        ["Confidence in every session", "Know which exercises you're performing and record the work you've completed."],
        ["Built for real goals", "Train towards strength, fitness, performance and long-term physical capability."],
      ],
      closing: "Don't just finish another workout. Know what you're working towards.",
    },
    {
      eyebrow: "NUTRITION MADE PRACTICAL",
      headline: "Stop guessing about your nutrition.",
      intro: "Nutrition shouldn't be a cycle of restrictive diets and conflicting advice. Understand your intake, track what you eat and use personalised nutrition tools to support your training, recovery and body composition goals.",
      benefits: [
        ["Personalised direction", "Approach nutrition according to your individual goals rather than generic diet rules."],
        ["Food tracking in one place", "Record your intake and understand how your food choices contribute to your overall nutrition."],
        ["Feedback you can use", "Review nutrition information and make informed adjustments over time."],
        ["Training and nutrition connected", "Support the work you do in the gym with a more purposeful approach to fuelling."],
      ],
      closing: "You don't need another diet. You need a system you understand and can sustain.",
    },
    {
      eyebrow: "UNDERSTAND YOUR HEALTH",
      headline: "Your progress is bigger than the number on the scales.",
      intro: "Training performance is only part of the picture. Bring available health, activity and recovery information into your fitness journey so you can better understand your body over time.",
      benefits: [
        ["More than body weight", "Explore available health and activity information alongside your training."],
        ["Recovery in context", "Review relevant recovery and readiness information where supported by connected data."],
        ["Understand trends", "Look beyond isolated readings and follow changes in recorded metrics over time."],
        ["Make informed decisions", "Use health information as additional context, not as a replacement for professional assessment."],
      ],
      closing: "Train for the results you want today and the physical capability you want for years to come.",
    },
  ];

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowRight" ? (index + 1) % 4
      : event.key === "ArrowLeft" ? (index + 3) % 4
      : event.key === "Home" ? 0
      : event.key === "End" ? 3 : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  return <section data-sales-block="5" data-sales-explorer>
    <header>
      <p data-sales-label>INSIDE ELITE POCKET PT</p>
      <h3>Fitness and nutrition<br />in one place.</h3>
      <p data-sales-explorer-intro>
        Discover what happens when your training, nutrition, health information
        and progress become one connected experience.
      </p>
    </header>

    <div role="tablist" aria-label="Explore Elite Pocket PT app areas" data-sales-tabs>
      {postWorkoutProductScreens.map((screen, index) =>
        <button key={screen.title} type="button" role="tab"
          id={`${id}-tab-${index}`}
          aria-selected={active === index}
          aria-controls={`${id}-panel-${index}`}
          tabIndex={active === index ? 0 : -1}
          ref={(element) => { tabs.current[index] = element; }}
          onClick={() => setActive(index)}
          onKeyDown={(event) => navigate(event, index)}>
          {screen.title}
        </button>
      )}
    </div>

    {postWorkoutProductScreens.map((screen, index) => {
      const story = stories[index];
      return <div key={screen.title} role="tabpanel"
        id={`${id}-panel-${index}`}
        aria-labelledby={`${id}-tab-${index}`}
        hidden={active !== index} tabIndex={0}>
        {active === index && <div data-sales-explorer-panel>
          <div data-sales-explorer-copy>
            <p data-sales-explorer-eyebrow>{story.eyebrow}</p>
            <h4>{story.headline}</h4>
            <p data-sales-explorer-lead>{story.intro}</p>
            <div data-sales-explorer-benefits>
              {story.benefits.map(([heading, description]) =>
                <div key={heading} data-sales-explorer-benefit>
                  <span aria-hidden="true">✓</span>
                  <div>
                    <strong>{heading}</strong>
                    <p>{description}</p>
                  </div>
                </div>
              )}
            </div>
            <p data-sales-explorer-closing>{story.closing}</p>
            {index === 3 && <p data-sales-note>
              Connected health features require compatible devices, permissions
              and relevant data. Readiness metrics are contextual indicators,
              not medical assessments.
            </p>}
          </div>
          <figure>
            <PostWorkoutImage src={screen.src}
              alt={`Actual Elite Pocket PT ${screen.title} app screen`}
              width={1320} height={2868}
              sizes="(min-width: 768px) 340px, 70vw" />
            <figcaption>Actual Elite Pocket PT app</figcaption>
            <a href={screen.src} target="_blank" rel="noopener noreferrer">
              View full-size {screen.title} screen
              <span className="sr-only"> (opens in a new tab)</span>
              <span aria-hidden="true"> ↗</span>
            </a>
          </figure>
        </div>}
      </div>;
    })}

    <div data-sales-explorer-value>
      <div>
        <strong>One complete system. Built around your goals.</strong>
        <p>Structured training. Personalised nutrition. Health insights. Progress tracking.</p>
      </div>
    </div>

    <SalesDetails title="Explore the complete product description" body={body} id={sourceId} />
  </section>;
}

export default function PostWorkoutSales({ blocks, media = postWorkoutSalesMedia, saveStatus }: {
  blocks: SalesContentBlock[];
  media?: SalesMediaConfig;
  saveStatus?: PostWorkoutSaveStatus;
}) {
  const source = (key: keyof typeof salesSourceIds) => blocks.find((block) => block.id === salesSourceIds[key]);
  const coach = source("coach"), transition = source("transition"), product = source("product"), closing = source("closing"), membership = source("benefits"), hero = source("hero");
  const membershipParts = membership && splitSalesBenefits(membership.body);
  const demos = Object.values(media.demos).filter(isApprovedSalesVideo);
  const known = new Set<string>(Object.values(salesSourceIds));
  return <div className={styles.journey} data-pwn-sales>
    <div className={styles.sales}>
      <section data-sales-block="1" data-sales-opening>
        {hero?.mediaUrl && <figure data-sales-source={hero.id}><PostWorkoutImage src={hero.mediaUrl} alt={hero.title} width={1672} height={941} /></figure>}
        <FounderVideo media={media} block={source("coachVideo")} />
        <header><p data-sales-label>From knowledge to consistent action</p><h3>You’ve learned the science.<br /><span>Now put it to work.</span></h3>
          <p>Coach Mike brings expert fitness and nutrition coaching to adults over 30. Our flagship approach, Functional Longevity, builds the strength and mobility to keep doing what you love.</p>
        </header>
      </section>

      {coach && <section data-sales-block="3" data-sales-authority>
        <header><p data-sales-label>Built by Coach Mike</p><h3>Meet the coach behind the system.</h3></header>
        <CoachProfessionalProfile body={coach.body} sourceId={coach.id} media={media} />
      </section>}

      {transition && <KnowledgeIntoAction body={transition.body} sourceId={transition.id} />}

      <SalesProblemSelector media={media} />
      <CoachPhilosophySeries />
      <SalesProductExplorer body={product ? learnerFacingMediaBody(product.body, product.title) : ""} sourceId={product?.id} />

      {demos.length > 0 && <section data-sales-block="6"><header><p data-sales-label>See the system in action</p><h3>Real training. Real app demonstrations.</h3></header>
        <div data-sales-video-grid>{demos.map((video) => <ApprovedSalesVideo key={video.id} video={video} />)}</div></section>}

      {membership && <section data-sales-block="8" data-sales-benefits>
        <header><p data-sales-label>Inside App Membership</p><h3>Everything working towards your goals.</h3></header>
        {membershipParts ? <div data-sales-benefit-grid data-sales-source={membership.id}>{membershipParts.map((part) => <details key={part.source}>
          <summary><SalesIcon name={part.icon} /><h4>{part.title}</h4><span aria-hidden="true">+</span></summary>
          <div><h5>{part.source}</h5><PostWorkoutTextBody body={part.body.replace("Elite Pocket PT is an app-based coaching system", "App Membership is an app-based coaching system")} headingLevel={5} /></div>
        </details>)}</div> : <SalesDetails title={membership.title} body={membership.body} id={membership.id} />}
        <p data-sales-note>Health and readiness features depend on connected data and available functionality. One metric cannot assess complete readiness.</p>
      </section>}

        {product?.mediaUrl && <figure data-sales-product-art><PostWorkoutImage src={product.mediaUrl} alt={product.title} width={1672} height={941} />
          <a href={product.mediaUrl} target="_blank" rel="noopener noreferrer">Open full-size product infographic <span className="sr-only">(opens in a new tab)</span><span aria-hidden="true"> ↗</span></a></figure>}
      <section data-sales-block="7"><header><p data-sales-label>The Elite Pocket PT community</p><h3>Real people. Real experiences.</h3></header>
        <ApprovedMemberTestimonials members={media.testimonials} /></section>

      {/* Preserve unfamiliar future content without enabling unapproved videos. */}
      {blocks.filter((block) => !known.has(block.id)).map((block) => <section key={block.id} data-sales-extra>
        {block.mediaUrl && ["image", "infographic"].includes(block.type) && <PostWorkoutImage src={block.mediaUrl} alt={block.title} />}
        {block.type !== "video" && <SalesDetails title={block.title || "Further information"} body={learnerFacingMediaBody(block.body, block.title)} id={block.id} />}
      </section>)}

      <WorkWithUsVideo video={media.workWithUs} />
    </div>

    <CoachingOptions saveStatus={saveStatus} />

    <div className={styles.sales}>
      <section data-sales-block="10" data-sales-faq>
        <header><p data-sales-label>Before you begin</p><h3>Your questions, answered.</h3></header>
        {[
          ["Do I need to be an experienced athlete?", "No. You can build strength, improve your nutrition or train for long-term mobility at your own level."],
          ["What training and nutrition support is included?", "Every option includes the app. Choose weekly feedback for independent training, a focused six-week programme or a personal plan written by Mike."],
          ["Can it help me understand my recovery?", "Health and readiness information can inform training decisions alongside training history and individual context. Connected features require compatible devices, permissions and relevant data. No single metric is a complete readiness assessment."],
          ["Can I work directly with Mike?", "Yes. VIP Coaching includes individual programming, nutrition planning and two private calls each month. App Membership supports independent training."],
          ["How much does membership cost?", "See the monthly and annual options in the comparison above. The standard membership price is not a webinar-exclusive discount."],
          ["How do I get started?", "Choose a service above. For App Membership, choose your platform next. Purchasing is optional and is not required to complete this webinar."],
        ].map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      </section>
      <details data-sales-context>
          <summary>What might a traditional private coach charge?</summary>
          <p>A private coach might charge $1,000 a month. This illustrative example is for an outside provider. Services vary. For our VIP Coaching price and support, see the comparison above.</p>
      </details>

      <section data-sales-block="11" data-sales-final>
        <header>
          <div data-sales-brand><PostWorkoutImage src="/icon.png" alt="Elite Pocket PT official logo" width={64} height={64} sizes="48px" /><span>Elite Pocket PT</span></div>
          <h3>Put your plan into practice.</h3>
        </header>
        <p>Take the final quiz to complete your free masterclass. You can return to the coaching options whenever you’re ready.</p>
        <a href="#pwn-options">Compare coaching options ↑</a>
        {closing && <SalesDetails title="A final note from Coach Mike" body={invitationBody(closing.body)} id={closing.id} />}
      </section>
    </div>
  </div>;
}
