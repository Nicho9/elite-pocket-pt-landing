"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "../../../lib/supabaseClient";

type Access = {
  status: "checking" | "authorized" | "redirecting" | "error";
  client: SupabaseClient | null;
  error: string;
  path: string;
};

export function useAdminAccess(options: { preserveNewsletterEditor?: boolean } = {}) {
  const preserveNewsletterEditor = options.preserveNewsletterEditor === true;
  const router = useRouter();
  const pathname = usePathname();
  const [attempt, setAttempt] = useState(0);
  const [access, setAccess] = useState<Access>({ status: "checking", client: null, error: "", path: "" });

  useEffect(() => {
    let mounted = true;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    let authorizedUser = "";
    let expiresAt = 0;
    let roleController: AbortController | undefined;
    const publish = (value: Omit<Access, "path">) => {
      if (mounted) setAccess({ ...value, path: pathname });
    };

    try {
      const client = createBrowserSupabaseClient();
      async function verify(eventSession?: Session | null) {
        const currentRevision = ++revision;
        roleController?.abort();
        const controller = new AbortController();
        roleController = controller;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const deadline = new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () => reject(new Error("Access verification cancelled.")), { once: true });
          timeout = setTimeout(() => { controller.abort(); reject(new Error("Access verification timed out.")); }, 10000);
        });
        if (!preserveNewsletterEditor || !authorizedUser) publish({ status: "checking", client: null, error: "" });
        try {
          // Same session + User.role rule as the existing admin pages.
          // Auth events already carry the session. Re-reading it, then letting
          // the role query re-read it again, unnecessarily queues SDK auth locks
          // during login/navigation. Never await an SDK method in its callback.
          const { data, error } = eventSession !== undefined && (!eventSession || (eventSession.expires_at || 0) * 1000 > Date.now())
            ? { data: { session: eventSession }, error: null }
            : await Promise.race([client.auth.getSession(), deadline]);
          if (!mounted || currentRevision !== revision) return;
          if (error) {
            if (error.status === 401 || error.status === 403 || error.name === "AuthSessionMissingError" ||
                ["refresh_token_not_found", "refresh_token_already_used", "session_not_found"].includes(error.code || "")) authorizedUser = "";
            throw error;
          }
          if (!data.session || (preserveNewsletterEditor && (data.session.expires_at || 0) * 1000 <= Date.now())) {
            authorizedUser = "";
            publish({ status: "redirecting", client: null, error: "" });
            router.replace("/login");
            return;
          }
          if (authorizedUser && authorizedUser !== data.session.user.id) {
            authorizedUser = "";
            publish({ status: "checking", client: null, error: "" });
          }
          expiresAt = (data.session.expires_at || 0) * 1000;
          clearTimeout(expiryTimer);
          if (preserveNewsletterEditor) expiryTimer = setTimeout(() => {
            authorizedUser = "";
            publish({ status: "checking", client: null, error: "" });
            void verify();
          }, Math.max(0, expiresAt - Date.now()));
          const session = data.session;
          // A token-bound query retains the exact same server/RLS role check,
          // without a second auth.getSession() inside Supabase's fetch wrapper.
          const roleClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
            accessToken: async () => session.access_token,
          });
          const { data: profile, error: profileError, status: profileStatus } = await Promise.race([
            roleClient.from("User").select("role").eq("id", session.user.id).abortSignal(controller.signal).single(),
            deadline,
          ]);
          if (!mounted || currentRevision !== revision) return;
          if (profileError) {
            if (profileStatus === 401 || profileStatus === 403 || profileError.code === "PGRST116") authorizedUser = "";
            throw profileError;
          }
          if (profile?.role !== "admin") {
            authorizedUser = "";
            publish({ status: "redirecting", client: null, error: "" });
            router.replace("/account");
            return;
          }
          authorizedUser = data.session.user.id;
          publish({ status: "authorized", client, error: "" });
        } catch {
          // A transient network failure must not destroy an already verified,
          // unexpired newsletter session. Every API still authorizes independently.
          if (preserveNewsletterEditor && authorizedUser && expiresAt > Date.now()) return;
          if (currentRevision === revision) publish({ status: "error", client: null, error: "We couldn’t verify administrator access. Please try again." });
        } finally {
          clearTimeout(timeout);
        }
      }
      const { data: listener } = client.auth.onAuthStateChange((event, session) => {
        // Initial verification is already running. A late initial notification
        // must not invalidate it or unmount a newly authorized child guard.
        if (!mounted || event === "INITIAL_SESSION") return;
        if (!session || event === "SIGNED_OUT") {
          authorizedUser = "";
          clearTimeout(timer);
          clearTimeout(expiryTimer);
          roleController?.abort();
          revision += 1;
          publish({ status: "redirecting", client: null, error: "" });
          router.replace("/login");
          return;
        }
        // Schedule outside Supabase's auth callback; never await auth inside it.
        if (preserveNewsletterEditor || event !== "TOKEN_REFRESHED") {
          revision += 1;
          roleController?.abort();
          if (authorizedUser !== session.user.id) authorizedUser = "";
          if (!preserveNewsletterEditor || !authorizedUser) publish({ status: "checking", client: null, error: "" });
          clearTimeout(timer);
          timer = setTimeout(() => { void verify(session); }, 0);
        }
      });
      unsubscribe = () => listener.subscription.unsubscribe();
      void verify();
    } catch {
      publish({ status: "error", client: null, error: "Administrator access is temporarily unavailable." });
    }
    return () => {
      mounted = false;
      revision += 1;
      clearTimeout(timer);
      clearTimeout(expiryTimer);
      roleController?.abort();
      unsubscribe?.();
    };
  }, [attempt, pathname, router, preserveNewsletterEditor]);

  return {
    ...(access.path === pathname ? access : { status: "checking" as const, client: null, error: "" }),
    retry: () => setAttempt((value) => value + 1),
  };
}
