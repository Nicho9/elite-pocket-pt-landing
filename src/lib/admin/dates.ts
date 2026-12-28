export function day(instant: string | number = Date.now()) {
  return new Date(new Date(instant).getTime() + 14400000).toISOString().slice(0, 10);
}
export const shift = (date: string, n: number) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export function validDay(date: string) {
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && shift(date, 0) === date;
}
export function bounds(period: string, d = day()) {
  const month = Number(d.slice(5, 7));
  const from = period === "Annual"
    ? d.slice(0, 4) + "-01-01"
    : period === "Quarterly"
    ? d.slice(0, 5) + String(1 + 3 * Math.floor((month - 1) / 3)).padStart(2, "0") + "-01"
    : period === "Monthly"
    ? d.slice(0, 7) + "-01"
    : period === "Weekly"
    ? shift(d, -((new Date(d).getUTCDay() + 6) % 7))
    : d;
  return { from, to: d };
}
export function displayTime(at?: string | null) {
  if (!at) return "Unavailable";
  return new Date(at).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dubai",
  });
}
