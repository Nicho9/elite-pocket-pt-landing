import { shift, validDay } from "./dates";

// The ECB quotes units per EUR. Only the public dataset is requested, never a customer or a sale date.
export const ecbURL = "https://data-api.ecb.europa.eu/service/data/EXR/D.USD+GBP.EUR.SP00.A?startPeriod=2025-01-01&format=csvdata";
export type References = Record<string, { USD?: string; GBP?: string }>;

export function readReferences(csv: string): References {
  const dates: References = {};
  for (const row of csv.split("\n")) {
    // Fields after OBS_STATUS include quoted descriptions with commas. Ignore them.
    const [key, frequency, unit, base, type, suffix, date, value, status] = row.split(",", 9);
    if ((unit !== "USD" && unit !== "GBP") || key !== "EXR.D." + unit + ".EUR.SP00.A" ||
      frequency !== "D" || base !== "EUR" || type !== "SP00" || suffix !== "A" ||
      status !== "A" || !validDay(date) || !/^\d{1,3}(?:\.\d{1,10})?$/.test(value) || Number(value) <= 0) continue;
    const record = dates[date] ??= {};
    if (record[unit] !== undefined && record[unit] !== value) return {};
    record[unit] = value;
  }
  return dates;
}

export type Quote = { numerator: bigint; denominator: bigint; source: string };
const peg = BigInt(36725), scale = BigInt(10000);

// CBUAE USD reference midpoint, not a payout rate. Retain exact ratios until the final rounding.
export function referenceQuote(dates: References, currency: string, target: string, date: string): Quote | null {
  if (!["AED", "USD"].includes(target) || !validDay(date)) return null;
  const source = "Indicative · CBUAE USD/AED 3.6725";
  if (currency === "AED" && target === "USD") return { numerator: scale, denominator: peg, source };
  if (currency === "USD" && target === "AED") return { numerator: peg, denominator: scale, source };
  if (!["EUR", "GBP"].includes(currency)) return null;
  const scaled = (n: string) => BigInt(n.split(".")[0] + (n.split(".")[1] || "").padEnd(10, "0"));
  for (let lag = 0; lag <= 7; lag++) {
    const at = shift(date, -lag), row = dates[at];
    if (!row?.USD || (currency === "GBP" && !row.GBP)) continue;
    const gbp = currency === "GBP" ? row.GBP! : "1";
    return {
      numerator: scaled(row.USD) * (target === "AED" ? peg : scale),
      denominator: scaled(gbp) * scale,
      source: "Indicative · ECB " + at + " · EUR/USD " + row.USD +
        (currency === "GBP" ? " · EUR/GBP " + gbp : "") + (target === "AED" ? " · CBUAE USD/AED 3.6725" : ""),
    };
  }
  return null;
}
