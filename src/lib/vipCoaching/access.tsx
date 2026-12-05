"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabaseClient";

type Access = { status: "checking" | "authorized" | "error"; client: SupabaseClient | null; actorId: string; error: string; retry: () => void };
const Context = createContext<Access | null>(null);
export function useVipCoachingAccess() {
  const access = useContext(Context);
  if (!access) throw new Error("VIP access provider is required.");
  return access;
}

/** Same-identity revalidation keeps children mounted. Identity changes hide them immediately. */
export function VipCoachingAccessProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<Access, "retry">>({ status: "checking", client: null, actorId: "", error: "" });
  useEffect(() => {
    let live = true, revision = 0, verifiedId = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let unsubscribe: (() => void) | undefined;
    const hide = () => { verifiedId = ""; setState({ status: "checking", client: null, actorId: "", error: "" }); };
    try {
      const client = createBrowserSupabaseClient();
      async function verify() {
        const rev = ++revision;
        controller?.abort(); controller = new AbortController();
        try {
          const { data, error } = await client.auth.getSession();
          if (!live || rev !== revision) return;
          if (error || !data.session) { hide(); router.replace("/login"); return; }
          const session = data.session;
          if (verifiedId !== session.user.id) hide();
          // Protected deployments also require their same-origin Vercel authentication cookie.
          const response = await fetch("/api/admin/vip-clients/access", { cache: "no-store", credentials: "same-origin", signal: controller.signal, headers: { Authorization: `Bearer ${session.access_token}` } });
          const payload = await response.json();
          if (!live || rev !== revision) return;
          if (!response.ok || payload.actorId !== session.user.id) throw new Error(payload.error || "Administrator access could not be verified.");
          verifiedId = payload.actorId;
          setState({ status: "authorized", client, actorId: verifiedId, error: "" });
        } catch (error) {
          if (!live || rev !== revision) return;
          verifiedId = "";
          setState({ status: "error", client: null, actorId: "", error: error instanceof Error ? error.message : "Administrator access could not be verified." });
        }
      }
      const listener = client.auth.onAuthStateChange((event, session) => {
        if (!live || event === "INITIAL_SESSION") return;
        ++revision; controller?.abort(); clearTimeout(timer);
        if (!session) { hide(); router.replace("/login"); return; }
        if (session.user.id !== verifiedId) hide();
        // Never await Supabase auth inside its callback.
        timer = setTimeout(() => { void verify(); }, 0);
      });
      unsubscribe = () => listener.data.subscription.unsubscribe();
      void verify();
    } catch {
      timer = setTimeout(() => { if (live) setState({ status: "error", client: null, actorId: "", error: "Administrator access is temporarily unavailable." }); }, 0);
    }
    return () => { live = false; ++revision; clearTimeout(timer); controller?.abort(); unsubscribe?.(); };
  }, [attempt, router]);
  return <Context.Provider value={{ ...state, retry: () => setAttempt(v => v + 1) }}>{children}</Context.Provider>;
}
