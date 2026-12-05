import type { SupabaseClient } from "@supabase/supabase-js";
import { fromWebinarRows, POST_WORKOUT_SLUG } from "./webinarEditorModel";

type Row = Record<string, unknown>;
export async function loadEditorSource(client: SupabaseClient, id: string, signal: AbortSignal, request: typeof fetch = fetch) {
  const result = await client.from("vip_webinars").select("*").eq("id", id).eq("is_published", true).abortSignal(signal).single();
  signal.throwIfAborted();
  if (result.error || !result.data) throw new Error("This webinar could not be read. Only the existing accessible, published catalogue is available in this phase.");
  const webinar = result.data as Row;
  if (webinar.slug === POST_WORKOUT_SLUG) {
    // Preserve the Blueprint's independent registration/subscriber checks.
    const { data, error } = await client.auth.getSession();
    if (error) throw new Error("Your session could not be checked. Please try again.");
    const response = await request("/api/post-workout-webinar", { signal, cache: "no-store", credentials: "same-origin", headers: data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {} });
    if (!response.ok) throw new Error("The Blueprint is protected. Its existing learner access must be verified before content can be previewed; no access rules have been bypassed.");
    const payload = await response.json();
    if (payload.webinar?.id !== id || payload.webinar?.slug !== POST_WORKOUT_SLUG || payload.webinar?.is_published !== true || !Array.isArray(payload.sections) || !Array.isArray(payload.contentBlocks) || !Array.isArray(payload.quizQuestions)) throw new Error("The protected webinar response could not be verified.");
    return fromWebinarRows(webinar, payload.sections, payload.contentBlocks, payload.quizQuestions);
  }
  async function read(table: string, column: string, values: string[]) {
    if (!values.length) return [];
    const rows: Row[] = [];
    for (let offset = 0; ; offset += 500) {
      signal.throwIfAborted();
      const { data, error } = await client.from(table).select("*").in(column, values).order("id").range(offset, offset + 499).abortSignal(signal);
      if (error) throw new Error("Some webinar content could not be read. Nothing has been replaced or saved.");
      rows.push(...(data || []));
      if (!data || data.length < 500) return rows;
    }
  }
  const sections = await read("vip_webinar_sections", "webinar_id", [id]);
  const ids = sections.map((s) => String(s.id));
  const [blocks, questions] = await Promise.all([read("vip_webinar_section_content", "section_id", ids), read("vip_webinar_quiz_questions", "section_id", ids)]);
  signal.throwIfAborted();
  return fromWebinarRows(webinar, sections, blocks, questions);
}
