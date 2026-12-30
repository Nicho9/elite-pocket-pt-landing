"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { type Snapshot, validSnapshot } from "@/lib/vipCoaching/intake";
import { offers } from "@/lib/commercialOffers";
import styles from "./VipCapacity.module.css";

const VipContext = createContext<Snapshot | null>(null);
export function VipProvider({ initial, children }: { initial: Snapshot | null; children: React.ReactNode }) {
  const [value, setValue] = useState<Snapshot | null>(initial);
  useEffect(() => {
    let stop = false, refreshTimer = 0, expiryTimer = 0, controller: AbortController | undefined;
    async function refresh() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      window.clearTimeout(refreshTimer);
      if (document.hidden) {
        return;
      }
      let delay = 15000;
      try {
        const r = await fetch("/api/vip-coaching/availability", {
          cache: "no-store",
          signal: AbortSignal.any([current.signal, AbortSignal.timeout(6000)]),
        });
        const snapshot = await r.json();
        if (!r.ok || !validSnapshot(snapshot)) throw Error();
        if (stop || current.signal.aborted) return;
        setValue(snapshot);
        window.clearTimeout(expiryTimer);
        const remaining = snapshot.vip.expiresAt - Date.now();
        expiryTimer = window.setTimeout(() => setValue(null), remaining);
        delay = Math.max(1000, remaining - 5000);
      } catch {
        delay = 5000;
      }
      if (!stop && !current.signal.aborted) refreshTimer = window.setTimeout(refresh, delay);
    }
    if (validSnapshot(initial)) {
      const remaining = initial.vip.expiresAt - Date.now();
      expiryTimer = window.setTimeout(() => setValue(null), remaining);
      refreshTimer = window.setTimeout(refresh, Math.max(0, remaining - 5000));
    } else {
      if (initial) expiryTimer = window.setTimeout(() => setValue(null), 0);
      void refresh();
    }
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stop = true;
      controller?.abort();
      clearTimeout(refreshTimer);
      clearTimeout(expiryTimer);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [initial]);
  return <VipContext.Provider value={value}>{children}</VipContext.Provider>;
}

export function useVipAvailability(enabled = true) {
  const value = useContext(VipContext);
  return enabled ? value : null;
}
export default function VipCapacity({ occupied, reserved }: { occupied: number; reserved: number }) {
  const capacity = offers.vip.capacity;
  if (
    !Number.isInteger(occupied) || !Number.isInteger(reserved) || occupied < 0 || reserved < 0 ||
    occupied + reserved > capacity
  ) return null;
  const free = capacity - occupied - reserved;
  return (
    <div className={styles.capacity} data-vip-capacity="" role="group" aria-label="VIP coaching places">
      <div aria-hidden="true" className={styles.slots}>
        {Array.from(
          { length: capacity },
          (_, i) => (
            <span
              key={i}
              data-seat={i < occupied ? "occupied" : i < occupied + reserved ? "reserved" : "available"}
            />
          ),
        )}
      </div>
      <div aria-live="polite" className={styles.legend}>
        <strong>{occupied} taken</strong>
        <span>{reserved} reserved</span>
        <span>{free} available</span>
      </div>
    </div>
  );
}
