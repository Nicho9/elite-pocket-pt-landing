import { displayRevision, offers } from "./commercialOffers";

// Route bindings are reviewed code. Never read a destination from a query string or status response.
export type CommercialRoutes = Partial<Record<"join" | "apply" | "wait", string>>;
type Snapshot = { revision: string; verifiedAt: number; expiresAt: number };
export type Availability = {
  challenge?: Snapshot & {
    ownerApproved: boolean; enrolmentOpen: boolean; seatsAvailable: boolean;
    currency: "USD"; amountCents: number; opensAt: number; closesAt: number;
    accessStartsOn: string; accessEndsOn: string;
  };
  vip?: Snapshot & {
    reconciled: boolean; occupied: number; reserved: number; closed?: boolean; applicationsOpen: boolean; waitingListOpen: boolean;
  };
};
type Action = { label: string; href: string; status: string; enabled: boolean; expiresAt?: number; access?: string };

function fresh(value: Snapshot, now: number) {
  return value.revision === displayRevision && Number.isFinite(value.verifiedAt) &&
    Number.isFinite(value.expiresAt) && value.verifiedAt <= now && now < value.expiresAt;
}
function destination(path?: string) {
  return path && /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(path) &&
    !/^\/(?:api|admin|checkout|login|account|elite-8-week-transformation)(?:\/|$)/.test(path);
}
export function resolveCommercialAction(
  id: "challenge" | "vip", availability: Availability, routes: CommercialRoutes, now: number,
): Action {
  if (id === "challenge") {
    const v = availability.challenge;
    const offer = offers.challenge;
    if (v && fresh(v, now) && v.expiresAt - v.verifiedAt <= 30000 &&
        v.ownerApproved === true && v.enrolmentOpen === true && v.seatsAvailable === true &&
        v.currency === "USD" && v.amountCents === offer.promotionCents &&
        v.opensAt <= now && now < v.closesAt && v.closesAt === offer.closesAt &&
        v.accessStartsOn === offer.startsOn && v.accessEndsOn === offer.endsOn &&
        routes.join === offer.detailsPath) {
      return { status: "Registration open", label: offer.action, href: offer.detailsPath + "#registration",
        enabled: true, expiresAt: Math.min(v.expiresAt, v.closesAt) };
    }
    return { status: "Enrolment closed", label: "Explore Free Webinars", href: "/vip-webinars", enabled: false };
  }
  const v = availability.vip;
  const fallback = { status: "Applications unavailable here", label: "Meet Coach Mike", href: "/#coach-mike", enabled: false };
  if (!v || !fresh(v, now) || v.reconciled !== true || !Number.isInteger(v.occupied) ||
      v.occupied < 0 || v.occupied > offers.vip.capacity) return fallback;
  const reserved = v.reserved;
  if (!Number.isInteger(reserved) || reserved < 0 || reserved + v.occupied > offers.vip.capacity) return fallback;
  if (v.closed) return {...fallback,status:"Applications closed",expiresAt:v.expiresAt};
  const free = offers.vip.capacity - v.occupied - reserved;
  if (free === 0) {
    return v.waitingListOpen === true && routes.wait && destination(routes.wait)
      ? { status: "Currently full", label: offers.vip.waitingAction, href: routes.wait, enabled: true, expiresAt: v.expiresAt }
      : { ...fallback, status: "Currently full", expiresAt: v.expiresAt };
  }
  return v.applicationsOpen === true && routes.apply && destination(routes.apply)
    ? { status: v.occupied + " taken · " + free + " available", label: offers.vip.action, href: routes.apply, enabled: true, expiresAt: v.expiresAt }
    : fallback;
}
