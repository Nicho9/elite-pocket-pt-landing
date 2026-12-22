"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { offers, billingOptions, usd } from "@/lib/commercialOffers";
import { resolveCommercialAction, type Availability, type CommercialRoutes } from "@/lib/resolveCommercialAction";
import VipCapacity, {useVipAvailability} from "./VipCapacity";
import {routes as approvedRoutes, validSnapshot} from "@/lib/vipCoaching/intake";
import { useChallengeWindow } from "../6-week-transformation/useChallengeWindow";
import { CoachingVideo } from "./CoachingVideo";
import styles from "./OfferComparison.module.css";

type Props = {
  placement: "home" | "webinar" | "landing" | "promotion";
  idPrefix: string;
  headingLevel?: 2 | 3;
  availability?: Availability;
  routes?: CommercialRoutes;
  onMembership?: () => void;
};

export default function OfferComparison({ placement, idPrefix, headingLevel = 2, availability: provided = {}, routes: paths = {}, onMembership }: Props) {
  // Restrictive server render. Expire in open tabs and check again on any transactional click.
  const [now, setNow] = useState(0);
  const live = useVipAvailability(!provided.vip);
  const sale = useChallengeWindow(!provided.challenge);
  const availability: Availability = {
    challenge: provided.challenge ?? sale.challenge,
    vip: provided.vip ?? (live ? { ...live.vip, closed: live.state === "closed" } : undefined),
  };
  const routes = {
    ...paths, ...(!provided.vip && live ? approvedRoutes : {}),
    ...(!provided.challenge && sale.challenge ? { join: offers.challenge.detailsPath } : {}),
  };
  const challenge = resolveCommercialAction("challenge", availability, routes, now);
  const vip = resolveCommercialAction("vip", availability, routes, now);
  const expiry = Math.min(challenge.expiresAt ?? Infinity, vip.expiresAt ?? Infinity);
  const hasStatus = Boolean(availability.vip || availability.challenge);
  useEffect(() => {
    if (!hasStatus) return;
    const refresh = () => setNow(Date.now());
    refresh();
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = Number.isFinite(expiry) ? window.setTimeout(refresh, Math.min(2147483647, Math.max(0, expiry - Date.now()))) : undefined;
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [hasStatus, expiry, availability.challenge?.verifiedAt, availability.vip?.verifiedAt]);
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const Title = headingLevel === 2 ? "h3" : "h4";
  return (
    <section className={styles.section} data-placement={placement} aria-labelledby={idPrefix + "-title"}>
      <div className={styles.inner}>
        <Heading id={idPrefix + "-title"} className={styles.heading}>Three Ways to Work With Us</Heading>
        <p className={styles.intro}>Choose the level of support that fits your goals. All prices in USD.</p>
        <div className={styles.grid}>
          {(["membership", "challenge", "vip"] as const).map(id => {
            const offer = offers[id];
            const action = id === "challenge" ? challenge : id === "vip" ? vip : null;
            const title = idPrefix + "-" + id;
            return (
              <article id={placement === "home" && id === "membership" ? "get-started" : undefined} className={styles.card} key={id} data-offer={id} aria-labelledby={title}>
                <p className={styles.status} data-active={action?.enabled ?? true}>{id==="vip" && availability.vip?.applicationsOpen && action?.enabled && action.href===routes.apply ? "Applications open" : action?.status ?? "Available"}</p>
                <Title id={title} className={styles.name}>{offer.name}</Title>
                <p className={styles.audience}>{offer.audience}</p>
                <div className={styles.price}>
                  {id === "membership" ? <>{billingOptions.monthly.price}<span> / month</span>
                    <small>or {billingOptions.annual.price} / year</small></> :
                    id === "challenge" ? challenge.enabled ?
                      <>{usd(offers.challenge.promotionCents)}<span> once</span>
                        <small><s>{usd(offers.challenge.standardCents)}</s> · 50% off with {offers.challenge.code}</small></> :
                      <>{usd(offers.challenge.standardCents)}<span> once</span><small>Standard price · Enrolment closed</small></> :
                    <>{usd(offers.vip.monthlyCents)}<span> / month</span><small>Maximum {offers.vip.capacity} coaching places</small></>}
                </div>
                <div className={styles.capacity}>
                  {id === "challenge" && challenge.enabled && <p className={styles.promo}>{offers.challenge.promo}</p>}
                  {id === "vip" && availability.vip && vip.enabled && (
                    <VipCapacity occupied={availability.vip.occupied} reserved={availability.vip.reserved} />
                  )}
                </div>
                <p className={styles.term}>{offer.commitment}{action?.access && <span className="block">Access from {action.access}</span>}</p>
                <p className={styles.summary}>{offer.summary}</p>
                <p className={styles.support}>{offer.support}</p>
                {!action ? (onMembership ?
                  <button type="button" className={styles.action} onClick={onMembership}>{offers.membership.action}</button>
                  : <Link className={styles.action} href="/#get-started">{offers.membership.action}</Link>) :
                  <a className={styles.action} data-alternative={!action.enabled} href={action.href} onClick={event => {
                    if (!action.enabled || id === "membership") return;
                    const time = Date.now();
                    const current = resolveCommercialAction(id, availability, routes, time);
                    if ((id==="vip" && live && !validSnapshot(live,time)) || !current.enabled || current.href !== action.href) {
                      event.preventDefault();
                      setNow(time);
                    }
                  }}>{action.label}</a>}
                <details className={styles.details}>
                  <summary>{offer.detailsTitle}</summary>
                  <CoachingVideo id={id} />
                  <p>{offer.details}</p>
                  {id === "vip" && !vip.enabled &&
                    <Link href={approvedRoutes.apply} className="underline">Check VIP application availability</Link>}
                  {id === "challenge" && placement !== "landing" &&
                    <Link href={offers.challenge.detailsPath} className="underline">View the six-week challenge</Link>}
                </details>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
