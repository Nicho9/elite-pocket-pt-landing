import Image from "next/image";
import TutorialSection, { type Tutorial } from "./TutorialSection";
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

const tutorials: Tutorial[] = [
  {
    title: "Getting started with Elite Pocket PT",
    clips: [
      {
        file: "01_getting-started",
        steps: "Start on My Day. Use the bottom tabs for Workouts, Nutrition, Health and Community. Open Coach Mike from Community to find your review."
      }
    ]
  },
  {
    title: "How to log a meal",
    clips: [
      {
        file: "02A_food-logging-options",
        title: "A. Different ways to log your food",
        steps: "In Nutrition, scroll to Nutrition Tools and select Log Food. Scroll down to see all eight ways to add a meal."
      },
      {
        file: "02B_log-a-meal-by-photo",
        title: "B. How to log a meal using a photograph",
        steps: "Choose Take Food Photo, select the meal type and take a picture. Tap Use Photo, check the ingredients and quantities, then tap Log Food."
      }
    ]
  },
  {
    title: "How to generate a meal plan",
    clips: [
      {
        file: "03_generate-a-meal-plan",
        steps: "In Nutrition, open My Meal Plan. Choose your preferences and meal structure, review the plan and generate it. Open the plan to see portions, shopping and prep."
      }
    ]
  },
  {
    title: "Understanding your Live Nutrition Score",
    clips: [
      {
        file: "04_live-nutrition-score",
        steps: "Tap Live Score in Nutrition. Read Going Well and Needs Improving, then scroll through the five scores. Tap the score again to close."
      }
    ]
  },
  {
    title: "How to create a training programme",
    clips: [
      {
        file: "05_create-a-training-programme",
        steps: "In Workout Setup, choose your training system, experience and days. Set the length and start date, then review and generate your programme."
      }
    ]
  },
  {
    title: "How to log a workout",
    clips: [
      {
        file: "06_log-a-workout",
        steps: "Start the workout and open an exercise. Play the demonstration, check reps, add weight and rate your effort (RPE). Log each set, then select Log Workout."
      }
    ]
  },
  {
    title: "How to log an external workout",
    clips: [
      {
        file: "07_log-an-external-workout",
        steps: "In Workouts, open Log Other Workout. Choose Take Picture and add a whiteboard photo. Check the exercises, timing and results, then tap Complete Workout."
      }
    ]
  },
  {
    title: "How to connect your fitness watch or tracker",
    clips: [
      {
        file: "08_connect-a-watch-or-tracker",
        steps: "In Health, open Connections and choose your device. You can also tap your profile picture and scroll down to Connected Services."
      }
    ]
  },
  {
    title: "Understanding Elite Health",
    clips: [
      {
        file: "09_understanding-elite-health",
        steps: "Open Readiness and Health Age in Health to see the breakdowns. Swipe across the score cards for sleep duration and quality."
      }
    ]
  },
  {
    title: "How to generate a mobility workout",
    clips: [
      {
        file: "10_generate-a-mobility-workout",
        steps: "On My Day, tap Generate in Today’s Mobility. Pick a duration, focus area and equipment. Generate the flow, read the cues and start the timer."
      }
    ]
  },
  {
    title: "How to generate a Core & Stability workout",
    clips: [
      {
        file: "11_core-and-stability-workout",
        steps: "In Workouts, choose Core & Stability. Set the focus, duration, difficulty and equipment. Review the exercises, begin the session and log your first set."
      }
    ]
  },
  {
    title: "How to use Coach Mike",
    clips: [
      {
        file: "12_use-coach-mike",
        steps: "In Community, open Coach Mike. Choose Prepare in the morning or Reflect in the evening. Open the Sunday review for priorities and revisit previous weeks."
      }
    ]
  },
  {
    title: "How to track your progress",
    clips: [
      {
        file: "13_track-your-progress",
        steps: "In Community, tap Progress. Check your weight trend and recent entries, then scroll to Performance for personal bests."
      }
    ]
  },
  {
    title: "How to post in the community",
    clips: [
      {
        file: "14_post-in-the-community",
        steps: "Open Community and tap Create Post. Write and review your update, tap Post to Community and check the feed."
      }
    ]
  }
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
            <Image
              width={1536}
              height={1024}
              sizes="(min-width: 640px) 160px, 96px"
              src="/app-tutorials-logo.png"
              alt="Elite Pocket PT"
              className="h-auto w-24 shrink-0 object-contain sm:w-40"
            />
          </div>
        </section>

        <section className="mx-auto max-w-5xl space-y-2 px-5 py-3">
          {tutorials.map((tutorial, index) => (
            <TutorialSection
              key={tutorial.title}
              tutorial={tutorial}
              number={String(index + 1).padStart(2, "0")}
            />
          ))}
        </section>
      </main>
    </>
  );
}
