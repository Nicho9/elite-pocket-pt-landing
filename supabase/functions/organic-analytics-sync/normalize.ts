// Zernio v2 contracts/evidence captured during Deliverable 3.1; no SDK dependency.
export type Obj = Record<string, any>;
export const object = (x: unknown): Obj =>
  x !== null && typeof x === "object" && !Array.isArray(x) ? x as Obj : {};
export function timestamp(x: unknown): string | null {
  if (x === null || x === undefined) return null;
  if (typeof x !== "string" || !Number.isFinite(Date.parse(x))) {
    throw new Error("invalid_timestamp");
  }
  return new Date(x).toISOString();
}
export const day = (x: string) => x.slice(0, 10);
export const shiftDay = (x: string, n: number) =>
  new Date(Date.parse(x + "T00:00:00Z") + n * 86400000).toISOString().slice(
    0,
    10,
  );

const units: Record<string, string> = {
  averageWatchTime: "milliseconds",
  totalWatchTime: "milliseconds",
  page_video_view_time: "milliseconds",
  estimatedMinutesWatched: "minutes",
  averageViewDuration: "seconds",
  views: "count",
  impressions: "count",
  reach: "count",
  likes: "count",
  comments: "count",
  shares: "count",
  saves: "count",
  clicks: "count",
  engagement: "count",
  follows: "count",
  replays: "count",
  page_media_view: "count",
  page_video_views: "count",
  page_follows: "count",
  follower_count: "count",
};
const snapshots = new Set([
  "page_follows",
  "follower_count",
  "following_count",
  "likes_count",
  "video_count",
]);
function numeric(x: unknown): number | null {
  if (x === null || x === undefined) return null;
  if (typeof x !== "number" || !Number.isFinite(x)) {
    throw new Error("invalid_numeric_metric");
  }
  return x;
}
function provenance(meta: Obj, row: Obj, reason: string | null): Obj {
  return {
    provider: "zernio",
    stale: meta.stale ?? null,
    staleSince: timestamp(meta.staleSince),
    cached: meta.cached ?? null,
    syncStatus: row.syncStatus ?? null,
    syncPending: meta.syncPending ?? null,
    unavailableReason: reason,
    dataDelay: typeof meta.dataDelay === "string"
      ? meta.dataDelay.slice(0, 1000)
      : null,
    provisionalSince: meta.provisionalSince ?? null,
    timezone: "UTC",
  };
}
function availability(reason: string | null, present: boolean): string {
  if (present) return "available";
  if (reason === "unsupported_metric" || reason === "unsupported") {
    return "unsupported";
  }
  if (reason === "permission_missing" || reason === "restricted") {
    return "restricted";
  }
  return "unavailable";
}
function metric(
  name: string,
  raw: unknown,
  row: Obj,
  meta: Obj,
  fetchedAt: string,
  options: Obj,
): Obj {
  const unavailable = (meta.unavailableMetrics ?? []).find((u: Obj) =>
    u.metric === name
  );
  const pending = options.pending === true ||
    (meta.syncPending === true && !options.sourceAsOf);
  const reason = pending
    ? "sync_pending"
    : unavailable?.reason ?? (raw == null ? "not_reported" : null);
  const value = pending || unavailable ? null : numeric(raw);
  const reportedUnit = object(object(meta.units)[name]);
  return {
    name: options.namespace + "." + name,
    nativePostId: options.nativePostId ?? null,
    value,
    payload: null,
    availability: availability(reason, value !== null),
    unit: reportedUnit.unit ?? units[name] ?? null,
    currency: reportedUnit.currency ?? null,
    sourceAsOf: options.sourceAsOf ?? null,
    fetchedAt,
    basis: options.basis,
    reportingDate: options.reportingDate,
    periodFrom: options.periodFrom ?? null,
    periodTo: options.periodTo ?? null,
    dimension: options.dimension ?? null,
    provenance: provenance(meta, row, reason),
  };
}
export function validateEnvelope(body: Obj): void {
  if (
    !Array.isArray(body.data) || !body.pagination ||
    typeof body.pagination.hasMore !== "boolean"
  ) {
    throw new Error("invalid_provider_envelope");
  }
  if (body.pagination.hasMore && !body.pagination.nextCursor) {
    throw new Error("missing_provider_cursor");
  }
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 8192) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username &&
      !url.password ? value : null;
  } catch {
    return null;
  }
}

// Both v2 metrics (include=post) and v1 archive results carry post metadata.
// Omit absent fields so a sparse observation never clears a retained caption or image.
function postMetadata(post: Obj, link: unknown, config: Obj): Obj {
  const permalink = safeUrl(link);
  const items: Obj[] = Array.isArray(post.mediaItems) ? post.mediaItems.filter((i: Obj) => !!i) : [];
  const thumbnails = [
    post.thumbnailUrl,
    ...items.map(i => i.thumbnail),
    ...items.filter(i => i.type === "image").map(i => i.url),
  ].map(safeUrl).filter((url): url is string => !!url && !/\.mp4(?:[?#]|$)/i.test(url));
  const thumbnail = thumbnails[0];
  const alternate = thumbnails.find(url => url !== thumbnail);
  const video = items.filter(i => i.type === "video" && i.mediaStatus !== "unavailable")
    .map(i => safeUrl(i.url)).find(Boolean);
  const product = String(post.mediaProductType ?? "").toUpperCase();
  const media = String(post.mediaType ?? "").toLowerCase();

  let format = ["video", "image", "carousel", "text"].includes(media)
    ? media : null;

  if (config.platform === "instagram" || config.platform === "facebook") {
    if (product === "STORY") format = "story";
    else if (product === "REELS") format = "reel";
  }

  const metadata: Obj = {};

  if (permalink) metadata.permalink = permalink;
  if (thumbnail) metadata.thumbnailUrl = thumbnail;
  if (alternate) metadata.thumbnailAlternate = alternate;
  if (video) metadata.previewUrl = video;
  if (format) metadata.contentType = format;
  if (product) metadata.mediaProductType = product;

  if (typeof post.content === "string" && post.content.trim()) {
    metadata.caption = post.content.slice(0, 20000);
  }

  return metadata;
}

export function normalizePosts(body: Obj, config: Obj, fetched: string): Obj {
  validateEnvelope(body);
  const publications: Obj[] = [], metrics: Obj[] = [], videos: string[] = [];
  const meta = object(body.meta);
  for (const row of body.data) {
    if (
      row.accountId !== config.zernioId || row.profileId !== config.profileId ||
      row.platform !== config.platform
    ) {
      throw new Error("account_identity_mismatch");
    }
    const id = row.platformPostId;

    // Facebook Stories use a bare native ID. Accept it only from an account-
    // and profile-matched v2 Story row. Bare feed IDs remain ambiguous.
    const story = config.platform === "facebook" && row.post?.mediaProductType === "STORY" &&
      typeof id === "string" && /^[0-9]+$/.test(id) && row.isOwner !== false;
    if (
      config.platform === "facebook" &&
      typeof id === "string" &&
      /^[0-9]+$/.test(id) &&
      row.isOwner == null && !story
    ) {
      continue;
    }

    if (
      typeof id !== "string" || !id || id.length > 200 ||
      (config.platform === "facebook" && !story && !id.startsWith(config.nativeId + "_"))
    ) {
      throw new Error("post_identity_mismatch");
    }
    if (row.isOwner === false) throw new Error("post_ownership_mismatch");
    if (row.isAd === true) continue;
    const post = object(row.post), asOf = timestamp(row.lastSyncedAt);
    publications.push({
      nativePostId: id,
      publishedAt: timestamp(row.publishedAt),
      format: post.mediaType ?? null,
      metadata: {
        ...postMetadata(post, row.platformPostUrl, config),
        ...(story ? { storyAccountId: row.accountId } : {}),
        provider: "zernio",
        zernioPostId: row.postId ?? null,
        externalPostId: row.externalPostId ?? null,
        nativeAccountId: config.nativeId,
        isOwner: row.isOwner ?? null,
        isAd: row.isAd ?? null,
        videoDurationSeconds: post.videoDurationSeconds ?? null,
      },
    });
    if (post.mediaType === "video") videos.push(id);
    // A queued refresh does not invalidate an existing provider-dated snapshot.
    const limited = config.platform === "instagram" && !asOf &&
      row.syncStatus === "unavailable" &&
      /not enough viewers for the media to show insights/i.test(String(row.syncError?.message));
    const pending = !asOf && row.syncStatus !== "unavailable";
    const opts = {
      namespace: "posts",
      nativePostId: id,
      sourceAsOf: asOf,
      basis: "cumulative",
      reportingDate: day(asOf ?? fetched),
      pending,
    };
    const values = object(row.metrics);
    for (const [name, value] of Object.entries({ views: null, ...values })) {
      const m = metric(name, asOf ? value : null, row, meta, fetched, opts);
      if (!asOf && !pending) {
        m.provenance.unavailableReason = limited ? "insufficient_viewers" : "provider_unavailable";
      }
      metrics.push(m);
    }
    const curve = object(row.breakdowns).retentionCurve;
    const available = !!asOf && curve != null && typeof curve === "object" &&
      Object.keys(curve).length > 0;
    if (
      available &&
      Object.values(curve).some((v) =>
        v !== null && (typeof v !== "number" || !Number.isFinite(v))
      )
    ) {
      throw new Error("invalid_retention_curve");
    }
    metrics.push({
      ...metric("retentionCurve", null, row, meta, fetched, opts),
      payload: available ? curve : null,
      availability: available ? "available" : "unavailable",
      unit: "provider_ratio",
      provenance: {
        ...provenance(
          meta,
          row,
          available ? null : pending ? "sync_pending" : "not_reported",
        ),
        axis: "provider_key",
        normalization: "none",
      },
    });
  }
  return { publications, metrics, videos };
}
export function normalizeInsights(
  body: Obj,
  config: Obj,
  fetched: string,
  from: string | null,
  to: string | null,
  nativePostId: string | null = null,
): Obj[] {
  validateEnvelope(body);
  const meta = object(body.meta);
  if (
    meta.accountId !== config.zernioId || meta.platform !== config.platform ||
    (meta.platformPostId ?? null) !== nativePostId
  ) throw new Error("account_identity_mismatch");
  if (body.pagination.hasMore) {
    throw new Error("unexpected_insights_pagination");
  }
  const periodFrom = meta.fromDate ?? from, periodTo = meta.toDate ?? to;
  if (meta.groupBy === "retention") {
    const payload = body.data.map((r: Obj) => ({
      axis: r.breakdown,
      position: r.dimension,
      metrics: Object.fromEntries(
        Object.entries(object(r.metrics)).map(([k, v]) => [k, numeric(v)]),
      ),
    }));
    const available = payload.length > 0 && meta.syncPending !== true;
    return [{
      ...metric("retentionCurve", null, {}, meta, fetched, {
        namespace: "insights",
        nativePostId,
        basis: periodFrom && periodTo ? "period" : "cumulative",
        reportingDate: periodTo ?? day(fetched),
        periodFrom,
        periodTo,
      }),
      payload: available ? payload : null,
      availability: available ? "available" : "unavailable",
      unit: "provider_raw",
      provenance: {
        ...provenance(
          meta,
          {},
          available ? null : meta.syncPending ? "sync_pending" : "not_reported",
        ),
        units: meta.units ?? {},
        unavailableMetrics: (meta.unavailableMetrics ?? []).map((u: Obj) => ({
          metric: u.metric,
          reason: u.reason,
        })),
        normalization: "none",
      },
    }];
  }
  const metrics: Obj[] = [];
  for (const row of body.data) {
    const names = new Set([
      ...Object.keys(object(row.metrics)),
      ...(meta.unavailableMetrics ?? []).map((u: Obj) => u.metric),
    ]);
    for (const name of names) {
      const snapshot = snapshots.has(name),
        daily = meta.granularity === "day" && !snapshot;
      const start = snapshot ? null : daily ? row.date : periodFrom;
      const end = snapshot ? null : daily ? row.date : periodTo;
      if (!snapshot && (!start || !end)) {
        throw new Error("unknown_reporting_window");
      }
      metrics.push(metric(name, object(row.metrics)[name], row, meta, fetched, {
        namespace: "insights",
        nativePostId,
        sourceAsOf: timestamp(row.lastSyncedAt ?? meta.lastSyncedAt),
        basis: snapshot ? "snapshot" : daily ? "daily" : "period",
        periodFrom: start,
        periodTo: end,
        reportingDate: snapshot ? day(fetched) : end,
        dimension: row.dimension == null ? null : {
          breakdown: row.breakdown,
          dimension: row.dimension,
          dimensionId: row.dimensionId,
        },
      }));
    }
  }
  return metrics;
}


export function normalizeAccountMetrics(
  body: Obj, config: Obj, fetched: string,
  from: string, to: string, granularity: string
): Obj[] {
  validateEnvelope(body);
  const meta = object(body.meta);

  if (meta.entity !== "accounts" ||
      meta.granularity !== granularity ||
      meta.groupBy !== "account" ||
      meta.attribution !== "publish" ||
      meta.fromDate !== from || meta.toDate !== to) {
    throw new Error("invalid_account_metrics_window");
  }

  const result: Obj[] = [];
  const snapshotNames = new Set([
    "followers", "following", "mediaCount",
    "videoCount", "postsCount", "channelViews",
    "profileLikes", "monthlyViews", "tweetCount",
    "listedCount", "pinCount", "boardCount"
  ]);

  for (const row of body.data) {
    if (row.profileId !== config.profileId)
      throw new Error("profile_identity_mismatch");

    if (row.accountId !== config.zernioId) continue;

    if (row.platform !== config.platform)
      throw new Error("account_identity_mismatch");

    if (typeof row.date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        row.date < from || row.date > to)
      throw new Error("invalid_account_metrics_date");

    for (const [name, value] of Object.entries(object(row.metrics))) {
      const snapshot = snapshotNames.has(name);

      if (snapshot && granularity !== "day") continue;

      const start = granularity === "day" ? row.date : from;
      const end = granularity === "day" ? row.date : to;

      const m = metric(name, value, row, meta, fetched, {
        namespace: "accounts",
        basis: snapshot ? "snapshot" :
          granularity === "day" ? "daily" : "period",
        reportingDate: end,
        periodFrom: start,
        periodTo: end
      });

      m.unit = ["followersGrowthPercent", "engagementRate"].includes(name)
        ? "percent"
        : "count";
      m.provenance.providerReportingDate = row.date;
      m.provenance.granularity = granularity;
      m.provenance.attribution = "publish";
      result.push(m);
    }
  }
  return result;
}


export function normalizePublicationMetadata(body: Obj, config: Obj): Obj[] {
  if (!Array.isArray(body.posts)) {
    throw new Error("invalid_metadata_response");
  }

  const publications: Obj[] = [];

  for (const post of body.posts) {
    if (post.profileId !== config.profileId ||
        post.isAd === true ||
        post.status !== "published") continue;

    const matches = (Array.isArray(post.platforms) ? post.platforms : [])
      .filter((entry: Obj) =>
        entry.accountId === config.zernioId &&
        entry.platform === config.platform);

    if (matches.length !== 1) continue;

    const entry = matches[0];
    const id = entry.platformPostId;

    if (typeof id !== "string" || !id || id.length > 200 ||
        entry.isOwner === false) continue;

    if (config.platform === "facebook" &&
        !id.startsWith(config.nativeId + "_")) continue;

    const metadata = postMetadata(post, entry.platformPostUrl, config);
    const media = String(post.mediaType ?? "").toLowerCase();

    publications.push({
      nativePostId: id,
      publishedAt: timestamp(post.publishedAt),
      format: ["video","image","carousel","text"].includes(media)
        ? media : null,
      metadata
    });
  }

  return publications;
}
