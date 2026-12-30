import { connection } from "next/server";
import { enabled, liveMode } from "@/lib/commercial/stripe";
import { Invitation } from "@/app/_components/ManualCheckout";

export const metadata = { referrer: "no-referrer" as const };
export default async function Page() {
  await connection();
  const mode = enabled("vip") ? (liveMode() ? "live" : "sandbox") : null;
  return <Invitation open={mode} />;
}
