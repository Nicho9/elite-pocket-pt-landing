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

// Equalise the closed cards only. Each disclosure adds its own content below
// its summary, so opening it never changes another card's height.
function balanceCards(grid: HTMLDivElement | null) {
  if (!grid || typeof ResizeObserver === "undefined") return;
  const cards = Array.from(grid.querySelectorAll<HTMLElement>(":scope > [data-offer]"), card => ({
    card,
    rows: card.querySelectorAll<HTMLElement>(":scope > :not(details, a, button), :scope > details > summary"),
    label: card.querySelector<HTMLElement>(":scope > :is(a, button) > span")!,
    title: card.querySelector<HTMLElement>("h3, h4")!,
  }));

  const align = () => {
    // Read intrinsic boxes only. Adjust margins so the measurements stay stable
    // when fonts, availability, or the width of this comparison change.
    const sizes = cards.map(({ rows, title, label }) => ({
      label: label.getBoundingClientRect().height,
      height: Array.from(rows).reduce((sum, row) => sum + row.getBoundingClientRect().height, 0),
      title: title.getBoundingClientRect().height,
    }));
    const tallest = Math.max(...sizes.map(size => size.height));
    const heading = Math.max(...sizes.map(size => size.title));
    grid.style.setProperty("--label-height", Math.max(...sizes.map(size => size.label)) + "px");
    cards.forEach(({ card }, index) => {
      const extra = tallest - sizes[index].height;
      const afterTitle = Math.min(extra, heading - sizes[index].title);
      card.style.setProperty("--title-space", afterTitle + "px");
      card.style.setProperty("--body-space", (extra - afterTitle) / 2 + "px");
    });
  };

  const observer = new ResizeObserver(align);
  cards.forEach(({ rows, label }) => {
    rows.forEach(row => observer.observe(row));
    observer.observe(label);
  });
  align();
  return () => observer.disconnect();
}

export default function OfferComparison({ placement, idPrefix, headingLevel = 2, availability: provided = {}, routes: paths = {}, onMembership }: Props) {
  // Resolve the request snapshot identically on the server and during hydration.
  const [now, setNow] = useState(0);
  const live = useVipAvailability(!provided.vip);
  const sale = useChallengeWindow();
  const availability: Availability = {
    challenge: provided.challenge ?? sale.challenge,
    vip: provided.vip ?? (live ? { ...live.vip, closed: live.state === "closed" } : undefined),
  };
  const routes = {
    ...paths, ...(!provided.vip && live ? approvedRoutes : {}),
    ...(!provided.challenge && sale.challenge ? { join: offers.challenge.detailsPath } : {}),
  };
  const challenge = resolveCommercialAction("challenge", availability, routes, Math.max(now, sale.challenge?.verifiedAt ?? 0));
  const vip = resolveCommercialAction("vip", availability, routes, Math.max(now, live?.vip.verifiedAt ?? 0));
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
        <div className={styles.grid} ref={balanceCards}>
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
                      <>{usd(offers.challenge.standardCents)}<span> once</span><small>Standard price</small></> :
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
                  <button type="button" className={styles.action} onClick={onMembership}><span>{offers.membership.action}</span></button>
                  : <Link className={styles.action} href="/#get-started"><span>{offers.membership.action}</span></Link>) :
                  !action.enabled && !action.href ?
                  <button type="button" disabled className={styles.action}><span>{action.label}</span></button> :
                  <a className={styles.action} data-alternative={!action.enabled} href={action.href} onClick={event => {
                    if (!action.enabled || id === "membership") return;
                    const time = Math.max(Date.now(), id === "challenge" ? sale.challenge?.verifiedAt ?? 0 : 0);
                    const current = resolveCommercialAction(id, availability, routes, time);
                    if ((id==="vip" && live && !validSnapshot(live,time)) || !current.enabled || current.href !== action.href) {
                      event.preventDefault();
                      setNow(time);
                    }
                  }}><span>{action.label}</span></a>}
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
