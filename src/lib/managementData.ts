import type { SupabaseClient } from "@supabase/supabase-js";

export type ManagementWebinar = Record<string, unknown>;

// Page through existing readable sources; never silently truncate at the API cap.
async function readRows(
  client: SupabaseClient,
  source: "vip_webinars",
  columns: string,
  filter: [string, string | boolean],
  signal: AbortSignal,
) {
  const rows: Record<string, unknown>[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    signal.throwIfAborted();
    const { data, error } = await client.from(source).select(columns)
      .eq(filter[0], filter[1]).order("id", { ascending: true })
      .range(offset, offset + pageSize - 1).abortSignal(signal);
    signal.throwIfAborted();
    if (error) throw new Error("Management data could not be loaded. Please try again.");
    const page = (data || []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export function loadManagementWebinars(client: SupabaseClient, signal: AbortSignal): Promise<ManagementWebinar[]> {
  // Match the public production catalogue. No unpublished-preview exception.
  return readRows(client, "vip_webinars", "*", ["is_published", true], signal);
}

export function managementText(record: ManagementWebinar, keys: string[]): string {
  for (const key of keys) {
    if (typeof record[key] === "string" && record[key].trim()) return record[key].trim();
  }
  return "";
}

export function managementDate(value: string | null): string {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

