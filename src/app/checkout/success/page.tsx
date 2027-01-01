import Link from "next/link";
import Stripe from "stripe";
import { appStores } from "@/lib/commercialOffers";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" } as const;

const messages = {
  confirmed: {
    heading: "Payment confirmed",
    description: "Stripe confirmed your Elite Pocket PT app membership payment.",
    guidance: "If access doesn’t appear immediately, wait a minute and log in again.",
  },
  pending: {
    heading: "Payment pending",
    description: "Checkout is complete, but Stripe hasn’t confirmed payment yet.",
    guidance: "Check again shortly. Please avoid starting another checkout while you wait.",
  },
  unconfirmed: {
    heading: "Payment unconfirmed",
    description: "We couldn’t verify a payment for this membership.",
    guidance: "If you tried to pay, check your email for a receipt or contact support before trying again.",
  },
};

// Read only. Activation stays with the existing payment handlers.
async function paymentMessage(id: string | string[] | undefined) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || typeof id !== "string" || !/^cs_(live|test)_[a-zA-Z0-9_-]{8,200}$/.test(id)) {
    return messages.unconfirmed;
  }
  const live = id.startsWith("cs_live_");
  if (!live && process.env.VERCEL_ENV === "production") return messages.unconfirmed;

  try {
    const stripe = new Stripe(key, { timeout: 5000, maxNetworkRetries: 0 });
    const session = await stripe.checkout.sessions.retrieve(id, { expand: ["line_items"] });
    const items = session.line_items;
    const item = items?.data[0];
    const price = item?.price?.id;
    if (
      session.id !== id || session.livemode !== live || session.status !== "complete" ||
      session.mode !== "subscription" || session.metadata?.plan !== "full_app" ||
      !session.client_reference_id || session.client_reference_id !== session.metadata.user_id ||
      !items || items.has_more || items.data.length !== 1 || item?.quantity !== 1 ||
      !price || price === process.env.STRIPE_VIP_PRICE_ID || price === "price_1TWYIrLuPG1NFWdshQCzSGbQ" ||
      (price !== process.env.STRIPE_FULL_APP_PRICE_ID && price !== process.env.STRIPE_FULL_APP_ANNUAL_PRICE_ID) ||
      !session.amount_total || session.amount_total <= 0
    ) return messages.unconfirmed;

    if (session.payment_status === "unpaid") return messages.pending;
    if (session.payment_status === "paid" && session.subscription) return messages.confirmed;
  } catch {
    // Do not expose Stripe errors or customer details on this public page.
  }
  return messages.unconfirmed;
}

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string | string[] }>;
}) {
  const message = await paymentMessage((await searchParams).session_id);
  return (
    <main className="min-h-screen bg-[#05070D] px-5 py-8 text-white sm:py-10">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-5xl flex-col">
        <header className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 shadow-[0_18px_60px_rgba(0,0,0,0.28)] backdrop-blur">
          <Link href="/" className="text-base font-bold tracking-tight text-white transition hover:text-[#6EA8FF]">
            Elite Pocket PT
          </Link>
          <Link href="/login" className="text-sm font-bold text-[#6EA8FF] transition hover:text-white">
            Login
          </Link>
        </header>

        <section className="flex flex-1 items-center py-10">
          <div className="w-full overflow-hidden rounded-[2rem] border border-white/10 border-t-[#1157D8]/70 bg-[#0E1319] shadow-[0_32px_100px_rgba(0,0,0,0.48)] ring-1 ring-[#1157D8]/15">
            <div className="grid gap-0 lg:grid-cols-[1fr_0.82fr]">
              <div className="p-6 sm:p-10 lg:p-12">
                <p className="inline-flex rounded-full border border-[#1157D8]/30 bg-[#1157D8]/12 px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-[#6EA8FF]">
                  App membership
                </p>
                <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-5xl">
                  {message.heading}
                </h1>
                <p className="mt-5 max-w-2xl text-lg font-semibold leading-8 text-[#D7E4FF]">
                  {message.description}
                </p>
                <p className="mt-5 max-w-2xl rounded-2xl border border-[#1157D8]/25 bg-[#1157D8]/10 px-5 py-4 text-sm font-semibold leading-6 text-white/78">
                  {message.guidance}
                </p>

                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Link
                    href="/login"
                    className="inline-flex h-14 items-center justify-center rounded-full bg-[#1157D8] px-7 text-base font-bold text-white shadow-[0_16px_40px_rgba(17,87,216,0.32)] transition hover:bg-[#0A39A8]"
                  >
                    Log in to your account
                  </Link>
                  <Link
                    href="/"
                    className="inline-flex h-14 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] px-7 text-base font-bold text-white/86 transition hover:bg-white/10 hover:text-white"
                  >
                    Back to website
                  </Link>
                </div>
              </div>

              <aside className="border-t border-white/10 bg-[#080A0D] p-6 sm:p-10 lg:border-l lg:border-t-0">
                <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#6EA8FF]">
                  Elite Pocket PT
                </p>
                <h2 className="mt-4 text-2xl font-bold tracking-tight text-white">
                  Download the app
                </h2>
                <p className="mt-3 text-sm font-semibold leading-6 text-white/65">
                  If you have an account, sign in with your existing details.
                </p>

                <div className="mt-7 grid gap-3">
                  {appStores.map(({ store, href, alt }) => (
                    <a
                      key={store}
                      href={href}
                      rel="noreferrer"
                      className="flex h-16 items-center justify-center rounded-2xl border border-white/10 bg-white px-5 text-base font-bold text-[#0B1220] shadow-[0_14px_34px_rgba(255,255,255,0.08)] transition hover:bg-[#EAF1FF]"
                    >
                      {alt}
                    </a>
                  ))}
                </div>
              </aside>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
