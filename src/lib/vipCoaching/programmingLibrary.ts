import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "./server";
import type { LibraryExercise } from "./training";
const columns = "id,name,display_name,load_prescription_type,exercise_family,movement_pattern,bilateral_unilateral,instructions,video_url,thumbnail_url";
/** Ordinary VIP searches never expand FL configurations or Fat Loss bindings. */
export async function searchProgrammingLibrary(db: SupabaseClient, query: string): Promise<LibraryExercise[]> {
  const term = query.normalize("NFKC").replace(/[^\p{L}\p{N} -]/gu, " ").replace(/\s+/g, " ").trim();
  if (term.length < 2) throw new HttpError(400, "Enter at least two letters or numbers.");
  const { data, error } = await db.from("Exercise").select(columns).eq("is_active", true).or(`name.ilike.%${term}%,display_name.ilike.%${term}%`).order("name").order("id").limit(40);
  if (error || !Array.isArray(data)) throw new HttpError(503, "The exercise library is temporarily unavailable. Your draft is kept.");
  return data as LibraryExercise[];
}
/** Load a bounded catalogue once per preview. Matching cannot miss duplicate names through a search limit. */
export async function programmingLibrary(db: SupabaseClient): Promise<LibraryExercise[]> {
  const items: LibraryExercise[] = [];
  for (let start = 0; start < 10000; start += 500) {
    const { data, error } = await db.from("Exercise").select(columns).eq("is_active", true).order("id").range(start, start + 499);
    if (error || !Array.isArray(data)) throw new HttpError(503, "The exercise library is temporarily unavailable. Your draft is kept.");
    items.push(...data as LibraryExercise[]);
    if (data.length < 500) return items;
  }
  throw new HttpError(503, "The exercise library exceeds the preview limit. Use the manual editor.");
}
