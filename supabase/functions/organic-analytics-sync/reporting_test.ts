import { normalizePosts, type Obj } from "./normalize.ts";
import { collectInterval, Provider } from "./worker.ts";

const now = "2026-12-29T09:30:00Z";
const account = {
  platform: "instagram",
  zernioId: "test",
  profileId: "p",
  nativeId: "page",
  backfillDays: 365,
  windowDays: 30,
  pageSize: 50,
  overlapDays: 7,
  historyRefreshDays: 7,
};
const row = {
  platform: "instagram",
  accountId: "test",
  profileId: "p",
  platformPostId: "123",
  publishedAt: now,
  post: {
    mediaProductType: "STORY",
    mediaType: "video",
    content: "Test",
    thumbnailUrl: "https://example.org/cover",
    mediaItems: [{
      type: "video",
      thumbnail: "https://example.org/alt",
      url: "https://example.org/v.mp4",
    }],
  },
  lastSyncedAt: null,
  syncStatus: "unavailable",
  syncError: {
    message: "(#10) Not enough viewers for the media to show insights",
  },
  metrics: { views: 0 },
};
const body = (r: Obj) => ({ data: [r], pagination: { hasMore: false } });
function assert(ok: unknown) {
  if (!ok) throw new Error("organic reporting regression");
}

Deno.test("Meta viewer threshold is local to a publication, other errors still require repair", async () => {
  for (const message of [row.syncError.message, "unknown error"]) {
    const provider = new Provider(
      "fixture",
      async () => Response.json(body({ ...row, syncError: { message } })),
    );
    let saved: Obj = {};
    const result = await collectInterval(
      async (name, args = {}) => {
        if (name === "organic_sync_commit_v1") saved = args;
        else if (name === "organic_sync_finish_batch_v2") return ["run"];
        else throw new Error(name);
      },
      provider,
      [{
        account: "test",
        runId: "run",
        leaseToken: "lease",
        batchSeq: 0,
        configuration: account,
        checkpoint: {
          work: {
            stage: "recent",
            phase: 1,
            slot: now,
            repair: true,
            coverage: { insights: "complete" },
          },
        },
      }],
      () => now,
    );
    assert(
      (result.results[0].status === "completed") ===
        (message === row.syncError.message),
    );
    assert(saved.p_metrics[0].value === null);
    const m = saved.p_publications[0].metadata;
    assert(
      m.caption === "Test" && m.contentType === "story" &&
        m.previewUrl.endsWith(".mp4"),
    );
    assert(
      m.thumbnailUrl.endsWith("/cover") &&
        m.thumbnailAlternate.endsWith("/alt"),
    );
  }
});
Deno.test("Facebook Story ownership and zero are preserved, ambiguous feed IDs stay excluded", () => {
  const a = { ...account, platform: "facebook" };
  const fb = {
    ...row,
    platform: a.platform,
    syncError: null,
    syncStatus: "synced",
    lastSyncedAt: now,
  };
  const result = normalizePosts(body(fb), a, now);
  assert(
    result.publications[0].metadata.storyAccountId === a.zernioId &&
      result.metrics[0].value === 0,
  );
  assert(
    normalizePosts(body({ ...fb, post: {} }), a, now).publications.length === 0,
  );
  let rejected = false;
  try {
    normalizePosts(body({ ...fb, accountId: "other" }), a, now);
  } catch {
    rejected = true;
  }
  assert(rejected);
});
