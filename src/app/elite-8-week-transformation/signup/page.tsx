import Link from "next/link";

export default function ClosedRegistration() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#0B1220] px-5 py-10 text-white">
      <section className="w-full max-w-2xl rounded-[2rem] border border-white/15 bg-white/5 p-7 sm:p-12">
        <Link className="font-bold" href="/">Elite Pocket PT</Link>
        <p className="mt-10 text-sm font-bold uppercase tracking-widest text-[#9BC4FF]">8-week Transformation · 2026</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight">Registration is closed</h1>
        <p className="mt-5 text-lg leading-8 text-slate-200">This programme ended on 1 November 2026. You can explore our current coaching options or learn with Coach Mike for free.</p>
        <div className="my-8 flex flex-wrap gap-4">
          <Link href="/#pricing" className="rounded-full bg-[#1157D8] px-6 py-4 font-bold">Ways to Work With Us</Link>
          <Link href="/vip-webinars" className="rounded-full border border-slate-400 px-6 py-4 font-bold">Free Webinars</Link>
        </div>
        <div className="flex flex-wrap gap-x-6 text-[#9BC4FF] underline">
          <Link className="py-3" href="/elite-8-week-transformation">Programme archive</Link>
          <Link className="py-3" href="/login">Existing client login</Link>
          <Link className="py-3" href="/support">Support</Link>
        </div>
      </section>
    </main>
  );
}
