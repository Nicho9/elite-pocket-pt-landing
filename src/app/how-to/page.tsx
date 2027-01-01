import type { Metadata } from "next";
import Image from "next/image";
import PublicFooter from "../_components/PublicFooter";
import PublicHeader from "../_components/PublicHeader";
import TutorialSection from "./TutorialSection";
import styles from "./Tutorials.module.css";
import tutorials from "./tutorials.json";

export const metadata: Metadata = {
  title: "App Tutorials | Elite Pocket PT",
  description:
    "Learn how to use the Elite Pocket PT app with step-by-step video demonstrations from Coach Mike.",
  alternates: {
    canonical: "https://www.elitepocketpt.com/how-to",
  },
};

export default function AppTutorialsPage() {
  return (
    <>
      <PublicHeader active="App Tutorials" />
      <main className={styles.page}>
        <div className={styles.content}>
          <div className={styles.heading}>
            <h1>App tutorials</h1>
            <Image
              src="/app-tutorials-logo.png"
              alt="Elite Pocket PT"
              width={1536}
              height={1024}
              sizes="(max-width: 760px) 68px, 112px"
            />
            <p>Choose a task, play the demonstration and follow the steps in your app.</p>
          </div>
          {tutorials.map((tutorial, index) => (
            <TutorialSection
              key={tutorial.title}
              tutorial={tutorial}
              number={String(index + 1).padStart(2, "0")}
            />
          ))}
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
