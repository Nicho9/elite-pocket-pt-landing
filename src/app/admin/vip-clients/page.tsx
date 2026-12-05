"use client";

import { useVipCoachingAccess } from "@/lib/vipCoaching/access";
import ManagementState from "../_components/ManagementState";
import VipClientDirectory from "./VipClientDirectory";

export default function VipClientsPage() {
  const access = useVipCoachingAccess();

  if (access.status !== "authorized") return <ManagementState error={access.error} onRetry={access.retry} />;

  return <VipClientDirectory key={access.actorId} client={access.client!} owner={access.actorId} />;
}
