import type { Metadata } from "next";
import HeroCarousel from "./HeroCarousel";
import PublicHeader from "../_components/PublicHeader";
import Access from "./Access";
import s from "./analysis.module.css";

export const metadata: Metadata = {
  title: "Free 48-hour nutrition & exercise analysis | Elite Pocket PT",
  description:
    "Record two consecutive days of meals and exercise for a personalised report based on Coach Mike’s approach.",
};
export default function Landing() {
  return (
    <main className={s.page}>
      <PublicHeader />
      <div data-area="hero" className={s.hero}>
        <div>
          <p className={s.overline}>Free personal review · 18+</p>
          <h1>
            <span>48-hour</span> nutrition<br />&amp; exercise analysis
          </h1>
          <p className={s.intro}>
            See how your food and training fit your goal. Record two consecutive days and get a personalised
            report with practical changes you can try at your next meal or workout.
          </p>
          <Access />
        </div>
        <HeroCarousel />
      </div>
      <section data-area="steps" className={s.steps}>
        {[
          [
            "Choose your two days",
            "Use two recent days or start today. Your private email link lets you return on any device.",
          ],
          [
            "Log meals and workouts",
            "Use a photo, your voice, food search or manual entry. Review everything before you save.",
          ],
          [
            "Receive your analysis",
            "Submit both days for an automated review using Coach Mike’s approach. Your full report arrives by email within 24 hours.",
          ],
        ].map(([title, copy], i) => (
          <div key={title}>
            <span className={s.overline}>0{i + 1}</span>
            <h2>{title}</h2>
            <p>{copy}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
