import "server-only";
import { enabled } from "./stripe";
import { rpc } from "../vipCoaching/intakeServer";
import { offers } from "../commercialOffers";
import { transformationWindow } from "../transformationDates";

type BookingWindow = { min: string; max: string; code: string };
export type RegistrationInfo = BookingWindow & { registration: true; checkout: true };
type Decision =
  | { status: 200; verifiedAt: number; data: RegistrationInfo }
  | { status: 410 | 503; data: { registration: false; checkout: false } };

const unavailable = (status: 410 | 503): Decision =>
  ({ status, data: { registration: false, checkout: false } });

// One decision for the request HTML and subsequent no-store checks. The date
// window limits the choice of programme start, not the day of purchase.
export async function registrationAvailability(): Promise<Decision> {
  if (!enabled("challenge")) return unavailable(410);
  try {
    const result = await rpc<BookingWindow>("challenge_ready");
    const { min, max } = transformationWindow();
    if (min > max || result.min !== min || result.max !== max || result.code !== offers.challenge.code)
      return unavailable(410);
    return { status: 200, verifiedAt: Date.now(), data: { registration: true, checkout: true, code: result.code, min, max } };
  } catch {
    return unavailable(503);
  }
}
