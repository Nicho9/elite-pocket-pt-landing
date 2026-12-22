import { displayRevision, offers } from "../commercialOffers";
export const routes = { apply: "/vip-coaching/apply", wait: "/vip-coaching/waitlist" };
export type Counts = { occupied: number; reserved: number; enabled: boolean; reconciled: boolean };
export function projectCounts(counts: Counts, now = Date.now()) {
  const { occupied, reserved, enabled, reconciled } = counts;
  const available = offers.vip.capacity - occupied - reserved;
  if (
    reconciled !== true || typeof enabled !== "boolean" || !Number.isInteger(occupied) ||
    !Number.isInteger(reserved) || occupied < 0 || reserved < 0 || available < 0
  ) return null;
  const state = !enabled ? "closed" : available === 0 ? "full" : "open";
  return {
    state,
    available,
    capacity: offers.vip.capacity,
    vip: {
      occupied,
      reserved,
      reconciled,
      applicationsOpen: state === "open",
      waitingListOpen: state === "full",
      revision: displayRevision,
      verifiedAt: now,
      expiresAt: now + 30000,
    },
  };
}
export type Snapshot = NonNullable<ReturnType<typeof projectCounts>>;
export function validSnapshot(s: Snapshot | null, now = Date.now()): s is Snapshot {
  if (
    !s?.vip || s.vip.revision !== displayRevision || !Number.isFinite(s.vip.verifiedAt) ||
    !Number.isFinite(s.vip.expiresAt) || s.vip.verifiedAt > now || s.vip.expiresAt <= now ||
    s.vip.expiresAt - s.vip.verifiedAt > 30000
  ) return false;
  const expected = projectCounts({ ...s.vip, enabled: s.state !== "closed" });
  return !!expected && expected.state === s.state && expected.capacity === s.capacity &&
    expected.available === s.available &&
    expected.vip.applicationsOpen === s.vip.applicationsOpen &&
    expected.vip.waitingListOpen === s.vip.waitingListOpen;
}
export const questions = [
  ["goals", "What are your main fitness and nutrition goals?"],
  ["routine", "How long have you trained, and what does a typical week look like?"],
  ["challenges", "What gets in the way of your progress?"],
  ["reason", "Why would you like individual coaching now?"],
  ["expectations", "What would you like Coach Mike to help you with?"],
] as const;
