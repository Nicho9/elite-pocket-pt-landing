import type { Metadata } from "next";
import PublicHeader from "../_components/PublicHeader";

export const metadata: Metadata = {
  title: "App Tutorials | Elite Pocket PT",
  description:
    "Learn how to use the Elite Pocket PT app with step-by-step video demonstrations from Coach Mike.",
  alternates: {
    canonical: "https://www.elitepocketpt.com/how-to",
  },
};

const tutorials: {
  title: string;
  video?: string;
}[] = [
  { title: "Getting started with Elite Pocket PT" },
  { title: "How to log a meal" },
  { title: "How to generate a meal plan" },
  { title: "Understanding your Live Nutrition Score" },
  { title: "How to create a training programme" },
  { title: "How to log a workout" },
  { title: "How to log an external workout" },
  { title: "How to connect your fitness watch or tracker" },
  { title: "Understanding Elite Health" },
  { title: "How to generate and do a mobility workout" },
  { title: "How to generate and do a Core & Stability workout" },
  { title: "How to use Coach Mike" },
  { title: "How to track your progress" },
  { title: "How to post in the community" },
];

export default function AppTutorialsPage() {
  return (
    <>
      <PublicHeader active="App Tutorials" />

      <main className="min-h-screen bg-[#F5F7FB] pt-[72px] text-[#111827]">
        <section className="bg-gradient-to-br from-white to-[#EEF4FF] px-5 py-5">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-5">
            <div className="min-w-0">
              <h1 className="text-3xl font-bold tracking-tight text-[#0B1220] sm:text-5xl">
                App Tutorials
              </h1>
              <p className="mt-2 max-w-2xl text-base leading-6 text-[#374151]">
                Learn how to use Elite Pocket PT with step-by-step video demonstrations from Coach Mike.
              </p>
            </div>
            <img
              src="/app-tutorials-logo.png"
              alt="Elite Pocket PT"
              className="w-24 shrink-0 object-contain sm:w-40"
            />
          </div>
        </section>

        <section className="mx-auto max-w-5xl space-y-2 px-5 py-3">
          {tutorials.map((tutorial, index) => (
            <details
              key={tutorial.title}
              className="group overflow-hidden rounded-xl border border-[#E5E7EB] bg-white"
            >
              <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 font-semibold hover:bg-[#F8FAFC] [&::-webkit-details-marker]:hidden">
                <span className="w-7 shrink-0 text-sm font-bold text-[#1157D8]">
                  {String(index + 1).padStart(2, "0")}
                </span>

                <span className="flex-1">
                  {tutorial.title}
                </span>

                <span
                  aria-hidden="true"
                  className="shrink-0 text-xl text-[#1157D8] transition-transform group-open:rotate-180"
                >
                  ⌄
                </span>
              </summary>

              <div className="border-t border-[#E5E7EB] p-5">
                {tutorial.video ? (
                  <video
                    controls
                    playsInline
                    preload="none"
                    className="aspect-video w-full rounded-lg bg-black object-contain"
                    src={tutorial.video}
                    aria-label={tutorial.title}
                  />
                ) : (
                  <p className="text-sm text-[#6B7280]">
                    Video coming soon.
                  </p>
                )}
              </div>
            </details>
          ))}
        </section>
      </main>
    </>
  );
}
