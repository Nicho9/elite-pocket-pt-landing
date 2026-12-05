import { commercialCounts, type CommercialReport, type CommercialRow } from "./subscriptionCommercialReporting";

const pageSize = 500;
const lineagePattern = /^[a-f0-9]{64}$/;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type ObjectValue = Record<string, unknown>;
type LedgerRow = CommercialRow & { periodEnd: number };

function object(value: unknown): ObjectValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid commercial contract");
  return value as ObjectValue;
}

function timestamp(value: unknown): number {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value) ||
      !Number.isFinite(Date.parse(value))) throw new Error("Invalid commercial timestamp");
  return Date.parse(value);
}

/** Read-only ledger contract v1. No provider calls, access writes or browser-selected RPCs. */
export async function loadCommercialReport(
  readPage: (after: string, limit: number) => Promise<unknown>,
): Promise<CommercialReport> {
  const rows: LedgerRow[] = [];
  let after = "";
  let asOf = 0;
  for (;;) {
    const page = object(await readPage(after, pageSize));
    const snapshot = timestamp(page.snapshot_at);
    if (page.schema_version !== 1 || page.environment !== "Production" ||
        page.access_authority !== false || !Array.isArray(page.rows) ||
        page.rows.length > pageSize || snapshot < asOf) throw new Error("Invalid commercial page");
    asOf = snapshot;
    let last = after;
    for (const input of page.rows) {
      const row = object(input);
      if (row.schema_version !== 1 || row.verification !== "verified" ||
          row.environment !== "Production" || typeof row.provider !== "string" || !["apple", "google", "stripe"].includes(row.provider) ||
          typeof row.lineage_key !== "string" || !lineagePattern.test(row.lineage_key) || row.lineage_key <= last ||
          typeof row.user_id !== "string" || !uuidPattern.test(row.user_id) ||
          typeof row.kind !== "string" || !["introductory_trial", "free_voucher", "discounted", "full_price", "unknown"].includes(row.kind) ||
          typeof row.payment_status !== "string" || !["paid", "free", "unknown"].includes(row.payment_status) ||
          typeof row.provider_access_active !== "boolean" || typeof row.paying !== "boolean" ||
          typeof row.paying_at_read !== "boolean" || typeof row.transaction_refunded !== "boolean") {
        throw new Error("Invalid commercial row");
      }
      const periodEnd = timestamp(row.period_end);
      if (row.paying_at_read && (!row.paying || !row.provider_access_active || row.transaction_refunded ||
          row.payment_status !== "paid" || !["discounted", "full_price"].includes(String(row.kind)) || periodEnd <= snapshot)) {
        throw new Error("Inconsistent commercial payment");
      }
      // Expose only the dashboard fields, never transaction IDs, facts or raw provider evidence.
      rows.push({
        user_id: row.user_id,
        provider: row.provider as CommercialRow["provider"],
        kind: row.kind as CommercialRow["kind"],
        payment_status: row.payment_status as CommercialRow["payment_status"],
        environment: "Production",
        active_period: row.provider_access_active && periodEnd > snapshot,
        paying: row.paying_at_read,
        periodEnd,
      });
      last = row.lineage_key;
    }
    if (page.next_cursor === null) {
      if (page.rows.length === pageSize) throw new Error("Missing commercial continuation");
      break;
    }
    // Reject truncation, replay and non-progressing cursors instead of returning partial counts.
    if (page.rows.length !== pageSize || page.next_cursor !== last || last <= after) {
      throw new Error("Invalid commercial pagination");
    }
    after = last;
  }
  const output = rows.map(({ periodEnd, ...row }) => ({
    ...row,
    active_period: row.active_period && periodEnd > asOf,
    paying: row.paying && periodEnd > asOf,
  }));
  return {
    schema_version: 1, environment: "Production", scope: "apple_google_stripe",
    as_of: new Date(asOf).toISOString(), rows: output, counts: commercialCounts(output),
  };
}
