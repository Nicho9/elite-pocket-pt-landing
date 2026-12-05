import { isNewsletterAudience } from "@/lib/newsletterAudience";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import NewsletterComposer from "../_components/NewsletterComposer";

export const dynamic = "force-dynamic";

export default async function NewNewsletterCampaignPage({ searchParams }: {
  searchParams: Promise<{ composition?: string; draft?: string; audience?: string }>;
}) {
  const { composition, draft, audience } = await searchParams;
  // Only a confirmed save adds this location; New Campaign links never include it.
  if (typeof draft === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draft)) redirect(`/admin/newsletter/drafts/${draft}`);
  if (audience !== undefined && !isNewsletterAudience(audience)) return <p role="alert">Invalid audience selection. Return to Audience Management; no campaign has been created.</p>;
  const identity = typeof composition === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(composition) ? composition : randomUUID();
  return <NewsletterComposer key={identity} compositionId={identity} initialAudience={isNewsletterAudience(audience) ? audience : undefined} />;
}
