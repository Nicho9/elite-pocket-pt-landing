import {
  day,
  normalizeAccountMetrics,
  normalizeInsights,
  normalizePosts,
  normalizePublicationMetadata,
  type Obj,
  object,
  shiftDay,
} from "./normalize.ts";
export type Rpc = (name: string, args?: Obj) => Promise<unknown>;
export class SyncFailure extends Error {
  constructor(public code: string, public retry = 60) {
    super(code);
  }
}
export class Provider {
  calls = 0;
  // A shared credential cannot bypass Retry-After through a different account.
  stopped?: SyncFailure;

  private accountCache = new Map<string, Promise<Obj>>();

  accountMetrics(query: Record<string, string>): Promise<Obj> {
    this.checkBudget(0);
    const key = JSON.stringify(query);
    if (!this.accountCache.has(key)) {
      this.accountCache.set(
        key,
        this.get("/metrics/accounts", query).then((body) => ({
          body,
          fetchedAt: new Date().toISOString(),
        })).catch((error) => {
          this.accountCache.delete(key);
          throw error;
        }),
      );
    }
    return this.accountCache.get(key)!;
  }

  constructor(
    private key: string,
    private transport: typeof fetch = fetch,
    private deadline = Date.now() + 50000,
    private maxCalls = 40,
  ) {}
  checkBudget(requests = 1): void {
    if (this.stopped) throw this.stopped;
    if (
      this.calls + requests > Math.min(this.maxCalls, 40) ||
      this.deadline - Date.now() < 1000
    ) {
      throw new SyncFailure("invocation_budget");
    }
  }
  async get(path: string, query: Record<string, string>): Promise<Obj> {
    // GET alone is not a safety boundary: Zernio's GET /connect creates an OAuth flow.
    if (
      ![
        "/metrics/posts",
        "/metrics/insights",
        "/metrics/accounts",
        "/analytics",
      ].includes(path)
    ) {
      throw new SyncFailure("provider_route_forbidden");
    }
    const remaining = this.deadline - Date.now();
    this.checkBudget();
    this.calls++;
    const url = new URL(
      "https://api.zernio.com" +
        (path === "/analytics" ? "/v1" : "/v2") + path,
    );
    url.search = new URLSearchParams(query).toString();
    let response: Response;
    try {
      response = await this.transport(url, {
        method: "GET",
        redirect: "error",
        headers: {
          Authorization: "Bearer " + this.key,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(Math.min(10000, remaining)),
      });
    } catch {
      throw new SyncFailure("provider_transport");
    }
    if (!response.ok) {
      const header = response.headers.get("retry-after") ?? "60";
      const delay = /^\d+$/.test(header)
        ? Number(header)
        : Math.ceil((Date.parse(header) - Date.now()) / 1000);
      const failure = new SyncFailure(
        "provider_" + response.status,
        Math.max(1, Math.min(86400, Number.isFinite(delay) ? delay : 60)),
      );
      if ([401, 402, 429].includes(response.status)) this.stopped = failure;
      throw failure;
    }
    const text = await response.text().catch(() => {
      throw new SyncFailure("provider_transport");
    });
    if (text.length > 4000000) {
      throw new SyncFailure("provider_response_too_large");
    }
    try {
      return object(JSON.parse(text));
    } catch {
      throw new SyncFailure("invalid_provider_json");
    }
  }
}
export function slot(now: string): string {
  return new Date(Math.floor(Date.parse(now) / 900000) * 900000).toISOString();
}
export function validateConfiguration(config: Obj): void {
  if (
    !["facebook", "instagram", "linkedin", "tiktok", "youtube"].includes(
      config.platform,
    ) ||
    !config.zernioId || !config.profileId || !config.nativeId ||
    !Number.isInteger(config.backfillDays) || config.backfillDays < 30 ||
    config.backfillDays > 365 ||
    !Number.isInteger(config.windowDays) || config.windowDays < 1 ||
    config.windowDays > 30 ||
    !Number.isInteger(config.pageSize) || config.pageSize < 1 ||
    config.pageSize > 100 ||
    !Number.isInteger(config.overlapDays) || config.overlapDays < 1 ||
    config.overlapDays > config.windowDays ||
    !Number.isInteger(config.historyRefreshDays) ||
    config.historyRefreshDays < 1 || config.historyRefreshDays > 30 ||
    (config.mandatoryPostId &&
      !config.mandatoryPostId.startsWith(config.nativeId + "_"))
  ) {
    throw new SyncFailure("invalid_configuration");
  }
}
export function nextHistory(config: Obj, cp: Obj, today: string): Obj | null {
  let h = cp.history;
  if (h?.done && h.nextCycleAt > today) return null;
  if (!h || h.done) {
    const floor = h?.floor ?? shiftDay(today, -(config.backfillDays - 1));
    const to = shiftDay(today, -config.windowDays);
    h = {
      floor,
      to,
      from: [floor, shiftDay(to, -(config.windowDays - 1))].sort().at(-1),
      cursor: null,
      done: false,
    };
  }
  return h;
}
export function advancePage(state: Obj, body: Obj): Obj {
  const pagination = object(body.pagination);
  if (pagination.hasMore) {
    if (!pagination.nextCursor || pagination.nextCursor === state.cursor) {
      throw new SyncFailure("cursor_not_advancing");
    }
    return { ...state, cursor: pagination.nextCursor };
  }
  return { ...state, cursor: null, exhausted: true };
}
// Fixed UTC bounds survive a partial run and a new scheduler slot.
export function accountWindows(anchor: string): Obj[] {
  return [
    ...[7, 30, 90].flatMap((days) => [
      { granularity: "total", days, offset: 0 },
      { granularity: "total", days, offset: days },
    ]),
    ...[0, 30, 60].map((offset) => ({ granularity: "day", days: 30, offset })),
  ].map((w) => {
    const to = shiftDay(anchor, -w.offset);
    return {
      granularity: w.granularity,
      from: shiftDay(to, -(w.days - 1)),
      to,
    };
  });
}
export async function accountCursor(state: Obj, body: Obj): Promise<Obj> {
  const next = advancePage(state, body);
  if (next.exhausted) {
    return { job: state.job + 1, cursor: null, seen: [], pages: 0 };
  }
  if (typeof next.cursor !== "string" || next.cursor.length > 4096) {
    throw new SyncFailure("cursor_not_advancing");
  }
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(next.cursor),
      ),
    ),
  )
    .map((n) => n.toString(16).padStart(2, "0")).join("");
  if ((state.seen ?? []).includes(hash)) {
    throw new SyncFailure("cursor_not_advancing");
  }
  if ((state.pages ?? 0) >= 31) throw new SyncFailure("account_page_bound");
  return {
    job: state.job,
    cursor: next.cursor,
    seen: [...(state.seen ?? []), hash],
    pages: (state.pages ?? 0) + 1,
  };
}
export function metadataPage(body: Obj, requested: number): number {
  const p = object(body.pagination),
    current = Number(p.page),
    pages = Number(p.pages);
  if (
    !Number.isSafeInteger(current) || current !== requested ||
    !Number.isSafeInteger(pages) || pages < 0 || pages > 10000 ||
    (pages > 0 && current > pages) || (pages === 0 && body.posts.length > 0)
  ) {
    throw new SyncFailure("metadata_pagination_invalid");
  }
  return current < pages ? current + 1 : 1;
}
// Finish a pass for every account before spending requests on the next pass.
const stages = [
  "recent",
  "current",
  "mandatory",
  "insights",
  "metadata",
  "retention",
  "catchup",
  "previous",
  "history",
] as const;
type Stage = typeof stages[number];

type Coverage = "complete" | "incomplete" | "stale";
const currentJobs = [0, 2, 4, 6]; // 7, 30 and 90-day totals and the latest daily window.

function requiredReads(config: Obj): [Stage, string][] {
  const reads: [Stage, string][] = [["recent", "recent"]];
  if (config.accountMetricsEnabled === true) {
    for (const job of currentJobs) reads.push(["current", "current_" + job]);
  }
  if (config.mandatoryPostId) reads.push(["mandatory", "mandatory"]);
  reads.push(["insights", "insights"]);
  return reads;
}

export function coverage(config: Obj, work: Obj): Coverage {
  const states = requiredReads(config).map(([, key]) => work.coverage?.[key]);
  if (states.some((value) => value !== "complete" && value !== "stale")) {
    return "incomplete";
  }
  return states.includes("stale") ? "stale" : "complete";
}

function stale(body: Obj | null) {
  return body?.meta?.stale === true || body?.meta?.staleSince != null;
}

function validView(m: Obj) {
  return m.availability === "available" && Number.isFinite(m.value);
}

async function phaseBatch(
  phase: Stage,
  config: Obj,
  cp: Obj,
  provider: Provider,
  clock: () => string,
): Promise<Obj> {
  const now = clock();
  const today: string = cp.work.anchor ?? day(now);
  const next = structuredClone(cp);
  let publications: Obj[] = [],
    metrics: Obj[] = [],
    response: Obj | null = null;
  let evidence: Obj = { phase, fetchedAt: now };
  let more = false;
  next.work.anchor = today;
  const reads = next.work.coverage ??= {};
  if (phase === "recent" || phase === "history" || phase === "catchup") {
    // A full enrichment queue may pause older pages, never today's head read.
    const backlog = config.platform === "youtube" &&
      (cp.retentionQueue?.length ?? 0) > 400;
    if ((backlog || cp.work.retentionDeferred) && phase !== "recent") {
      evidence.deferred = "retention_backpressure";
    } else {
      let window: Obj | null;
      if (phase === "history") window = nextHistory(config, cp, today);
      else if (phase === "catchup") window = cp.work.catchup ? cp.recent : null;
      else {
        const from = cp.recentThrough
          ? shiftDay(cp.recentThrough, -(config.overlapDays - 1))
          : shiftDay(today, -(config.windowDays - 1));
        const queued = cp.recent ?? {
          from,
          to: [today, shiftDay(from, config.windowDays - 1)].sort()[0],
          cursor: null,
        };
        // A stale/paginated watermark must not hide today's new posts. Keep
        // its fixed bounds for the later catch-up pass, including on retries.
        if (queued.cursor || queued.to < today) {
          next.recent = queued;
          next.work.catchup = true;
          window = { from: shiftDay(today, 1 - config.overlapDays), to: today };
        } else window = queued;
      }
      if (window) {
        const query: Record<string, string> = {
          accountId: config.zernioId,
          fromDate: window.from,
          toDate: window.to,
          limit: String(config.pageSize),
          include: "post,retentionCurve",
        };
        if (window.cursor) query.cursor = window.cursor;
        response = await provider.get("/metrics/posts", query);
        const normalized = normalizePosts(response, config, clock());
        publications = normalized.publications;
        metrics = normalized.metrics;

        if (config.platform === "youtube" && !backlog) {
          next.retentionQueue = [
            ...new Set([...(cp.retentionQueue ?? []), ...normalized.videos]),
          ];
          if (next.retentionQueue.length > 500) {
            throw new SyncFailure("retention_queue_bound");
          }
        }
        const progress = advancePage(window, response);
        if (phase === "recent" && backlog) {
          // Commit publications and views now. Keep the window replayable for
          // video IDs we cannot yet enqueue, without losing an older cursor.
          next.work.retentionDeferred = true;
          evidence.retentionDeferred = true;
          if (!next.work.catchup) next.recent = window;
        } else if (phase === "recent" && next.work.catchup) {
          evidence.freshHead = true;
        } else if (phase !== "history") {
          next.recent = progress.exhausted ? null : progress;
          if (progress.exhausted) next.recentThrough = window.to;
        } else if (!progress.exhausted) next.history = progress;
        else if (window.from <= window.floor) {
          next.history = {
            floor: window.floor,
            done: true,
            completedAt: now,
            nextCycleAt: shiftDay(today, config.historyRefreshDays),
          };
        } else {
          const to = shiftDay(window.from, -1);
          next.history = {
            floor: window.floor,
            to,
            from: [window.floor, shiftDay(to, -(config.windowDays - 1))].sort()
              .at(-1),
            cursor: null,
            done: false,
          };
        }
        evidence = {
          ...evidence,
          path: "/metrics/posts",
          from: window.from,
          to: window.to,
          pageExhausted: progress.exhausted === true,
          historicalCoverageComplete: next.history?.done === true,
        };
      }
    }
  } else if (
    phase === "metadata" && config.publicationMetadataEnabled === true
  ) {
    // The provider defaults to the last 90 days. Give the archive one page
    // after a complete recent cycle, using the same single metadata request.
    // Each old page hands the next slot back to recent posts.
    const known = object(config.archiveDates);
    const dates = Object.values(known).sort();
    const archive = cp.archiveDue && dates.length > 0;
    const to = cp.archiveCursor?.to ?? shiftDay(today, -91);
    const from = shiftDay(to, -364);
    const page = archive ? cp.archiveCursor?.page ?? 1 : cp.metadataPage ?? 1;
    const query: Record<string, string> = {
      accountId: config.zernioId,
      limit: "50",
      page: String(page),
    };
    if (archive) {
      query.fromDate = from;
      query.toDate = to;
      query.view = "summary";
    }
    response = await provider.get("/analytics", query);
    publications = normalizePublicationMetadata(response, config);
    const following = metadataPage(response, page);
    if (archive) {
      publications = publications.filter((p) =>
        p.publishedAt && known[p.nativePostId] === day(p.publishedAt)
      );
      next.archiveCursor = following > 1
        ? { to, page: following }
        : dates[0] < from
        ? { to: shiftDay(from, -1), page: 1 }
        : null;
      next.archiveDue = false;
    } else {
      next.metadataPage = following;
      next.archiveDue = following === 1;
    }
    next.metadataCoverage = {
      page,
      pages: Number(response.pagination.pages),
      fetchedAt: clock(),
      enrichedPublications: publications.length,
      cycleComplete: following === 1,
      scope: archive ? "archive" : "recent",
    };
    evidence.path = "/analytics";
  } else if (phase === "insights") {
    const from = shiftDay(today, -6), to = today;
    response = await provider.get("/metrics/insights", {
      accountId: config.zernioId,
      fromDate: from,
      toDate: to,
      granularity: "total",
    });
    metrics = normalizeInsights(response, config, clock(), from, to);
    evidence = { ...evidence, path: "/metrics/insights", from, to };
  } else if (
    (phase === "current" || phase === "previous") &&
    config.accountMetricsEnabled === true
  ) {
    // Keep v1's window indexes and cursor for interrupted jobs. Independent
    // foreground progress means a large historical page never blocks today.
    const current = phase === "current";
    const key = current ? "liveMetrics" : "accountMetrics";
    const fresh = (prior?: Obj) => ({
      anchor: today,
      slot: cp.work.slot,
      job: 0,
      cursor: null,
      pages: 0,
      seen: [],
      refreshed: prior?.anchor === today ? prior.refreshed ?? {} : {},
    });
    if (!next.accountMetrics || next.accountMetrics.done && current) {
      next.accountMetrics = fresh(next.accountMetrics);
    }
    const plan: Obj = next[key] && !next[key].done
      ? next[key]
      : fresh(next[key]);
    const thisSlot = plan.anchor === today && plan.slot === cp.work.slot;
    const windows = accountWindows(plan.anchor);
    const windowKey = (w: Obj) => `${w.granularity}:${w.from}:${w.to}`;
    const skipCompletedWindows = () => {
      while (plan.job < windows.length && !plan.cursor) {
        const w = windows[plan.job];
        if (
          current
            ? w.to === plan.anchor &&
              (!thisSlot || reads["current_" + plan.job] !== "complete")
            : (w.to !== plan.anchor || plan.anchor !== today) &&
              plan.refreshed?.[windowKey(w)] !== today
        ) break;
        plan.job++;
      }
    };
    skipCompletedWindows();
    const w = windows[plan.job];
    if (w) {
      const query: Record<string, string> = {
        profileId: config.profileId,
        granularity: w.granularity,
        fromDate: w.from,
        toDate: w.to,
        limit: "100",
      };
      if (plan.cursor) query.cursor = plan.cursor;
      const snapshot = await provider.accountMetrics(query);
      metrics = normalizeAccountMetrics(
        snapshot.body,
        config,
        snapshot.fetchedAt,
        w.from,
        w.to,
        w.granularity,
      );
      const progress = await accountCursor(plan, snapshot.body);
      const exhausted = !snapshot.body.pagination.hasMore;
      // One account may appear on only one page of a shared profile response.
      // Persist the accumulator with its cursor, never across collection slots.
      if (current && thisSlot) {
        const key = "current_" + plan.job;
        plan.hasViews ||= metrics.some((m) =>
          m.name === "accounts.views" && validView(m)
        );
        plan.stale ||= stale(snapshot.body);
        if (exhausted) {
          reads[key] = !plan.hasViews
            ? "incomplete"
            : plan.stale
            ? "stale"
            : "complete";
          evidence.coverage = reads[key];
          delete plan.hasViews;
          delete plan.stale;
        }
      }
      if (
        exhausted && (!current || reads["current_" + plan.job] === "complete")
      ) {
        plan.refreshed = { ...(plan.refreshed ?? {}), [windowKey(w)]: today };
      }
      Object.assign(plan, progress);
      evidence = {
        ...evidence,
        path: "/metrics/accounts",
        from: w.from,
        to: w.to,
        granularity: w.granularity,
        pageExhausted: !snapshot.body.pagination.hasMore,
        profilePage: true,
        requestCount: provider.calls,
        providerStale: stale(snapshot.body),
      };
      skipCompletedWindows();
    }
    plan.done = plan.job === windows.length;
    if (plan.done) plan.completedAt = clock();
    next[key] = plan;
    more = !plan.done || (current && !thisSlot);
  } else if (phase === "mandatory" && config.mandatoryPostId) {
    response = await provider.get("/metrics/posts", {
      platformPostId: config.mandatoryPostId,
      include: "post,retentionCurve",
    });
    const normalized = normalizePosts(response, config, clock());
    if (
      normalized.publications.length !== 1 ||
      normalized.publications[0].nativePostId !== config.mandatoryPostId ||
      (response.meta?.missingIds ?? []).length
    ) throw new SyncFailure("mandatory_post_missing");
    publications = normalized.publications;
    metrics = normalized.metrics;
    evidence = {
      ...evidence,
      path: "/metrics/posts",
      mandatoryPostId: config.mandatoryPostId,
    };
  } else if (
    phase === "retention" && config.platform === "youtube" &&
    next.retentionQueue?.length
  ) {
    const id = next.retentionQueue[0];
    response = await provider.get("/metrics/insights", {
      accountId: config.zernioId,
      platformPostId: id,
      groupBy: "retention",
    });
    metrics = normalizeInsights(response, config, clock(), null, null, id);
    next.retentionQueue.shift();
    evidence = { ...evidence, path: "/metrics/insights", nativePostId: id };
  }
  evidence.providerStale ??= stale(response);
  if (evidence.providerStale) {
    for (const metric of metrics) metric.provenance.stale = true;
  }
  if (phase === "recent" || phase === "mandatory" || phase === "insights") {
    // Sparse post windows are valid. A returned publication needs a genuine
    // view measurement. An empty optional platform insights payload is valid.
    const views = new Set(
      metrics.filter((m) => m.name === "posts.views" && validView(m)).map((m) =>
        m.nativePostId
      ),
    );
    if (phase === "recent") {
      // Source timestamps are independent of HTTP success and collection time.
      // Do not infer an age from the fetch time for undated snapshots.
      const dates = metrics.filter((m) =>
        m.name === "posts.views" && m.sourceAsOf
      )
        .map((m) => m.sourceAsOf).sort();
      next.work.recentSources = {
        oldest: dates[0] ?? null,
        newest: dates.at(-1) ?? null,
        undated: publications.length - dates.length,
        publications: publications.length,
      };
      evidence.recentSources = next.work.recentSources;
    }
    // Meta can withhold a single small-audience Story. This is a final
    // provider answer for this import, not a failed account connection.
    // Keep the null and reason; the rolling overlap will read the post again.
    const limited = new Set(metrics.filter(m => phase === "recent" &&
      m.name === "posts.views" && m.provenance.unavailableReason === "insufficient_viewers"
    ).map(m => m.nativePostId));
    if (limited.size) evidence.insufficientViewers = limited.size;
    const missing = publications.some(p => !views.has(p.nativePostId) && !limited.has(p.nativePostId));
    reads[phase] = missing
      ? "incomplete"
      : evidence.providerStale
      ? "stale"
      : "complete";
    evidence.coverage = reads[phase];
    if (phase === "recent" && reads[phase] !== "complete") {
      // Retry the same head, never advance past unavailable measurements.
      next.recent = cp.recent ?? null;
      next.recentThrough = cp.recentThrough ?? null;
    }
  }

  const gaps = requiredReads(config).filter(([, key]) =>
    reads[key] !== "complete"
  );
  const index = stages.indexOf(phase);
  const following = next.work.repair
    ? gaps.find(([stage]) => stages.indexOf(stage) > index)?.[0]
    : stages[index + 1];
  next.work.stage = more ? phase : following ?? "done";
  let stop: SyncFailure | undefined;
  if (next.work.stage === "done" && gaps.length) {
    // Finish other reporting work once. Leave a durable repair checkpoint for
    // the next eligible attempt, without spinning inside this invocation.
    next.work.repair = true;
    next.work.stage = gaps[0][0];
    stop = new SyncFailure(
      coverage(config, next.work) === "stale"
        ? "provider_stale"
        : "incomplete_coverage",
    );
  }
  next.work.phase = next.work.stage === "done" ? 5 : 1;
  return { publications, metrics, checkpoint: next, evidence, stop };
}
type Work = {
  account: string;
  runId: string;
  leaseToken: string;
  configuration: Obj;
  checkpoint: Obj;
  batchSeq: number;
  failure?: SyncFailure;
};

export function validClaim(value: unknown): value is Work {
  const row = object(value);
  return typeof row.account === "string" && typeof row.runId === "string" &&
    typeof row.leaseToken === "string" && Number.isSafeInteger(row.batchSeq) &&
    typeof row.checkpoint?.work?.slot === "string" && !!row.configuration;
}

function failure(error: unknown) {
  if (error instanceof SyncFailure) return error;
  const code = error instanceof Error && /^[a-z_]{1,80}$/.test(error.message)
    ? error.message
    : "batch_failed";
  return new SyncFailure(code);
}

function stageOf(item: Work): Stage | "done" {
  return item.checkpoint.work.stage ?? "recent";
}

async function runPasses(
  rpc: Rpc,
  provider: Provider,
  items: Work[],
  clock: () => string,
) {
  for (const item of items) {
    try {
      validateConfiguration(item.configuration);
      if (item.configuration.zernioId !== item.account) {
        throw new SyncFailure("account_identity_mismatch");
      }
      // A previous build may have committed phase 5 without coverage proof
      // before losing its finish acknowledgement. Recheck only unproven reads.
      const work = item.checkpoint.work;
      if (stageOf(item) === "done" && work.phase === 5) {
        const gap = requiredReads(item.configuration).find(([, key]) =>
          work.coverage?.[key] !== "complete"
        );
        if (gap) {
          work.stage = gap[0];
          work.repair = true;
          work.phase = 1;
        }
      }
      if (
        !stages.includes(stageOf(item) as Stage) &&
        !(stageOf(item) === "done" && item.checkpoint.work.phase === 5)
      ) {
        throw new SyncFailure("invalid_checkpoint");
      }
    } catch (error) {
      item.failure = failure(error);
    }
  }
  // One provider request at a time. Rotate accounts between pages and overlap
  // only independent DB commits. Never start a new page before its own ack.
  for (const stage of stages) {
    let pending: Work[];
    while (
      (pending = items.filter((item) =>
        !item.failure && stageOf(item) === stage
      )).length
    ) {
      const writes: Promise<void>[] = [];
      for (const item of pending) {
        try {
          if (provider.stopped) {
            const { code, retry } = provider.stopped;
            throw new SyncFailure(
              code === "provider_429"
                ? "shared_rate_limit"
                : "shared_provider_stop",
              retry,
            );
          }
          provider.checkBudget(0);
          const batch = await phaseBatch(
            stage,
            item.configuration,
            item.checkpoint,
            provider,
            clock,
          );
          if (
            !batch.stop && !batch.evidence.path && !batch.evidence.deferred &&
            batch.checkpoint.work.phase !== 5
          ) {
            // Empty steps are harmless to repeat if a later page fails.
            item.checkpoint = batch.checkpoint;
            continue;
          }
          const write = async () => {
            try {
              await rpc("organic_sync_commit_v1", {
                p_run: item.runId,
                p_lease: item.leaseToken,
                p_seq: item.batchSeq + 1,
                p_publications: batch.publications,
                p_metrics: batch.metrics,
                p_checkpoint: batch.checkpoint,
                p_evidence: batch.evidence,
              });
              item.checkpoint = batch.checkpoint;
              item.batchSeq++;
              if (batch.stop) item.failure = batch.stop;
            } catch (error) {
              item.failure = failure(error);
            }
          };
          writes.push(write());
          if (writes.length >= 3) await writes.shift();
        } catch (error) {
          item.failure = failure(error);
        }
      }
      await Promise.all(writes);
    }
  }
}

function outcome(item: Work) {
  const state = coverage(item.configuration, item.checkpoint.work);
  const complete = !item.failure && stageOf(item) === "done" &&
    item.checkpoint.work.phase === 5 && state === "complete";
  return {
    run: item.runId,
    lease: item.leaseToken,
    stage: stageOf(item),
    outcome: complete ? "completed" : "partial",
    coverage: state,
    error: complete ? null : item.failure?.code ?? "incomplete_checkpoint",
    retry: item.failure?.retry ?? 60,
  };
}

function result(item: Work, acknowledged: boolean) {
  const status = outcome(item);
  return {
    account: item.account,
    runId: item.runId,
    status: acknowledged ? status.outcome : "lease_or_database_error",
    error: status.error,
    coverage: status.coverage,
    stage: status.stage,
    historyComplete: item.checkpoint.history?.done === true,
  };
}

export async function collectInterval(
  rpc: Rpc,
  provider: Provider,
  claims: Work[],
  clock: () => string = () => new Date().toISOString(),
) {
  await runPasses(rpc, provider, claims, clock);
  const accepted = claims.length
    ? await rpc("organic_sync_finish_batch_v2", {
      p_results: claims.map(outcome),
    })
    : [];
  if (!Array.isArray(accepted)) {
    throw new SyncFailure("invalid_acknowledgement");
  }
  const results = claims.map((item) =>
    result(item, accepted.includes(item.runId))
  );
  return {
    results,
    providerRequests: provider.calls,
    deferredAccounts: results.filter((r) => r.status !== "completed").length,
  };
}

// Single-account entry point retained for the existing lease and replay tests.
export async function collectAccount(
  rpc: Rpc,
  provider: Provider,
  account: string,
  now: () => string = () => new Date().toISOString(),
): Promise<Obj> {
  const claim = await rpc("organic_sync_claim_v1", {
    p_account: account,
    p_slot: slot(now()),
  });
  if (!claim) return { account, status: "not_claimed" };
  const item = { account, ...object(claim) };
  if (!validClaim(item)) throw new SyncFailure("invalid_claim");
  await runPasses(rpc, provider, [item], now);
  const finish = outcome(item);
  try {
    await rpc("organic_sync_finish_v1", {
      p_run: item.runId,
      p_lease: item.leaseToken,
      p_outcome: finish.outcome,
      p_error: finish.error,
      p_retry_seconds: finish.retry,
    });
    return result(item, true);
  } catch {
    return result(item, false);
  }
}

export function databaseRpc(
  url: string,
  key: string,
  transport: typeof fetch = fetch,
  deadline = Infinity,
): Rpc {
  const allowed = new Set([
    "organic_sync_begin_v2",
    "organic_sync_manual_v1",
    "organic_sync_finish_batch_v2",
    "organic_sync_claim_v1",
    "organic_sync_commit_v1",
    "organic_sync_finish_v1",
  ]);
  return async (name, args = {}) => {
    const remaining = deadline - Date.now() -
      (name === "organic_sync_finish_batch_v2" ? 0 : 4000);
    if (remaining <= 0) throw new SyncFailure("invocation_budget");
    if (!allowed.has(name)) throw new SyncFailure("database_route_forbidden");
    let response: Response;
    try {
      response = await transport(
        url.replace(/\/$/, "") + "/rest/v1/rpc/" + name,
        {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: "Bearer " + key,
            apikey: key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(args),
          signal: AbortSignal.timeout(Math.min(8000, remaining)),
        },
      );
    } catch {
      throw new SyncFailure("database_transport");
    }
    if (!response.ok) throw new SyncFailure("database_rpc_failed");
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };
}
async function equalSecret(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    );
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let mismatch = 0;
  for (let n = 0; n < x.length; n++) mismatch |= x[n] ^ y[n];
  return mismatch === 0;
}
export function handler(
  env: Record<string, string>,
  transport: typeof fetch = fetch,
) {
  return async (request: Request): Promise<Response> => {
    const reply = (status: number, body: Obj) =>
      Response.json(body, { status });
    const secret = env.ORGANIC_SYNC_WORKER_SECRET ?? "";
    if (
      secret.length < 43 || !env.ZERNIO_READ_ONLY_KEY || !env.SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      return reply(503, { error: "worker_not_configured" });
    }
    if (
      !await equalSecret(
        request.headers.get("authorization") ?? "",
        "Bearer " + secret,
      )
    ) return reply(401, { error: "unauthorized" });
    if (request.method !== "POST") {
      return reply(405, { error: "method_not_allowed" });
    }
    const deadline = Date.now() + 50000;
    // Reserve the final four seconds for one fenced outcome RPC.
    const rpc = databaseRpc(
      env.SUPABASE_URL,
      env.SUPABASE_SERVICE_ROLE_KEY,
      transport,
      deadline,
    );
    const provider = new Provider(
      env.ZERNIO_READ_ONLY_KEY,
      transport,
      deadline - 4000,
      36,
    );
    try {
      const claims = await rpc(request.headers.get("x-organic-refresh") === "manual"
        ? "organic_sync_manual_v1" : "organic_sync_begin_v2");
      if (
        !Array.isArray(claims) || claims.length > 25 ||
        !claims.every(validClaim)
      ) {
        throw new SyncFailure("invalid_claims");
      }
      const result = await collectInterval(rpc, provider, claims);
      return reply(
        result.results.some((r) => r.status === "lease_or_database_error")
          ? 503
          : 200,
        result,
      );
    } catch {
      return reply(503, {
        error: "collection_unavailable",
        providerRequests: provider.calls,
      });
    }
  };
}
