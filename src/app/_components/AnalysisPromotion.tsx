import Image from "next/image";
import Link from "next/link";

export default function AnalysisPromotion() {
  return (
    <section id="free-analysis" aria-labelledby="analysis-title" className="scroll-mt-20 bg-[#f6f7f9] px-4 py-10 sm:px-7 lg:py-16">
      <div className="mx-auto grid max-w-[76rem] items-center overflow-hidden rounded-[2rem] bg-[#0B1220] text-white sm:rounded-[3rem] md:grid-cols-[1.15fr_1fr]">
        <div className="px-6 pt-9 sm:px-10 sm:pt-12 md:py-12 lg:p-16">
          <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[.16em] text-blue-200">
            <span className="h-0.5 w-8 bg-blue-400" />Free personal review
          </p>
          <h2 id="analysis-title" className="mt-4 text-[clamp(1.875rem,3.7vw,3.125rem)] font-bold leading-[1.08] tracking-tight text-balance">
            <span className="text-blue-300">48-hour</span> nutrition &amp; exercise analysis
          </h2>
          <p className="mt-4 max-w-lg text-base leading-7 text-slate-200 lg:text-lg">
            Log two days of meals and workouts by photo, voice or text. Get a personalised report with three practical steps towards your goal, emailed within 24 hours of submitting.
          </p>
          <Link href="/48-hour-analysis" className="mt-6 inline-flex min-h-14 items-center justify-center gap-3 rounded-full bg-[#1157D8] px-6 py-3 font-bold text-white transition hover:bg-[#0A46B7] focus-visible:outline-2 focus-visible:outline-offset-4">
            Start my free analysis <span aria-hidden="true">→</span>
          </Link>
          <p className="mt-3 text-sm text-slate-300">For adults 18+ · No membership needed</p>
        </div>
        <div className="relative mt-5 h-[clamp(240px,70vw,350px)] self-stretch overflow-hidden bg-[radial-gradient(ellipse_at_52%_80%,#1769ee_0%,#103a82_37%,transparent_73%)] md:mt-0 md:h-auto">
          <div className="absolute inset-x-0 bottom-0 mx-auto h-full max-w-[540px]">
            <Image src="/assessment/app-exercise.png" alt="Elite Pocket PT workout logging screen" width={786} height={1704}
              sizes="(min-width: 1280px) 225px, (min-width: 768px) 19vw, 38vw"
              className="absolute top-[17%] right-[9%] w-[41%] rotate-[9deg] rounded-[12%/6%] border-[5px] border-[#090f1c] shadow-2xl ring-1 ring-white/40" />
            <Image src="/assessment/app-food.png" alt="Elite Pocket PT food logging screen" width={786} height={1704}
              sizes="(min-width: 1280px) 250px, (min-width: 768px) 21vw, 43vw"
              className="absolute top-[7%] left-[10%] w-[46%] -rotate-[6deg] rounded-[12%/6%] border-[5px] border-[#090f1c] shadow-[12px_0_40px_#0005] ring-1 ring-white/50" />
          </div>
        </div>
      </div>
    </section>
  );
}
