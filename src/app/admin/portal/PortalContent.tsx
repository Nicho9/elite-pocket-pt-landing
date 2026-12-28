"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getAdminContinuation } from "../../../lib/managementNavigation";
import Users from "../Members";

export default function PortalContent(){
  const target=getAdminContinuation(useSearchParams().get("continue"));
  return <>
    {target && target!=="/admin" && <div className="bg-blue-50 p-3 text-center text-sm font-semibold text-blue-800">
      <Link prefetch={false} href={target}>Continue to requested page →</Link>
    </div>}
    <Users />
  </>;
}
