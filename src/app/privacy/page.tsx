import Link from "next/link";

const sections = [
  {
    title: "What Elite Pocket PT is",
    body: [
      "Elite Pocket PT is a digital coaching system for training, nutrition, mobility, progress tracking, community support, and coaching feedback.",
      "This Privacy Policy explains how we collect, use, retain, and protect information when you use our website, mobile app, and related services.",
    ],
  },
  {
    title: "VIP coaching applications",
    body: [
      "Coach Mike and authorised staff use your contact details, age, ratings and written answers to review and respond to your application. You can skip the health question. We store any health information you choose to share with your application for this review. We do not score or rank your answers. No account is needed.",
      "If you join the waiting list, we use your name and email to contact you about a place. Neither form signs you up to a newsletter. Contact mike@elitepocketpt.com to withdraw or request deletion.",
      "After approval, we use your private invitation to reserve your place. After verified payment, we use your application email to create or link your account, activate VIP access and send onboarding instructions. Stripe processes card payments.",
    ],
  },
  {
    title: "Six-week registration",
    body: [
      "Authorised staff use your name and email to manage your registration. Registering is free and does not grant access or add you to the newsletter. Contact mike@elitepocketpt.com to withdraw your request.",
      "If you choose to pay, Stripe processes your payment. We use your verified account ID, email, Stripe references, payment status and access dates to check the purchase and record when Coach Mike activates or removes access.",
    ],
  },
  {
    title: "Information we collect",
    body: [
      "We may collect account details such as your name, email address, login information, and subscription status.",
      "We may collect profile and onboarding answers, including goals, training history, schedule, preferences, injuries or limitations you choose to provide, nutrition preferences, and coaching setup information.",
      "We may collect training data, workout logs, nutrition logs, meal information, progress measurements, progress photos if uploaded, mobility activity, community content, support messages, payment or subscription status, device and technical data, analytics events, and push notification tokens.",
    ],
  },
  {
    title: "How we use data",
    body: [
      "We use your information to provide app access, personalised training, nutrition, mobility and coaching features, progress tracking, account support, security, notifications, and product analytics or improvement.",
      "We may also use data to troubleshoot issues, prevent misuse, maintain reliable service, and communicate important account or service updates.",
    ],
  },
  {
    title: "Third-party services",
    body: [
      "We use trusted service providers where needed to operate Elite Pocket PT. These may include Supabase for database, authentication and storage services; Firebase for app-related services such as notifications or diagnostics; Stripe or external checkout providers for payment and subscription handling; Vercel for website hosting; and analytics providers where applicable.",
      "Payment providers process payment information under their own terms and privacy policies. Elite Pocket PT does not store full card details.",
    ],
  },
  {
    title: "Garmin Connect Integration",
    body: [
      "This section describes our planned Garmin Connect integration. Garmin synchronization and workout delivery are not currently operational in Elite Pocket PT. These features will be available only when implemented and enabled.",
      "Connecting your Garmin account will be optional and will require your explicit authorization. We will access only data covered by your authorization and the Garmin APIs available to Elite Pocket PT.",
      "Depending on the supported APIs and your authorization, Garmin data may include steps, calories, sleep, heart rate, heart rate variability (HRV), recovery information, and recorded activities. Availability of individual metrics will depend on the supported devices and data Garmin makes available.",
      "Authorized Garmin data may be used for dashboard presentation, training history, and recovery insights. It may also support Elite Readiness and Health Age calculations where the metric, measurement method, and data quality are scientifically compatible with the relevant calculation.",
      "When implemented and authorized by you, the Garmin Training API may allow Elite Pocket PT to send your structured workouts to your Garmin account for delivery to compatible Garmin devices.",
      "Garmin-derived data will be processed and stored using Supabase to support these features. The general third-party services listed elsewhere in this policy do not mean that every listed provider receives Garmin-derived data.",
      "We will not sell Garmin-derived health or activity data. We will not use Garmin-derived data to train, evaluate, or improve AI models.",
      "Once the integration is available, you will control whether to connect or disconnect Garmin and may withdraw your authorization. Disconnecting will stop future authorized synchronization, but it is not the same as requesting deletion of data already received.",
      "Retention and deletion of previously received Garmin data will depend on the implemented feature, applicable law, and Garmin requirements. Before synchronization is enabled, we will confirm and explain the applicable retention periods and deletion process. We do not promise immediate erasure or indefinite preservation of historical Garmin data.",
      "To request access, correction, export, or deletion of your Garmin-derived data, or to ask a privacy question, contact mike@elitepocketpt.com. We will explain the applicable process and any retention requirements when responding to your request.",
    ],
  },
  {
    title: "Marketing measurement and privacy preferences",
    body: [
      "We use Vercel Web Analytics on selected public pages to count page views and improve the site. We remove query strings and fragments from the reported page URL. These statistics use no marketing cookie. Choose Decline optional under Privacy preferences at the foot of this page to stop future page counts in your browser. We also respect Global Privacy Control and Do Not Track for these counts.",
      "On selected public pages in the UAE and UK, we also use anonymous daily totals to improve the site. These include page loads, sections, scroll depth, exit sections, buttons and links, coarse click maps outside forms, video playback and steps towards signup or checkout on one page. We group by country and mobile or desktop. In the UAE we also count recognised campaign and advert numbers and traffic sources. We do not assign an identifier, store individual events, join these counts to accounts or purchases, or send them to Meta. We keep these counts for up to 30 days. Decline optional under Privacy preferences to stop future counts. We also honour Global Privacy Control and Do Not Track.",
      "When enabled, we use aggregate campaign link request counts to understand how people discover Elite Pocket PT. These counts do not require individual tracking cookies and are not a measurement of unique visitors.",
      "Optional individual marketing measurement requires your consent. It may include campaign identifiers, referral sources, landing pages and randomly generated browsing session identifiers.",
      "If you separately opt in to Meta ad measurement, we may send Meta the ad click identifier, browser family and version, site origin, time, a random event identifier and a general event type for a registration, application, paid membership or purchase. For a purchase we also send the amount and currency. We exclude contact details, health information, form answers, private URLs and diary content. This choice lasts up to 30 days. Decline optional cookies or save your preferences without Meta selected to stop future sharing.",
      "Where appropriate, we may associate consented marketing interactions with subsequent registrations and verified subscription purchases to understand campaign performance. Unconfirmed associations are treated separately from confirmed attribution.",
      "If you separately allow website behaviour measurement, EPPT records sections viewed, scroll depth, coarse click locations on public controls, device category, country, video viewing and lesson milestones. For registered webinar learners and members, authorised administrators can see lesson views, video milestones, quiz attempts and scores alongside saved course progress. We connect these to campaign and verified outcome records using the same browser session. We keep this activity within EPPT for up to 30 days and exclude it on withdrawal. We do not record screens, typed entries, quiz answers or diary content.",
      "Individual marketing browsing records and unconfirmed identity matches are retained for a maximum of 180 days. Confirmed identifiable commercial attribution is retained for a maximum of 12 months, subject to earlier withdrawal or deletion requirements.",
      "Anonymised aggregate marketing statistics may be retained for longer-term business analysis.",
      "You can withdraw optional browser tracking through the privacy preferences on this page. To request withdrawal of account-level marketing attribution, contact mike@elitepocketpt.com.",
      "Declining or withdrawing optional marketing tracking does not affect your subscription, coaching features, webinar access or ability to use Elite Pocket PT.",
    ],
  },
  {
    title: "Data retention",
    body: [
      "We keep personal data for as long as needed to provide the service, maintain records, comply with legal obligations, resolve disputes, improve security, and support legitimate business operations.",
      "If you request account deletion, we will delete or anonymise eligible account data where possible, subject to legal, security, payment, and operational retention requirements.",
    ],
  },
  {
    title: "Your rights and contact",
    body: [
      "You may contact us to request access, correction, deletion, or other privacy support relating to your personal information.",
      "For privacy questions or requests, email mike@elitepocketpt.com.",
    ],
  },
];

function renderParagraph(paragraph: string) {
  const email = "mike@elitepocketpt.com";

  if (!paragraph.includes(email)) {
    return paragraph;
  }

  const [before, after] = paragraph.split(email);

  return (
    <>
      {before}
      <a
        href={`mailto:${email}`}
        className="font-bold text-[#1157D8] underline decoration-[#1157D8]/30 underline-offset-4 transition hover:text-[#0A39A8]"
      >
        {email}
      </a>
      {after}
    </>
  );
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#F5F7FB] px-5 py-6 text-[#111827] sm:py-8">
      <div className="mx-auto max-w-4xl">
        <header className="flex items-center justify-between gap-4 rounded-2xl border border-white bg-white/80 px-5 py-4 shadow-[0_14px_40px_rgba(15,23,42,0.06)] backdrop-blur">
          <Link href="/" className="text-base font-bold tracking-tight text-[#0B1220] transition hover:text-[#1157D8]">
            Elite Pocket PT
          </Link>
          <Link href="/" className="text-sm font-bold text-[#1157D8] transition hover:text-[#0A39A8]">
            Back to home
          </Link>
        </header>

        <div className="mt-8 overflow-hidden rounded-[2rem] border border-[#E5E7EB] border-t-[#1157D8]/60 bg-white shadow-[0_24px_70px_rgba(15,23,42,0.09)]">
          <div className="border-b border-[#E5E7EB] bg-[#FAFBFE] p-6 sm:p-10">
          <p className="inline-flex rounded-full border border-[#1157D8]/20 bg-[#1157D8]/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.22em] text-[#1157D8]">
            Legal
          </p>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#0B1220]">
            Privacy Policy
          </h1>
          <p className="mt-3 text-sm font-semibold text-[#6B7280]">
            Last updated: November 16, 2026
          </p>
          </div>

          <div className="space-y-8 p-6 sm:p-10">
            {sections.map((section) => (
              <section key={section.title} className="border-l-2 border-[#1157D8]/20 pl-5">
                <h2 className="text-xl font-bold text-[#0B1220]">{section.title}</h2>
                <div className="mt-3 space-y-3 text-base font-medium leading-7 text-[#4B5563]">
                  {section.body.map((paragraph) => (
                    <p key={paragraph}>{renderParagraph(paragraph)}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
