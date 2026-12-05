"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** Each explicit action gets a new route/cache and composition identity. */
export default function NewCampaignLink({ children, className }: { children: ReactNode; className?: string }) {
  const router = useRouter();
  return <Link href="/admin/newsletter/new" prefetch={false} className={className} onNavigate={(event) => {
    event.preventDefault();
    router.push(`/admin/newsletter/new?composition=${crypto.randomUUID()}`);
  }}>{children}</Link>;
}
