import { controls, lessonKinds, lessonSection, pageJourney, sectionNames, webinar,
  type Batch, type Control, type Page, type Section, type Signal } from "./behaviour";
import { dailyTags, pageCounters, type Region } from "./dailyCounts";
import { pricingEntry } from "./landing";

const selector = "[data-area],#pricing,#registration,section[id],header,footer,[data-pwn-chapter],[data-placement],[data-pwn-quiz],nav[aria-label='Your lessons']";
const actions = "a[href],button,summary,[role=button]";
const links: Record<string, Control> = {
  "/": "home", "/login": "login", "/vip-coaching/apply": "vip", "/6-week-transformation": "challenge",
  "/48-hour-analysis": "analysis", "/vip-webinars": "webinar", [webinar]: "webinar",
  [webinar + "/register"]: "webinar", "/newsletter": "newsletter", "/how-to": "tutorials",
  "/support": "support", "/terms": "terms", "/privacy": "privacy", "/consultations": "consultations",
  "/elite-band": "elite-band",
};

function area(el: Element | null): [Section, Element] {
  const quiz = el?.closest("[data-pwn-quiz]");
  if (quiz) return ["quiz", quiz];
  const lesson = el?.closest<HTMLElement>("[data-pwn-chapter]");
  if (lesson) return [lessonSection(Number(lesson.dataset.pwnChapter)), lesson];
  const pricing = el?.closest("#pricing");
  if (pricing) return ["pricing", pricing];
  const root = el?.closest<HTMLElement>(selector);
  if (root) {
    const name = root.dataset.area || (root.dataset.placement ? "offers" : root.id)
      || (root.tagName === "NAV" ? "lessons" : root.tagName.toLowerCase());
    if (sectionNames.includes(name as Section)) return [name as Section, root];
    return area(root.parentElement);
  }
  return [location.pathname === "/48-hour-analysis/diary" ? "diary" : "page", document.body];
}

function control(el: HTMLElement, section: Section): Control {
  const explicit = el.dataset.control || el.dataset.appStore;
  if (controls.includes(explicit as Control)) return explicit as Control;
  if (el instanceof HTMLAnchorElement) {
    if (el.hostname === "apps.apple.com") return "apple";
    if (el.hostname === "play.google.com") return "google";
    if (el.hostname === "checkout.stripe.com" || el.hostname === "buy.stripe.com") return "stripe";
    if (el.protocol === "mailto:") return "contact";
    if (el.origin !== location.origin) return "link";
    if (el.hash === "#pricing") return "pricing";
    if (el.hash === "#get-started") return "membership";
    if (el.hash === "#integrated-system") return "integrated-system";
    return Object.hasOwn(links, el.pathname) ? links[el.pathname] : "link";
  }
  if (el.hasAttribute("aria-expanded") && section === "header") return "menu";
  if (el.tagName === "SUMMARY") return "summary";
  if (el.hasAttribute("data-pwn-completion")) return "lesson-quiz";
  if (el.closest("[data-coaching-video]")) return "play";
  if (el.closest('[data-offer="membership"]')) return "membership";
  if (section === "quiz") {
    if (el.closest("[data-pwn-results]")) return el.hasAttribute("data-pwn-primary") ? "quiz-review" : "close";
    return el.hasAttribute("data-quiz-submit") ? "quiz-submit" : "close";
  }
  if (el instanceof HTMLButtonElement && el.type === "submit" && el.form) {
    if (section === "application") return "apply";
    return "register";
  }
  return "button";
}

// Only the union of actual media playback ranges counts. A seek and an
// 'ended' event provide no evidence that the intervening media played.
export function playedSeconds(ranges: TimeRanges, duration: number) {
  let end = 0, seconds = 0;
  for (let i = 0; i < ranges.length; i++) {
    const start = Math.max(end, ranges.start(i));
    end = Math.min(duration, Math.max(end, ranges.end(i)));
    seconds += Math.max(0, end - start);
  }
  return seconds;
}

export function observeWebsite(page: Page, touch: string | null, alreadyConsented: boolean, region?: Region) {
  const visit = region ? "" : crypto.randomUUID();
  const device = matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop";
  const diary = page === "/48-hour-analysis/diary";
  const entry = new URL(location.href);
  const test = entry.searchParams.has("eppt_test") || entry.searchParams.has("preview")
    || /^(owner_qa|test|synthetic)(_|$)/i.test(entry.searchParams.get("utm_source") || "");
  const daily = region && pageCounters();
  const tags = region && dailyTags(entry, region);
  function signedBrowser() {
    const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
    try { return Object.hasOwn(localStorage, "sb-" + project + "-auth-token"); }
    catch { return true; }
  }
  if (daily) {
    const fragments = new URLSearchParams(pricingEntry(entry) ? entry.hash.slice(9) : "");
    const labels = ["utm_source","utm_campaign","campaign_id","ad_id"]
      .flatMap(k => [...entry.searchParams.getAll(k), ...fragments.getAll(k)]);
    if (test || signedBrowser() || fragments.has("eppt_test") || fragments.has("preview") ||
        labels.some(value => /(^|_)(owner_qa|qa|test|synthetic)(_|-|$)/i.test(value))) return;
  }
  const cancel = new AbortController();
  const delivery = new AbortController();
  const opts = { capture: true, signal: cancel.signal };
  let seq = 0, timer = 0, maxDepth = -1, lastLesson = 0;
  let lastSection: Section = diary ? "diary" : "page";
  let pending: Signal[] = [];
  const seen = new Set<Section>();
  const started = new Set<string>();
  const queued = new Map<number, Batch>();
  let signedIn = false, ready = false, bearer = "";

  function send(batch: Batch, retry = true) {
    // No referrer, arbitrary attributes, control text, URL or field values.
    void fetch("/api/marketing/behaviour", {
      method: "POST", credentials: "same-origin", keepalive: true, cache: "no-store",
      referrerPolicy: "no-referrer", signal: delivery.signal,
      headers: { "Content-Type": "application/json", ...(signedIn ? { Authorization: "Bearer " + bearer } : {}) },
      body: JSON.stringify(batch),
    }).then(response => {
      if (response.status >= 500) throw Error("Measurement unavailable");
    }).catch(() => {
      // Replay the same visit and sequence only. Revocation aborts pending retries.
      if (retry && page === webinar && !delivery.signal.aborted && !cancel.signal.aborted) {
        window.setTimeout(() => {
          if (!delivery.signal.aborted && !cancel.signal.aborted) send(batch, false);
        }, 750);
      }
    });
  }
  function flush() {
    clearTimeout(timer);
    timer = 0;
    if (daily && pending.length) {
      seq += pending.length;
      const {counts, prices} = daily(pending);
      pending = [];
      if (delivery.signal.aborted || signedBrowser() || !Object.keys(counts).length) return;
      // Deltas have no replay key. A failed delivery is never retried.
      void fetch("/api/marketing/behaviour", {
        method: "POST", credentials: "same-origin", keepalive: true, cache: "no-store",
        referrerPolicy: "no-referrer", signal: delivery.signal,
        headers: { "Content-Type": "application/json", "X-EPPT-Counts": "1" },
        body: JSON.stringify({ page, device, ...tags, counts, prices }),
      }).catch(() => {});
      return;
    }
    if (pending.length) {
      for (const event of pending) event.ago = Math.min(60000, Math.max(0, Date.now() - event.ago!));
      queued.set(seq, { page, device, visit, touch, seq, events: pending, test });
      seq += pending.length;
      pending = [];
    }
    if (ready && !delivery.signal.aborted) {
      queued.forEach(batch => send(batch));
      queued.clear();
    }
  }
  function record(signal: Signal) {
    if (cancel.signal.aborted || seq + pending.length >= 1200) return;
    pending.push(daily ? signal : { ...signal, ago: Date.now() });
    if (pending.length >= 32) flush();
    else if (!timer) timer = window.setTimeout(flush, 2200);
  }

  // Reuse the established website session. Never copy a user identifier into events.
  if (!daily) void import("../supabaseClient").then(async ({ createBrowserSupabaseClient }) => {
    // Do not initialise authentication on a guest landing, particularly on token links.
    const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
    if (!Object.hasOwn(localStorage, "sb-" + project + "-auth-token")) {
      ready = true;
      flush();
      return;
    }
    const { data, error } = await createBrowserSupabaseClient().auth.getSession();
    if (error) return;
    bearer = data.session?.access_token || "";
    signedIn = !!bearer;
    ready = true;
    flush();
  }).catch(() => {});

  record({ kind: "view", section: lastSection });
  if (pricingEntry(entry)) record({ kind: "pricingEntry", section: "pricing" });
  function visible(section: Section) {
    if (seen.has(section)) return;
    seen.add(section);
    record({ kind: "section", section });
  }
  const watched = new WeakSet<Element>();
  const sections = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting || e.intersectionRect.height < 1 || !e.target.isConnected) continue;
      visible(area(e.target)[0]);
    }
  }, { rootMargin: "0px 0px -10% 0px" });
  const players = new WeakMap<HTMLVideoElement, {
    section: Section; slot: number; control: Control; marks: number; auto: boolean;
    baseline: number; playing: boolean; error: boolean;
  }>();
  function player(v: HTMLVideoElement) {
    let info = players.get(v);
    if (info) return info;
    const [section, root] = area(v);
    const slot = Array.from(root.querySelectorAll("video")).indexOf(v) + 1;
    const coaching = v.closest<HTMLElement>("[data-coaching-video]")?.dataset.coachingVideo;
    const id: Control = controls.includes(coaching as Control) ? coaching as Control
      : v.closest("[data-sales-media-slot^=testimonial]") ? "testimonial"
      : section.startsWith("lesson-") && slot === 1 ? "lesson-video" : "video";
    info = { section, slot, control: id, marks: 0, auto: v.autoplay || v.hasAttribute("data-auto"),
      baseline: !alreadyConsented && Number.isFinite(v.duration) ? playedSeconds(v.played, v.duration) : 0,
      playing: false, error: false };
    players.set(v, info);
    return info;
  }
  function media(v: HTMLVideoElement, type: string) {
    const info = player(v);
    const { section, slot, control } = info;
    if (type === "error" && !info.error) {
      info.error = true;
      record({ kind: "error", section, slot, control });
    }
    if (type === "playing" && !info.playing) {
      record({ kind: info.auto ? "autoplay" : "manual", section, slot, control });
      info.auto = info.error = false;
      info.playing = true;
    }
    if (type === "pause" || type === "ended" || type === "error") info.playing = false;
    if (!Number.isFinite(v.duration) || v.duration <= 0) return;
    const watched = playedSeconds(v.played, v.duration) - info.baseline;
    const milestones = ["quarter","half","threeQuarters","complete"] as const;
    while (info.marks < 4 && watched >= v.duration * (info.marks + 1) / 4 - (info.marks === 3 ? Math.min(.05, v.duration * .001) : 0)) {
      record({ kind: milestones[info.marks++], section, slot, control });
    }
  }
  function scan() {
    if (!diary) {
      document.querySelectorAll(selector).forEach(el => {
        if (!watched.has(el) && !el.closest("[data-private-controls]")) {
          watched.add(el);
          sections.observe(el);
        }
      });
      document.querySelectorAll("video").forEach(v => {
        if (players.has(v)) return;
        const info = player(v);
        if (v.error && alreadyConsented) media(v, "error");
        if (!v.paused && !v.ended && v.readyState >= 3) {
          if (alreadyConsented) media(v, "playing");
          else { info.playing = true; info.auto = false; }
        }
      });
    }
    if (page === webinar) {
      const n = Number(document.querySelector<HTMLElement>("[data-pwn-chapter]")?.dataset.pwnChapter);
      if (n && n !== lastLesson) {
        lastLesson = n;
        lastSection = lessonSection(n);
        record({ kind: "opened", section: lastSection });
        visible(lastSection);
      }
    }
  }
  const changes = new MutationObserver(scan);
  if (!diary) changes.observe(document.body, { childList: true, subtree: true,
    attributes: true, attributeFilter: ["data-pwn-chapter"] });
  scan();
  for (const type of ["playing","timeupdate","pause","ended","error"]) {
    document.addEventListener(type, event => {
      if (event.target instanceof HTMLVideoElement) media(event.target, type);
      if (type === "error" && event.target instanceof HTMLSourceElement && event.target.parentElement instanceof HTMLVideoElement)
        media(event.target.parentElement, type);
    }, opts);
  }
  window.addEventListener("eppt-lesson", event => {
    if (page !== webinar) return;
    const { kind, lesson, score } = (event as CustomEvent).detail || {};
    if (!lessonKinds.includes(kind) || lessonSection(lesson) === "page") return;
    const result = kind === "submitted" && Number.isInteger(score?.correct) && Number.isInteger(score?.total)
      && score.correct >= 0 && score.correct <= score.total && score.total > 0 && score.total <= 100
      ? { score: { correct: score.correct as number, total: score.total as number } } : {};
    record({ kind, section: lessonSection(lesson), ...result });
    if (kind === "submitted" || kind === "completed") flush();
  }, opts);

  function start(section: Section) {
    if (page === "/" && section !== "checkout" && section !== "membership-options") return;
    const journey = pageJourney(page);
    if (!journey || started.has(journey) || page === webinar || page.endsWith("/setup")) return;
    started.add(journey);
    record({ kind: "start", section, journey });
  }
  document.addEventListener("input", e => {
    if (!e.isTrusted || !(e.target instanceof Element) || e.target.closest("[data-private-controls]")) return;
    const form = e.target.closest("form");
    if (form && (!diary || form.hasAttribute("data-registration"))) start(area(form)[0]);
  }, opts);

  document.addEventListener("click", e => {
    if (!e.isTrusted || !(e.target instanceof Element) ||
        e.target.closest("[data-private-controls],[data-pwn-calculator],[data-pwn-quiz-question],[data-pwn-answer-review],label,fieldset")) return;
    const el = e.target.closest<HTMLElement>(actions);
    if (!el || (diary && !el.dataset.control) || (page === webinar && el.closest("form"))) return;
    const [section, root] = area(el);
    // A fast tap can navigate away before the next intersection or scroll callback.
    visible(section);
    lastSection = section;
    measureDepth();
    const id = control(el, section);
    if (id === "hero-play" || id === "hero-sound") {
      const v = root.querySelector("video");
      if (v) player(v).auto = false;
    }
    const slot = diary ? 1 : Array.from(root.querySelectorAll(actions)).indexOf(el) + 1;
    const rect = root.getBoundingClientRect();
    const bin = (n: number) => Math.min(19, Math.max(0, Math.floor(n * 20)));
    const point = !diary && e.detail && rect.width && rect.height && !el.closest("form,[data-pwn-quiz]")
      ? { x: bin((e.clientX - rect.left) / rect.width), y: bin((e.clientY - rect.top) / rect.height) } : {};
    const journey = (["vip","challenge","webinar","analysis"] as string[]).includes(id)
      ? id as Signal["journey"] : id === "membership" || id === "web-checkout" ? "membership"
      : ["stripe","apply","register","open-diary"].includes(id) ? pageJourney(page) : undefined;
    record({ kind: "click", section, control: id, slot, journey, ...point });
    if (id === "web-checkout" && page === "/") start(section);
    if (id === "stripe" && page === "/vip-coaching/invite") start(section);
    if (journey) flush();
  }, opts);
  let frame = 0;
  function measureDepth() {
    const depth = Math.min(100, Math.max(0, 5 * Math.floor(20 * (scrollY + innerHeight) / document.documentElement.scrollHeight)));
    if (depth > maxDepth) {
      maxDepth = depth;
      record({ kind: "depth", section: lastSection, depth });
    }
  }
  function position() {
    frame = 0;
    measureDepth();
    if (!diary) lastSection = area(document.elementFromPoint(innerWidth / 2, innerHeight * .4))[0];
    visible(lastSection);
  }
  position();
  window.addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(position); }, opts);
  let exited = false;
  function leave() {
    if (exited) return;
    exited = true;
    record({ kind: "exit", section: lastSection });
    flush();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  }, opts);
  window.addEventListener("pagehide", leave, opts);
  window.addEventListener("pageshow", () => { exited = false; }, opts);
  return (withdrawn: boolean) => {
    if (withdrawn) delivery.abort();
    else leave();
    sections.disconnect();
    changes.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    // Do not cancel keepalive delivery on an ordinary navigation.
    cancel.abort();
    pending = [];
    if (withdrawn) queued.clear();
  };
}
