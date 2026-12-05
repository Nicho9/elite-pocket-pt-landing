import type { ReportSnapshot } from "./reportTypes";
import { display } from "./science";

/** Presentation only: never round the inputs used for calculation or chart coordinates. */
export const reportLogoPath = "/elite-pocket-pt-hero-overlay-cropped.png";
export const massLabel = (kg: number | null | undefined) => kg == null ? "Unavailable" : `${display(kg, 1)} kg`;
export const minutesLabel = (seconds: number | null) => seconds == null || !Number.isFinite(seconds) || seconds < 0 ? "Unavailable" : `${display(seconds / 60, Number.isInteger(seconds / 60) ? 0 : 1)} min`;
export function metabolicComparisonChart(report: ReportSnapshot) {
  const labels: Record<string, [string, string]> = {
    mifflin: ["Mifflin-St Jeor", "Predicted REE"],
    harris: ["Revised Harris-Benedict", "Predicted REE"],
    cunningham: ["Cunningham", "BMR estimate using estimated FFM"],
  };
  const rows = [
    { label: "Calibre", kind: "RMR estimate", value: report.rmr.value, measured: true },
    ...report.comparisons.map(c => ({ label: labels[c.name]?.[0] ?? c.name, kind: labels[c.name]?.[1] ?? "Prediction", value: c.value, measured: false })),
  ].map(row => ({ ...row, value: row.value !== null && Number.isFinite(row.value) && row.value >= 0 ? row.value : null }));
  const maximum = Math.max(500, Math.ceil(Math.max(0, ...rows.map(row => row.value ?? 0)) / 500) * 500);
  return { minimum: 0, maximum, ticks: Array.from({ length: maximum / 500 + 1 }, (_, i) => i * 500), rows: rows.map(row => ({ ...row, fraction: row.value === null ? null : row.value / maximum })) };
}
/** RER reference position only. Out-of-range results remain labelled, never clamped. */
export function rerReference(value: number | null) {
  return { minimum: 0.7, maximum: 1, ticks: [0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1], fraction: value !== null && Number.isFinite(value) && value >= 0.7 && value <= 1 ? (value - 0.7) / 0.3 : null, label: value !== null && Number.isFinite(value) ? display(value, 2) : "Unavailable" };
}
