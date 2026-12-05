import { encodeRecovery, decodeRecovery } from "./recoveryCodec";
/** Tab-local, administrator-scoped recovery. No tokens or credentials are stored. */
export class CoachingStore<T> {
  private listeners = new Set<() => void>();
  private value: T;
  warning = "";
  constructor(readonly key: string, initial: T, private storage?: Pick<Storage, "getItem" | "setItem">) {
    this.value = initial;
    try {
      const raw = storage?.getItem(key);
      if (raw) {
        const saved = decodeRecovery(raw) as { version?: number; key?: string; value?: T };
        if (saved.version === 1 && saved.key === key) {
          if (saved.value === undefined) throw new Error("Invalid recovery value");
          this.value = saved.value;
        }
      }
    } catch (error) { this.warning = recoveryError(error); }
  }
  get = () => this.value;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  set = (value: T | ((previous: T) => T)) => {
    this.value = typeof value === "function" ? (value as (previous: T) => T)(this.value) : value;
    try {
      if (!this.storage) throw new Error("Storage unavailable");
      this.storage.setItem(this.key, encodeRecovery({ version: 1, key: this.key, value: this.value }));
      this.warning = ""; // A transient error must not remain after recovery succeeds.
    } catch (error) { this.warning = recoveryError(error); }
    for (const listener of this.listeners) listener();
  };
}
function recoveryError(error: unknown) {
  const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
  const reason = name === "QuotaExceededError" ? "Browser storage is full" : "Browser recovery is unavailable";
  return `${reason}. Your draft remains in this tab during navigation and focus changes, but cannot be recovered after closing or reloading it.`;
}
const stores = new Map<string, CoachingStore<unknown>>();
export function coachingStore<T>(owner: string, area: string, initial: T): CoachingStore<T> {
  const key = `elite:vip-coaching:v1:${owner}:${area}`;
  let found = stores.get(key);
  if (!found) {
    let storage: Storage | undefined;
    try { storage = typeof window !== "undefined" ? window.sessionStorage : undefined; } catch { /* memory remains available */ }
    found = new CoachingStore<unknown>(key, initial, storage);
    stores.set(key, found);
  }
  return found as CoachingStore<T>;
}
