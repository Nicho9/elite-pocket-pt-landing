import { connection } from "next/server";
import { registrationAvailability } from "@/lib/commercial/registration";
import { availability } from "@/lib/vipCoaching/intakeServer";
import { ChallengeWindowProvider } from "../6-week-transformation/useChallengeWindow";
import { VipProvider } from "./VipCapacity";

// Only pages with commercial controls need request-time availability.
// Do not turn an upstream failure into a cached offer or a closed announcement.
export default async function CommercialPage({ children, vipOnly = false }: {
  children: React.ReactNode;
  vipOnly?: boolean;
}) {
  await connection();
  const [sale, vip] = await Promise.all([
    vipOnly ? null : registrationAvailability(),
    availability().catch(() => null),
  ]);
  return (
    <VipProvider initial={vip}>
      {sale ? <ChallengeWindowProvider initial={sale.status === 200 ? sale.data : null} verifiedAt={sale.status === 200 ? sale.verifiedAt : 0}>
        {children}
      </ChallengeWindowProvider> : children}
    </VipProvider>
  );
}
