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
const legacyQuestions = [
  ["goals", "What are your main fitness and nutrition goals?"],
  ["routine", "How long have you trained, and what does a typical week look like?"],
  ["challenges", "What gets in the way of your progress?"],
  ["reason", "Why would you like individual coaching now?"],
  ["expectations", "What would you like Coach Mike to help you with?"],
] as const;

const importance = ["Not important at all", "Extremely important"] as const;
const priority = ["Not a priority", "Highest priority"] as const;
const knowledge = ["Very limited knowledge", "Advanced knowledge"] as const;

export const ratings = [
  ["appearance", "How important is the way you look?", importance, "goals"],
  ["performance", "How important is the way you move and perform physically?", importance, "goals"],
  ["trainingPriority", "How much of a priority is training in your life?", priority, "routine"],
  ["nutritionPriority", "How much of a priority is nutrition in your life?", priority, "routine"],
  ["trainingKnowledge", "How would you rate your current knowledge of training?", knowledge, "expectations"],
  ["nutritionKnowledge", "How would you rate your current knowledge of nutrition?", knowledge, "expectations"],
  ["commitment", "How committed are you to improving your health and fitness over the next 12 months?", ["Not committed at all", "Fully committed"], "expectations"],
] as const;
export const written = [
  ["experience", "Tell me about your previous training and nutrition experience, including what has and hasn't worked for you.", "challenges"],
  ["health", "Do you have any current or previous injuries, health considerations or physical limitations that I should be aware of?", "health"],
  ["motivation", "Why are you looking for individual coaching now, and what would achieving your goals mean to you personally?", "reason"],
] as const;

// Keep the five existing JSON answer groups. The form revision is independent
// of the service protocol, so previously submitted answers retain their labels.
export function reviewAnswers(answers: Record<string, unknown>) {
  if (answers.questionnaire !== 2) {
    return legacyQuestions.map(([key, question]) => ({ key, question, value: String(answers[key] ?? "") }));
  }
  return [
    ...ratings.map(([key, question, , group]) => ({
      key, question, value: String((answers[group] as Record<string, number>)[key]) + " / 10",
    })),
    ...written.map(([key, question, group]) => ({
      key, question, value: String(answers[group] ?? "Skipped"),
    })),
  ];
}
