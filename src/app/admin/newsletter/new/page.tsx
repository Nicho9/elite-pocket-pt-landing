import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import NewsletterComposer from "../_components/NewsletterComposer";

export const dynamic = "force-dynamic";

export default async function NewNewsletterCampaignPage({ searchParams }: {
  searchParams: Promise<{ composition?: string; draft?: string }>;
}) {
  const { composition, draft } = await searchParams;
  // Only a confirmed save adds this location; New Campaign links never include it.
  if (typeof draft === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draft)) redirect(`/admin/newsletter/drafts/${draft}`);
  const identity = typeof composition === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(composition) ? composition : randomUUID();
  return <NewsletterComposer key={identity} compositionId={identity} />;
}
