import type { ManagementArea } from "../../../lib/managementNavigation";

export default function ManagementIcon({ area }: { area: ManagementArea | "webinars" | "consultations" }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {area === "admin" && <><rect x="4" y="4" width="10" height="10" rx="2.5" /><rect x="18" y="4" width="10" height="6" rx="2" /><rect x="4" y="18" width="10" height="10" rx="2.5" /><rect x="18" y="14" width="10" height="14" rx="2.5" /></>}
      {area === "vip" && <><circle cx="13" cy="10" r="5" /><path d="M3 27v-3a10 10 0 0 1 20 0v3M23 5a5 5 0 0 1 0 10M26 19a8 8 0 0 1 3 6v2" /></>}
      {area === "newsletter" && <><rect x="3" y="6" width="26" height="20" rx="4" /><path d="m4 9 10 8a3 3 0 0 0 4 0l10-8M4 24l7-7M28 24l-7-7" /></>}
      {area === "webinars" && <><rect x="3" y="4" width="26" height="19" rx="3" /><path d="m13 9 7 4.5-7 4.5V9ZM11 28h10M16 23v5" /></>}
      {area === "consultations" && <><rect x="6" y="5" width="20" height="24" rx="3" /><rect x="11" y="3" width="10" height="5" rx="2" /><path d="M10 18h3l2-5 3 10 2-5h3M11 25h4" /></>}
      {area === "marketing" && <>
        <path d="M4 27V5M4 27h24" />
        <path d="m8 21 7-8 5 4 8-11" />
        <path d="M21 6h7v7" />
      </>}
    </svg>
  );
}
