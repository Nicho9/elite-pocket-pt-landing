import { redirect } from "next/navigation";
import { forwardCampaign } from "@/lib/marketing/landing";

export default async function Closed({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  redirect(forwardCampaign("/6-week-transformation", await searchParams));
}
