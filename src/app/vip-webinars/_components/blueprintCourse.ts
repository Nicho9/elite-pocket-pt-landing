// Match the published curriculum by immutable IDs. Quiz answers and media stay server-owned.
export const lessons = [
  {
    id: "564ee7d2-3e0b-416c-b60c-1676238365fe",
    title: "What happens after training?",
    label: "Recovery essentials", duration: "2:04",
    summary: "Training gives your body a reason to adapt. Protein supplies building blocks for repair, carbohydrate replaces fuel and fluids help restore what you lost through sweat.",
    action: "Think back to your last session. Which of those three needs was greatest?",
  },
  {
    id: "57a7a39f-13a3-4cc5-a0cc-1d21f68e12ea",
    title: "How soon should you eat?",
    label: "Timing your meal", duration: "2:16",
    summary: "A protein-rich meal before training gives you more flexibility afterwards. If you trained fasted, aim to eat sooner. After a hot, sweaty run, consider fluid and sodium losses too.",
    action: "Check when you last ate, how hard you worked and when you train again.",
  },
  {
    id: "4b0373cd-000f-4475-9615-3ed3b2b34170",
    title: "How much protein do you need?",
    label: "Protein for repair", duration: "1:34",
    summary: "For many healthy adults, 0.25–0.40 g of high-quality protein per kilogram of body weight is a useful starting range for a meal. Your total daily intake matters too.",
    action: "At 80 kg that’s 20–32 g for one meal. This range is a guide, not an upper limit.",
  },
  {
    id: "a9a7d6b0-7a57-4709-9efd-67bfa452894e",
    title: "When does refuelling become urgent?",
    label: "Carbohydrate & fuel", duration: "1:19",
    summary: "If a tough session depleted your glycogen and you train hard again in a few hours, rapid refuelling may call for 1.0–1.2 g of carbohydrate per kilogram per hour during early recovery.",
    action: "With a day or two to recover, spread carbohydrate across regular meals to meet your daily needs.",
  },
  {
    id: "d6f07b18-b50f-46b1-9822-45436c5eeaa4",
    title: "Where does fat fit in?",
    label: "Building your meal", duration: "1:48",
    summary: "A high-fat meal can slow stomach emptying. If you need to refuel quickly, a lower-fat meal may feel more comfortable. Fat still plays an essential role in your diet.",
    action: "Training again in three hours? Try rice and lean chicken. Resting tomorrow? Add olive oil or avocado if you like.",
  },
  {
    id: "00805478-28a2-4fc3-9e97-08fbe62cdf10",
    title: "Build your recovery plan", label: "Your calculator", duration: "1:18",
  },
  {
    id: "33b4fdd3-ec70-4c67-9e52-fba704bce6a2",
    title: "How to work with us", label: "How to work with us", duration: "1:22",
  },
] as const;

export const matchesBlueprint = (ids: string[]) =>
  ids.length === lessons.length && lessons.every((lesson, index) => ids[index] === lesson.id);

export function resumeLesson(completed: string[], hash: string) {
  const next = lessons.findIndex(lesson => !completed.includes(lesson.id));
  const last = next === -1 ? lessons.length - 1 : next;
  const requested = lessons.findIndex(lesson => hash === "#lesson-" + lesson.id);
  return requested >= 0 && requested <= last ? requested : last;
}

// Consolidate repeated timing, protein, refuelling and fat prompts. Retire the
// sales quiz. New author questions pass through without positional filtering.
const redundant = new Set([
  "0df66185-afbe-4326-86a9-dc5767b081f3", "24d00cd3-b26a-43f5-b007-a7ea2d9ffa00",
  "b3e3bcf6-ed03-4382-bdb1-b49373e382bf", "a1b409f1-3309-4bd1-8400-06375a67d891",
  "b5a06a80-d7dc-4cfa-a641-0bf86b198d7d", "b3c9ad91-0b55-4cb1-ab18-987230ae8a2c",
  "8913ac62-7c35-43ba-a408-3f65fd34357d",
  "5588ea0b-af59-4442-97c9-f4322857a946", "2dae0703-b4bc-4dfa-b07a-dedfb1428f63",
  "5f57e464-216c-409a-815b-1a9eb07e7c64",
]);
export const keepQuestion = (id: string) => !redundant.has(id);

export const posters: Record<string, string> = {
  "c8d2b1dd-9b26-4d04-99ba-f7eb5ce61eb1": "EPP_Masterclass_Video01_thumbnail_PROPOSED.png",
  "6cfd1616-d24f-4e1a-9627-a357935a50b6": "EPP_Masterclass_Video03_thumbnail_PROPOSED.png",
  "332888a1-4db4-4a39-99d2-9e05bc09e002": "EPP_Masterclass_Video04_thumbnail_PROPOSED.png",
  "60fb6ee0-b4e9-4368-a784-f3696eacf8bb": "EPP_Masterclass_Video05_thumbnail_PROPOSED.png",
  "919d71f6-7143-4d75-b10f-f4ff3f30f5f4": "Video06_Thumbnail.jpg",
  "216803af-c70a-4457-984b-6dc6848502be": "Video-07-Thumbnail.jpg",
};
