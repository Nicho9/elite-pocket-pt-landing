import CommercialPage from "../_components/CommercialPage";
import Image from "next/image";
import Registration from "./Registration";
import { offers } from "@/lib/commercialOffers";
import Link from "next/link";
import PublicHeader from "../_components/PublicHeader";
import { ClientResults } from "../_components/MemberTestimonials";
import OfferComparison from "../_components/OfferComparison";
import { CoachingVideo } from "../_components/CoachingVideo";

const benefits = [
  ["Train with purpose","Choose three to six training days a week. Follow a dedicated programme at your level and log your workouts with full app access."],
  ["Eat for your goals","Use personalised calorie and macronutrient targets, track meals and learn from educational webinars."],
  ["Get guidance","Review your progress with weekly coaching feedback and get direct support from Coach Mike."],
];
const questions = [
  ["Already a member?", "Pay with your app email. Use Set Up My Account in your receipt and sign in with your existing password. Your membership and training history stay unchanged."],
  ["When does access end?", "The day you sign in counts as day 1. Access ends at midnight in Dubai after day 42. If you miss the seven-day sign-in window, email mike@elitepocketpt.com."],
  ["What happens next?", "There’s no automatic renewal. You can continue with App Membership or explore individual VIP Coaching below."],
];
const samples = [["workout-pageV2.png","Training plan"],["nutrition-pageV2.png","Nutrition tracking"],["workout-logV2.png","Workout log"],["workout-feedback.png","Workout feedback"]];
const width = "mx-auto max-w-6xl px-5 sm:px-8";
export default function Challenge() {
  return <CommercialPage><div className="bg-white text-[#0B1930] [&_a:focus-visible]:outline-4 [&_a:focus-visible]:outline-offset-4">
    <PublicHeader/>
    <main className="pt-16 min-[480px]:pt-[72px]">
      <section data-area="hero" className="bg-[radial-gradient(ellipse_at_top_left,#163f80,#0b1930_64%)] text-white">
        <div className={width+" grid items-center gap-7 py-8 sm:py-14 lg:grid-cols-[1.3fr_1fr] lg:gap-14 lg:py-14"}>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.13em] text-[#9bc4ff]">Six-Week Transformation Challenge</p>
            <h1 className="mt-4 text-[2rem] leading-[1.09] font-bold tracking-tight sm:text-5xl lg:text-[3.15rem] text-balance">{offers.challenge.promo}</h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#d7e4ff] sm:text-xl">Train with Coach Mike for six weeks. Sign in to the app within 7 days of payment to start your 42 days.</p>
          <div className="mt-6"><CoachingVideo id="challenge" /></div>
          </div>
          <div id="registration" className="scroll-mt-24 rounded-3xl border border-white bg-linear-to-b from-white to-[#f7faff] p-5 text-[#0B1930] shadow-[0_2px_0_#99baff,0_24px_60px_#020a1c80] sm:p-7" aria-live="polite">
            <Registration />
          </div>
        </div>
      </section>
      <section data-area="benefits" className={width+" py-10"}>
        <h2 className="text-3xl font-bold tracking-tight">What you get from day one</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">{benefits.map(([title,text])=><article key={title} className="rounded-2xl border border-[#dde9fc] bg-linear-to-br from-white to-[#f0f4fb] p-6 shadow-[0_12px_28px_-16px_#15376a35]"><h3 className="text-lg font-bold">{title}</h3><p className="mt-2 leading-relaxed text-slate-700">{text}</p></article>)}</div>
        <h2 className="mt-10 text-2xl font-bold">Inside the app</h2>
        <div className="my-6 grid grid-cols-2 gap-4 sm:grid-cols-4">{samples.map(([file,name])=><figure key={file} className="text-center">
          <Image src={"/hero/"+file} alt={name+" in Elite Pocket PT"} width={235} height={490} unoptimized className="mx-auto h-auto w-full max-w-52 rounded-2xl"/>
          <figcaption className="mt-3 text-sm font-semibold">{name}</figcaption></figure>)}</div>
        {questions.map(([q,a])=><details key={q} className="group border-t border-slate-200">
          <summary className="flex min-h-14 cursor-pointer items-center justify-between font-semibold text-[#104cae]">{q}<span aria-hidden className="text-2xl group-open:rotate-45">+</span></summary>
          <p className="max-w-3xl pb-5 leading-relaxed">{a}</p>
        </details>)}
        <Link href="/support" className="inline-block py-3 underline">Get support</Link>
        <Link href="/elite-8-week-transformation" className="ml-5 inline-block py-3 underline">Previous programme archive</Link>
      </section>
      <OfferComparison idPrefix="january" placement="landing" />
      <section data-area="testimonials" className="bg-white"><ClientResults /></section>
    </main>
  </div></CommercialPage>;
}
