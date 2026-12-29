/** An organic publication is already reduced to one lifetime view measurement by the report. */
export type PostPublication = {
  id: string;
  account_id: string;
  asset_id: string;
  platform: string;
  published_at: string | null;
  post_id: string | null;
  reviewed_original_id?: string;
  format: string | null;
  caption: string | null;
  title: string | null;
  thumbnail_url: string | null;
  thumbnail_alternate?: string | null;
  preview_url?: string | null;
  view_reason?: string | null;
  duration_seconds: number | null;
  views: number | null;
  source_as_of: string | null;
  observed_at: string | null;
  stale: boolean | null;
};

export const platforms = ["instagram", "facebook", "youtube", "tiktok", "linkedin"] as const;
export type Platform = typeof platforms[number];
export const platformNames = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok", linkedin: "LinkedIn" };

export function sumViews(rows: PostPublication[]) {
  const values = rows.flatMap(row => row.views == null ? [] : [row.views]);
  return {
    views: values.length ? values.reduce((a, b) => a + b, 0) : null,
    partial: values.length < rows.length,
  };
}

const media = (row: PostPublication) => row.format === "reel" ? "video" : row.format;
const time = (row: PostPublication) => Date.parse(row.published_at ?? "");
const byDate = (a: PostPublication, b: PostPublication) =>
  (Number.isFinite(time(a)) ? time(a) : Infinity) - (Number.isFinite(time(b)) ? time(b) : Infinity) || a.id.localeCompare(b.id);

function words(row: PostPublication) {
  // YouTube often prepends a separate title to the same description.
  const text = (row.caption || "").trim();
  const body = row.platform === "youtube" ? text.replace(/^[^\n]+\r?\n\s*\n/, "") : text;
  return body.normalize("NFKC").toLowerCase().replace(/https?:\/\/\S+|[#@]\S+/gu, "")
    .replace(/[’']/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
}

function sameCaption(a: string[], b: string[], comparableVideo: boolean, hours: number) {
  const first = a.slice(0, 12).join(" ");
  const matchingLead = first.length >= 28 && a.length >= 5 && first === b.slice(0, 12).join(" ");
  if (matchingLead && (hours <= 36 || (comparableVideo && a.length >= 12 && b.length >= 12))) return true;
  // Delayed copies without matching runtimes need a much longer shared passage.
  // A differently edited video needs both a matching passage and runtime.
  const length = hours > 36 ? 24 : hours <= 2 ? 7 : 10;
  if ((!comparableVideo && !matchingLead) || Math.min(a.length,b.length) < length) return false;
  const text = " " + b.join(" ") + " ";
  return a.slice(0, 50).some((_, i) => i+length <= a.length && text.includes(" " + a.slice(i,i+length).join(" ") + " "));
}

type Candidate = { row: PostPublication; words: string[] };
function compatible(a: Candidate[], b: Candidate[]) {
  const rows = [...a, ...b].map(c => c.row);
  const format = media(rows[0]);
  if (!format || format === "story" || rows.some(r => media(r) !== format || !Number.isFinite(time(r)))) return false;
  if (new Set(rows.map(r => r.account_id)).size !== rows.length) return false;
  const dates = rows.map(time);
  const hours = (Math.max(...dates) - Math.min(...dates)) / 3600000;
  if (hours > 30 * 24) return false;
  const lengths = rows.flatMap(r => r.duration_seconds && r.duration_seconds > 0 ? [r.duration_seconds] : []);
  if (lengths.length > 1 && Math.max(...lengths) - Math.min(...lengths) > 1.5) return false;
  // Simultaneous Meta cross-posts sometimes have a short, identical caption.
  // Compare the entire original text, including links, numbers and punctuation.
  if (hours <= 30 / 3600 && rows.length === 2 &&
    rows.map(r => r.platform).sort().join() === "facebook,instagram" &&
    a[0].words.length >= 3 && rows[0].caption?.trim() === rows[1].caption?.trim()) return true;
  return a.some(x => b.some(y => sameCaption(x.words, y.words, format === "video" && !!x.row.duration_seconds && !!y.row.duration_seconds, hours)));
}

function displayTitle(rows: PostPublication[]) {
  const editorial = rows.find(r => r.title?.trim())?.title;
  const youtube = rows.find(r => r.platform === "youtube")?.caption?.split("\n")[0].trim();
  const caption = rows.find(r => r.caption?.trim() && r.platform !== "youtube")?.caption;
  const line = editorial || (youtube && !/^\d+ \w+ \d{4}$/.test(youtube) ? youtube : caption?.trim().split("\n")[0] || youtube);
  if (!line) {
    const platform = platformNames[rows[0].platform as Platform] ?? rows[0].platform;
    return platform + " " + (media(rows[0]) || "post");
  }
  return line.length > 100 ? line.slice(0, 97).replace(/\s+\S*$/, "") + "…" : line;
}

function tile(group: Candidate[], inferred: boolean) {
  const rows = group.map(c => c.row).sort(byDate);
  return {
    id: rows[0].id, rows, inferred, title: displayTitle(rows), published: rows[0].published_at,
    format: media(rows[0]), ...sumViews(rows),
    breakdown: platforms.map(platform => {
      const copies = rows.filter(r => r.platform === platform);
      return { platform, copies, ...sumViews(copies) };
    }),
  };
}

export type OriginalPost = ReturnType<typeof tile>;

export function originalPosts(publications: PostPublication[]) {
  // First join explicit links, including bridges between a shared asset and a
  // provider post. Key by publication ID so a repeated row cannot inflate views.
  const links = new Map<string, Candidate[]>();
  const unique = [...new Map(publications.map(r => [r.id, r])).values()].sort(byDate);
  function keys(r: PostPublication) {
    const result = ["asset:" + r.asset_id, "publication:" + r.id];
    if (r.post_id) result.push("post:" + r.post_id);
    if (r.reviewed_original_id) result.push("publication:" + r.reviewed_original_id);
    return result;
  }
  for (const row of unique) {
    const groups = new Set(keys(row).flatMap(k => links.has(k) ? [links.get(k)!] : []));
    const combined = [...groups].flat().concat({ row, words: words(row) });
    for (const entry of combined) for (const key of keys(entry.row)) links.set(key,combined);
  }
  // Compare only nearby groups. Never infer identity from time or title alone.
  const grouped: Candidate[][] = [];
  const inferred = new Set<Candidate[]>();
  let start = 0;
  for (const group of new Set(links.values())) {
    group.sort((a, b) => byDate(a.row,b.row));
    while (start < grouped.length && time(group[0].row) - time(grouped[start][0].row) > 30 * 86400000) start++;
    const matches = grouped.slice(start).filter(previous => compatible(previous, group));
    if (matches.length === 1) {
      matches[0].push(...group);
      inferred.add(matches[0]);
    } else grouped.push(group);
  }
  return grouped.map(group => tile(group, inferred.has(group))).sort((a,b) => (Date.parse(b.published ?? "") || 0) - (Date.parse(a.published ?? "") || 0));
}
