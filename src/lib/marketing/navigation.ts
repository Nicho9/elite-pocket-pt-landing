"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import type { Period } from "./organic";

const sections = ["overview", "recommendations", "customers", "acquisition", "revenue", "leads", "newsletter", "consultations", "traffic", "behaviour", "webinars", "social", "advertising", "campaigns"] as const;
const periods: Period[] = ["7", "30", "90", "month", "previous", "all", "custom"];
const sorts = ["posts.views", "posts.engagement", "posts.reach", "newest", "oldest"] as const;
export type MarketingNavigation = {
  section: typeof sections[number]; socialTab: "posts" | "overview" | "content"; socialAccount: string;
  socialPeriod: Period; socialFrom: string; socialTo: string; socialSearch: string;
  socialSort: typeof sorts[number]; socialFormat: string; socialUndated: boolean;
  socialPage: number; socialPost: string;
};
export const navigationDefaults: MarketingNavigation = {
  section: "overview", socialTab: "posts", socialAccount: "", socialPeriod: "30",
  socialFrom: "", socialTo: "", socialSearch: "", socialSort: "posts.views",
  socialFormat: "all", socialUndated: true, socialPage: 1, socialPost: "",
};
const keys = Object.keys(navigationDefaults) as (keyof MarketingNavigation)[];
const storageKey = "eppt.marketing.navigation.v1";
const selectionEvent = "eppt-marketing-selection";
const currentQuery = () => window.location.search;
const serverQuery = () => "";
function subscribeSelections(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(selectionEvent, listener);
  return () => { window.removeEventListener("popstate", listener); window.removeEventListener(selectionEvent, listener); };
}
const identifier = (v: string | null) => v && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v) ? v : "";
const date = (v: string | null) => v && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v ? v : "";
export function readMarketingNavigation(query: string): MarketingNavigation {
  const p = new URLSearchParams(query);
  const choice = <T extends string>(key: string, values: readonly T[], fallback: T): T => {
    const value = p.get(key); return values.includes(value as T) ? value as T : fallback;
  };
  const page = Number(p.get("socialPage"));
  const socialAccount = identifier(p.get("socialAccount"));
  // Older account links omitted the overview tab.
  const fallbackTab = p.has("socialTab") || socialAccount ? "overview" : "posts";
  return {
    section: choice("section", sections, "overview"),
    socialTab: choice("socialTab", ["posts", "overview", "content"], fallbackTab),
    socialAccount, socialPeriod: choice("socialPeriod", periods, "30"),
    socialFrom: date(p.get("socialFrom")), socialTo: date(p.get("socialTo")), socialSearch: (p.get("socialSearch") ?? "").slice(0,500),
    socialSort: choice("socialSort", sorts, "posts.views"),
    socialFormat: choice("socialFormat", ["all", "video", "reel", "story", "image", "carousel", "text", "unknown"], "all"),
    socialUndated: p.get("socialUndated") !== "false", socialPage: Number.isSafeInteger(page) && page > 0 && page <= 10000 ? page : 1,
    socialPost: identifier(p.get("socialPost")),
  };
}
export function writeMarketingNavigation(query: string, patch: Partial<MarketingNavigation>): string {
  const p = new URLSearchParams(query), next = { ...readMarketingNavigation(query), ...patch };
  for (const key of keys) {
    // Always retain section so an explicit Overview entry wins over saved preferences.
    const keepPosts = key === "socialTab" && next.socialAccount;
    if (key !== "section" && !keepPosts && next[key] === navigationDefaults[key]) p.delete(key);
    else p.set(key, String(next[key]));
  }
  return p.toString();
}
function remember(query: string) {
  try {
    const p = new URLSearchParams(query), saved = new URLSearchParams();
    for (const key of keys) if (p.has(key)) saved.set(key, p.get(key)!);
    window.sessionStorage.setItem(storageKey, saved.toString());
  } catch { /* URL navigation still works if browser storage is disabled. */ }
}
export function updateMarketingNavigation(patch: Partial<MarketingNavigation>, replace = false) {
  const query = writeMarketingNavigation(window.location.search, patch);
  if (query === window.location.search.slice(1)) return;
  // Next.js integrates the native History API with useSearchParams. This changes
  // only this URL's selections, preserving router history and the admin session.
  window.history[replace ? "replaceState" : "pushState"](null, "", `${window.location.pathname}?${query}${window.location.hash}`);
  remember(query);
  window.dispatchEvent(new Event(selectionEvent));
}
export function useMarketingNavigation() {
  const routerQuery = useSearchParams().toString();
  // Read the actual URL synchronously for same-page selections. Other existing
  // history observers can run before the router search-param context catches up.
  const query = useSyncExternalStore(subscribeSelections, currentQuery, serverQuery);
  useEffect(() => {
    const current = new URLSearchParams(window.location.search);
    const overviewEntry = current.size === 1 && current.get("section") === "overview";
    if (overviewEntry || !keys.some(key => current.has(key))) {
      let saved = "";
      try { saved = window.sessionStorage.getItem(storageKey) ?? ""; } catch { /* Optional preferences. */ }
      const restored = readMarketingNavigation(saved);
      // The management link selects Overview without resetting the member's social filters.
      if (overviewEntry) restored.section = "overview";
      updateMarketingNavigation(restored, true);
    } else remember(current.toString());
  }, [query, routerQuery]);
  return { navigation: readMarketingNavigation(query), updateNavigation: updateMarketingNavigation };
}
