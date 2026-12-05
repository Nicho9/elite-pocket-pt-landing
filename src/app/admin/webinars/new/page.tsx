"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAdminAccess } from "../../_components/useAdminAccess";
import ManagementState from "../../_components/ManagementState";
import { localId } from "../../../../lib/webinarEditorModel";

export default function NewWebinarPage() {
  const access = useAdminAccess();
  const router = useRouter();
  useEffect(() => { if (access.status === "authorized") router.replace(`/admin/webinars/${localId()}`); }, [access.status, router]);
  return <ManagementState error={access.error} onRetry={access.retry} />;
}
