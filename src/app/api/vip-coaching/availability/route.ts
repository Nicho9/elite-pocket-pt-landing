import { availability, handle } from "@/lib/vipCoaching/intakeServer";
export const dynamic = "force-dynamic";
export const GET = () => handle(availability);
