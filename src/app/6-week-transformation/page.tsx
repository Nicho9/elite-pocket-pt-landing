import Image from "next/image";
import Registration from "./Registration";
import Link from "next/link";
import PublicHeader from "../_components/PublicHeader";
import OfferComparison from "../_components/OfferComparison";
import { offers, usd } from "@/lib/commercialOffers";

const offer = offers.challenge;
const benefits = [
  ["Train with purpose","Choose three to six training days a week. Follow a dedicated programme at your level and log your workouts with full app access."],
  ["Eat for your goals","Use personalised calorie and macronutrient targets, track meals and learn from educational webinars."],
  ["Get guidance","Review your progress with weekly coaching feedback and get direct support from Coach Mike."],
];
const questions = [
  ["Already a member?", "Your current membership and billing are unchanged. Challenge enrolment is closed."],
  ["When does access end?", "Challenge access runs from 1 January at 00:00 until 12 February 2027 at 00:00 Dubai time. Your account and training history stay with you."],
  ["What happens next?", "There’s no automatic renewal. You can continue with App Membership or explore individual VIP Coaching below."],
];
const samples = [["workout-pageV2.png","Training plan"],["nutrition-pageV2.png","Nutrition tracking"],["workout-logV2.png","Workout log"],["workout-feedback.png","Workout feedback"]];
const width = "mx-auto max-w-6xl px-5 sm:px-8";
export default function Challenge() {
  return <div className="bg-white text-[#0B1930] [&_a:focus-visible]:outline-4 [&_a:focus-visible]:outline-offset-4">
    <PublicHeader/>
    <main className="pt-16 min-[480px]:pt-[72px]">
      <section className="bg-[#0B1930] text-white">
        <div className={width+" grid items-center gap-7 py-8 sm:py-14 lg:grid-cols-[1.3fr_1fr] lg:gap-14 lg:py-14"}>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.13em] text-[#9bc4ff]">Six-Week Transformation Challenge</p>
            <h1 className="mt-4 text-[2rem] leading-[1.09] font-bold tracking-tight sm:text-5xl lg:text-[3.15rem] text-balance">Six weeks of training and nutrition with Coach Mike.</h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#d7e4ff] sm:text-xl">Look better. Move better. Stay stronger for longer. Build a routine for life after 30 with Functional Longevity.</p>
          </div>
          <div className="rounded-3xl bg-white p-5 text-[#0B1930] sm:p-8" aria-live="polite">
            <h2 className="text-xl font-bold">Enrolment closed</h2>
            <p className="mt-4 text-3xl font-bold">{usd(offer.standardCents)} USD once</p>
            <p className="mt-3 leading-relaxed">FIRST50 promotional price {usd(offer.promotionCents)}. Payment is closed.</p>
            <Registration />
            <Link className="mt-6 flex min-h-13 items-center justify-center rounded-full bg-[#1157d8] px-4 py-3 text-center text-sm font-bold text-white hover:bg-[#0a39a8]" href="/vip-webinars">Explore Free Webinars</Link>
          </div>
        </div>
      </section>
      <div className="bg-[#e8f1ff]"><dl className={width+" grid gap-4 py-5 sm:grid-cols-3"}>
        {[["App access starts","1 Jan 2027, 00:00 Dubai"],["Challenge","1 Jan to 11 Feb 2027"],["Commitment","Six weeks · One payment"]].map(([k,v])=><div key={k} className="flex flex-wrap items-center justify-between gap-1 sm:block"><dt className="text-xs font-bold uppercase tracking-wide text-[#104cae]">{k}</dt><dd className="font-semibold sm:mt-1">{v}</dd></div>)}
      </dl></div>
      <section className={width+" py-10"}>
        <h2 className="text-3xl font-bold tracking-tight">What you get from day one</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">{benefits.map(([title,text])=><article key={title} className="rounded-2xl bg-[#f0f4fb] p-6"><h3 className="text-lg font-bold">{title}</h3><p className="mt-2 leading-relaxed text-slate-700">{text}</p></article>)}</div>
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
    </main>
  </div>;
}
