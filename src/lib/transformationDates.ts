// Calendar dates are interpreted in Dubai, independent of the browser timezone.
export const transformationLaunch = "2027-01-01";
export function addCalendarDays(date: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid calendar date");
  const value = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== date) throw new Error("Invalid calendar date");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function transformationWindow(now = new Date()) {
  const today = new Date(now.getTime() + 4 * 3600000).toISOString().slice(0, 10);
  return { min: today > transformationLaunch ? today : transformationLaunch, max: addCalendarDays(today, 14) };
}
export function transformationDates(start: string, now = new Date()) {
  const { min, max } = transformationWindow(now);
  const endExclusive = addCalendarDays(start, 42);
  if (start < min || start > max) throw new Error("Choose a start date within the available booking window");
  return { start, lastDay: addCalendarDays(start, 41), endExclusive };
}
