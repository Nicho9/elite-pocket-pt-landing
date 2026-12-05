import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import PublicHeader from "../_components/PublicHeader";
import hero from "../../../public/consultations/consultation-metabolic-assessment-hero.png";
import compositionPage from "../../../public/consultations/report/body-composition.png";
import metabolismPage from "../../../public/consultations/report/resting-metabolism.png";
import fuelPage from "../../../public/consultations/report/fuel-utilisation.png";
import { consultationService as service } from "../../lib/consultations/contracts";
import styles from "./ConsultationSales.module.css";

export const metadata: Metadata = {
  title: "Body Composition & Metabolic Assessment | Elite Pocket PT",
  description: "Understand your body with Coach Mike. AED 499 for a 40-minute individual assessment, including seven-site skinfolds, a 30-minute Calibre recording and a personalised report.",
};
const request = "mailto:mike@elitepocketpt.com?subject=Consultation%20request";
const invitation = "mailto:mike@elitepocketpt.com?subject=Existing%20consultation%20invitation";
const faqs = [
  ["What does the consultation include?", "An individual consultation with Coach Mike, seven-site skinfold and anthropometric measurements, a Calibre metabolic recording, and professional interpretation of the findings. Your reviewed results are brought together in a professional PDF report, private online dashboard and personalised results email. Personalised nutrition strategies, calorie prescriptions, macronutrient targets and individual training programmes are separate paid app or VIP coaching services, not included in AED 499."],
  ["How long does it take?", "The standard consultation is 40 minutes and includes a 30-minute Calibre recording. Preparation and pre-test rest are arranged separately. Coach Mike can adjust appointment and recording durations to suit the individual assessment; recording length alone does not establish a valid resting measurement."],
  ["How should I prepare?", "Coach Mike will confirm your preparation and suitability before the appointment, including factors such as recent food, caffeine, exercise, illness and relevant medications. Follow the individual instructions provided; do not change prescribed medication for a test without advice from your treating clinician."],
  ["How are my results calculated?", "Raw skinfold measurements are retained. The Jackson–Pollock seven-site equations and Siri conversion estimate body fat from those measurements, with limitations explained. Resting energy expenditure is derived only from a suitable resting analysis window with adequate quality evidence. Population-based predictions provide context, rather than a diagnosis."],
  ["How will I receive my report?", "The service includes a professional downloadable PDF, private online results and a personalised results email following Coach Mike’s review. The results email contains secure links; sign in to view and download your approved report. Assessment measurements are kept out of the email."],
  ["Can I use my existing Elite Pocket PT account?", "Yes. Consultation access is designed to use your existing account without creating a duplicate identity. Use your consultation invitation to register, or sign in to revisit your private consultation reports. A consultation does not change your app subscription or enrol you in personal coaching."],
  ["How do individual invitations work?", "Invitations are issued by Coach Mike to specifically authorised individuals and reflect the agreed consultation offer. Complimentary appointments are by individual invitation only. Use the private invitation link shared by Coach Mike and verify the matching email address before redemption. Marketing consent is optional and separate from receiving your consultation report."],
];

function Check() {
  return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function ConsultationsPage() {
  // Static, clearly labelled illustration matching the existing report artwork.
  // Development clients and calculation harnesses are excluded from this page.
  const body = {sumMm:100,representatives:{chest:12,midaxillary:14,triceps:10,subscapular:16,abdominal:18,suprailiac:14,thigh:16},fatKg:11.70771158335092,fatFreeKg:68.29228841664909};
  return <>
    <PublicHeader tone="dark" active="Consultations" />
    <main className={styles.page}>
      <section className={`${styles.container} ${styles.hero}`} aria-labelledby="consultation-title" data-sales-section="hero">
        <div className={styles.heroIntro}>
          <p className={styles.eyebrow}>Individual assessment with Coach Mike</p>
          <h1 id="consultation-title">Body Composition <span>&amp; Metabolic Assessment</span></h1>
          <p className={styles.lead}>Understand your body composition, assess your resting metabolism and receive professional interpretation of your individual results.</p>
        </div>
        <figure className={styles.heroFigure}>
          <Image src={hero} alt="Coach Mike in the Elite Pocket PT consultation setting with body composition assessment equipment" sizes="(max-width: 799px) calc(100vw - 40px), (max-width: 1550px) 56vw, 850px" preload className={styles.heroImage} />
          <figcaption><span>Coach Mike</span><span>{service.credentials}</span></figcaption>
        </figure>
        <div className={styles.heroOffer}>
          <div className={styles.priceLine}><strong>AED {service.standardPriceFils / 100}</strong><span>{service.appointmentMinutes}-minute<br />{" "}individual consultation</span></div>
          <div className={styles.actions}><a className={styles.primary} href={request}>Request a consultation</a><a className={styles.textLink} href="#invitation">Have an invitation?</a></div>
          <p className={styles.note}>Requests go directly to Coach Mike. Online booking is not available yet.</p>
        </div>
        <ul className={styles.heroIncludes}>
          <li><Check /><span><strong>30-minute Calibre</strong> resting metabolic rate assessment</span></li>
          <li><Check /><span><strong>Professional seven-site</strong> skinfold assessment</span></li>
          <li><Check /><span><strong>Professional interpretation</strong> of your findings</span></li>
          <li><Check /><span><strong>Comprehensive report</strong> to download and keep</span></li>
        </ul>
      </section>

      <section className={`${styles.container} ${styles.section} ${styles.introduction}`} aria-labelledby="understand-title" data-sales-section="understand">
        <div><p className={styles.eyebrow}>Understand your body</p><h2 id="understand-title">A more personal<br />{" "}starting point.</h2></div>
        <div><p className={styles.statement}>Your body deserves more context than a number from an online calculator.</p><p className={styles.copy}>Bring individual measurements, resting energy needs and your goals into one conversation. Coach Mike explains what the findings mean, where estimates have limits and how the assessment can inform your next step with Elite Pocket PT.</p>
          <div className={styles.method}><span>Assess <small>Individual measurements</small></span><span>Understand <small>Professional interpretation</small></span><span>Take action <small>With Elite Pocket PT</small></span></div>
        </div>
      </section>

      <section className={styles.surface} data-sales-section="body-composition"><div className={`${styles.container} ${styles.section} ${styles.twoColumns}`}>
        <div><p className={styles.eyebrow}>Body composition</p><h2>Look beyond<br />{" "}bodyweight.</h2><p className={styles.copy}>A professional Jackson–Pollock seven-site skinfold assessment puts your body composition in context. Height, bodyweight, waist and hip measurements add to the picture.</p>
          <dl className={styles.definitionList}><div><dt>Directly measured</dt><dd>Raw skinfold readings in millimetres and individual anthropometric measurements.</dd></div><div><dt>Estimated from your measurements</dt><dd>Body fat percentage, fat mass and fat-free mass. Fat-free mass includes more than skeletal muscle.</dd></div><div><dt>A reference for future assessments</dt><dd>The sum of seven skinfolds, retained independently of the body fat estimate.</dd></div></dl>
          <details className={styles.explainer}><summary>Why seven sites?</summary><p>Chest, midaxillary, triceps, subscapular, abdominal, suprailiac and thigh readings provide the inputs for the selected prediction equation. Repeated measurements are reviewed for consistency. Estimates have population and method limitations, which are considered in your assessment.</p></details>
        </div>
        <figure className={styles.skinfoldGraphic} aria-label="Illustrative seven-site skinfold profile using synthetic data">
          <figcaption><span className={styles.eyebrow}>Seven-site profile</span><span className={styles.sampleLabel}>Illustrative · synthetic data</span></figcaption>
          <div className={styles.sum}><strong>{body.sumMm.toFixed(0)}<span> mm</span></strong><p>Sum of seven skinfolds</p></div>
          <div className={styles.foldBars}>{Object.entries(body.representatives).map(([site, value]) => <div key={site}><span>{site}</span><div><i style={{ width: `${value / 20 * 100}%` }} /></div><b>{value} <small>mm</small></b></div>)}</div>
          <p className={styles.note}>An example of how your measurements are presented. These are not client results or target values.</p>
        </figure>
      </div></section>

      <section className={`${styles.container} ${styles.section} ${styles.twoColumns} ${styles.metabolic}`} data-sales-section="metabolism">
        <div className={styles.metabolicGraphic}>
          <p className={styles.eyebrow}>Calibre indirect calorimetry</p>
          <div className={styles.recording}><strong>{service.recordingMinutes}</strong><span>minute<br />{" "}standard recording</span></div>
          <div className={styles.windowGraphic} aria-hidden="true"><div /><span>Selected resting analysis window</span></div>
          <p className={styles.note}>Recording → quality review → resting energy estimate</p>
          <div className={styles.energyLabels}><span>Device-derived<small>Your reviewed resting estimate</small></span><span>Predicted<small>Equation-based comparisons</small></span></div>
        </div>
        <div><p className={styles.eyebrow}>Resting metabolism</p><h2>Understand your<br />{" "}resting energy needs.</h2><p className={styles.copy}>Calibre indirect calorimetry provides respiratory and energy data for a more individual view of your resting metabolism. Your results are reviewed alongside established predictive equations.</p><p className={styles.copy}>The assessment also considers device-reported resting fat and carbohydrate utilisation, with explanations of what these measurements can—and cannot—tell you.</p>
          <details className={styles.explainer}><summary>Why quality matters more than duration alone</summary><p>A 30-minute recording is the standard appointment component, not a guarantee of a valid result. Preparation, test conditions and recording quality must support the interpretation. Calibre-derived resting metabolic rate is presented as a device-based estimate with its limitations.</p></details>
          <p className={styles.note}>Resting fuel utilisation is not a measure of long-term fat loss. Differences from predictive equations do not diagnose metabolic dysfunction.</p>
        </div>
      </section>

      <section className={styles.findingsSection} data-sales-section="interpretation"><div className={`${styles.container} ${styles.section}`}>
        <div className={styles.findingsHeading}><div><p className={styles.eyebrow}>Professional interpretation</p><h2>From measurements<br />{" "}to understanding.</h2></div><p className={styles.copy}>Understand what your results show, how they were calculated and where the methods have limits. Coach Mike puts the findings in context without turning the assessment into a nutrition or training prescription.</p></div>
        <div className={styles.findingsGrid}>{[["Body composition", "Measurements with context", "Understand the distinction between raw skinfold readings, estimated body fat and fat-free mass."], ["Resting metabolism", "Your results, explained", "Review valid resting energy results alongside population-based predictions and the quality of your recording."], ["Fuel utilisation", "A considered interpretation", "Explore device-reported fat and carbohydrate utilisation, without equating resting fuel use with long-term fat loss."]].map(([name, title, text]) => <article key={name}><span className={styles.findingName}>{name}</span><h3>{title}</h3><p>{text}</p></article>)}</div>
        <p className={styles.note}>{service.paidNextStep}</p>
      </div></section>

      <section className={`${styles.container} ${styles.section} ${styles.deliverables}`} data-sales-section="deliverables">
        <div><p className={styles.eyebrow}>Your results, clearly presented</p><h2>Insight you can<br />{" "}return to.</h2><p className={styles.copy}>A comprehensive record of your assessment, explained in plain language and reviewed by Coach Mike before release.</p>
          <ol className={styles.deliverableList}><li><h3>Private online results dashboard</h3><p>Your approved measurements, scientific comparisons and interpretation in one place.</p></li><li><h3>Professional downloadable PDF</h3><p>A detailed, branded assessment report with scientific charts, interpretation and limitations.</p></li><li><h3>Personalised results email</h3><p>Secure links to your private results and complete PDF. Sign-in is required.</p></li><li><h3>Professional interpretation</h3><p>Coach Mike explains your findings, their limitations and appropriate assessment follow-up.</p></li></ol>
          <p className={styles.note}>Included in the service. Reports become available after professional approval and release.</p>
        </div>
        <figure className={styles.reportShowcase} aria-label="Actual pages from the illustrative assessment report" data-report-showcase>
          <div className={styles.reportStack}>
            <Image className={`${styles.reportPage} ${styles.reportRearLeft}`} src={metabolismPage} alt="Illustrative PDF page: resting metabolic rate analysis and scientific comparison chart" sizes="(max-width: 799px) 45vw, 24vw" data-report-page="5" />
            <Image className={`${styles.reportPage} ${styles.reportRearRight}`} src={fuelPage} alt="Illustrative PDF page: metabolic fuel utilisation and RER reference scale" sizes="(max-width: 799px) 45vw, 24vw" data-report-page="6" />
            <Image className={`${styles.reportPage} ${styles.reportCentre}`} src={compositionPage} alt={`Illustrative PDF page: body composition analysis, estimated fat mass ${body.fatKg.toFixed(1)} kg and fat-free mass ${body.fatFreeKg.toFixed(1)} kg`} sizes="(max-width: 799px) 65vw, 32vw" data-report-page="3" />
          </div>
          <figcaption><strong>One assessment. A deeper understanding.</strong><span className={styles.note}>Actual pages from the illustrative report. Synthetic data only.</span></figcaption>
          <div className={styles.reportPageLinks} aria-label="View complete illustrative report pages"><a href={compositionPage.src} target="_blank" rel="noreferrer">Body composition</a><a href={metabolismPage.src} target="_blank" rel="noreferrer">Resting metabolism</a><a href={fuelPage.src} target="_blank" rel="noreferrer">Fuel utilisation</a></div>
        </figure>
      </section>

      <section className={styles.expertise} data-sales-section="expertise"><div className={`${styles.container} ${styles.expertiseInner}`}>
        <div><p className={styles.eyebrow}>Professional expertise</p><h2>Science, interpreted<br />{" "}by your coach.</h2></div><div><h3>Coach Mike</h3><p className={styles.credentials}>{service.credentials}</p><p className={styles.copy}>Individual guidance from an experienced sports nutrition and strength and conditioning professional. Your measurements are a starting point for a conversation about your training, nutrition and long-term goals.</p></div>
      </div></section>

      <section className={`${styles.container} ${styles.section} ${styles.pricing}`} id="consultation-pricing" data-sales-section="pricing">
        <div><p className={styles.eyebrow}>One complete assessment</p><h2>Clarity. Context.<br />{" "}Your next step.</h2><p className={styles.copy}>A standalone scientific assessment, with professional interpretation and a detailed record of your findings.</p><div className={styles.retailPrice}><span>AED</span> {service.standardPriceFils / 100}</div><p className={styles.duration}>{service.appointmentMinutes}-minute individual consultation</p><a className={styles.primary} href={request}>Request a consultation</a><p className={styles.note}>Contact Coach Mike to discuss suitability and availability.<br />{" "}No payment or booking is taken on this page.</p></div>
        <div className={styles.includedPanel}><h3>Included in your consultation</h3><ul>{["Individual consultation with Coach Mike", "Professional seven-site skinfold assessment", "Body composition and anthropometric analysis", "30-minute Calibre resting metabolic rate recording", "Metabolic fuel utilisation analysis", "Professional interpretation of assessment findings", "Comprehensive downloadable PDF assessment report", "Personalised results email and private results dashboard"].map(item => <li key={item}><Check />{item}</li>)}</ul><p className={styles.note}>Preparation and pre-test rest are arranged separately. The final interpretation depends on assessment quality and suitability.</p></div>
      </section>

      <section className={`${styles.container} ${styles.section} ${styles.faqSection}`} data-sales-section="faq"><div><p className={styles.eyebrow}>Before your assessment</p><h2>A few useful<br />{" "}answers.</h2></div><div>{faqs.map(([question, answer]) => <details className={styles.faq} key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></section>

      <section className={`${styles.container} ${styles.access}`} id="invitation" data-sales-section="access"><div><p className={styles.eyebrow}>Already in touch with Coach Mike?</p><h2>Your invitation.<br />{" "}Your existing account.</h2><p className={styles.copy}>Individual invitations are managed separately from the standard consultation. Existing users can continue with their Elite Pocket PT account.</p></div><div className={styles.accessOptions}><div><h3>Have a consultation invitation?</h3><p>Open the private invitation link shared by Coach Mike, then sign in or create your consultation website account.</p><a className={styles.textLink} href={invitation}>Contact about an invitation</a><Link className={styles.textLink} href="/consultations/register">Consultation registration</Link></div><div><h3>Existing consultation client?</h3><p>Sign in to revisit your released consultation results and download your complete PDF.</p><Link className={styles.textLink} href="/account/consultations">Existing client login</Link></div></div></section>

      <section className={`${styles.container} ${styles.section} ${styles.nextSteps}`} data-sales-section="next-steps"><div><p className={styles.eyebrow}>When you are ready</p><h2>Build on what<br />{" "}you learn.</h2><p className={styles.copy}>Assess. Understand. Take action with Elite Pocket PT. Your consultation is a standalone assessment; personalised nutrition and training support are the next step through separate paid services.</p></div><div className={styles.nextOptions}><article><span className={styles.eyebrow}>Elite Pocket PT app</span><h3>Consistency, every day.</h3><p>A paid app subscription for personalised training, calorie and macronutrient targets, nutrition tracking and progress monitoring.</p><Link href="/#pricing" className={styles.textLink}>Explore the app and current plans</Link></article><article><span className={styles.eyebrow}>VIP personal coaching</span><h3>More individual support.</h3><p>A separate paid coaching service for individually prescribed programmes, personalised nutrition strategies, accountability and ongoing adjustments.</p><a href="mailto:mike@elitepocketpt.com?subject=Personal%20coaching%20enquiry" className={styles.textLink}>Discuss personal coaching</a></article></div></section>
      <footer className={`${styles.container} ${styles.footer}`}><Link href="/" className={styles.footerBrand}>Elite Pocket PT</Link><span>Assess. Understand. Take action.</span><div><Link href="/privacy">Privacy</Link><Link href="/support">Contact</Link></div></footer>
    </main>
  </>;
}
