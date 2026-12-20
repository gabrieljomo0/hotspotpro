"use client";

// Signed-in pages (dashboard, super admin, agent dashboard): sign the person out after 30 minutes with no
// clicks, typing, touches or scrolling, and never show a signed-in page again from the browser's Back /
// Forward memory after the sign-in has ended. The server enforces the same 30 minutes (IDLE_SECONDS in
// backend auth.ts): this page tells it "still active" every few minutes while the person is using it;
// background refreshes do not count.

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { signOutIdle } from "@/lib/signOut";

export const IDLE_MINUTES = 30;
const IDLE_MS = IDLE_MINUTES * 60 * 1000;
const PING_EVERY_MS = 4 * 60 * 1000;
const LAST_ACTIVE_KEY = "hotspotpro:last-active"; // shared by every open tab
const GUARDED = /^\/(dashboards|super-admin|agent-portal\/[^/]+)(\/|$)/;

const readLast = () => Number(localStorage.getItem(LAST_ACTIVE_KEY)) || 0;

export function IdleGuard() {
  const path = usePathname() ?? "";
  const guarded = GUARDED.test(path);

  useEffect(() => {
    if (!guarded) return;
    let lastPing = 0;
    let leaving = false;

    const leave = (reason: "idle" | "signed-out") => {
      if (leaving) return;
      leaving = true;
      void signOutIdle(reason, window.location.pathname + window.location.search);
    };
    let asking = false;
    // The server decides: it knows when this sign-in was last active (and a fresh sign-in starts at now).
    const askServer = () => {
      if (asking || leaving) return;
      asking = true;
      void fetch("/api/auth/me", { cache: "no-store" })
        .then(async (r) => {
          if (r.status === 401) {
            const body = (await r.json().catch(() => null)) as { reason?: string } | null;
            leave(body?.reason === "idle" ? "idle" : "signed-out");
          } else if (r.ok && Date.now() - readLast() > IDLE_MS) {
            localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now())); // a new sign-in since the old time
          }
        })
        .catch(() => {})
        .finally(() => {
          asking = false;
        });
    };
    const ping = () => {
      lastPing = Date.now();
      void fetch("/api/auth/activity", { method: "POST" })
        .then((r) => {
          if (r.status === 401) askServer();
        })
        .catch(() => {});
    };
    const idleNow = () => Date.now() - readLast() > IDLE_MS;
    const active = () => {
      // Back after the limit (a sleeping computer, a tab left open): check with the server first.
      if (idleNow()) return askServer();
      localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
      if (Date.now() - lastPing > PING_EVERY_MS) ping();
    };
    const check = () => {
      if (idleNow()) askServer();
    };
    // Shown again from the browser's Back / Forward memory, or the tab came back into view: ask the server
    // whether the sign-in is still good.
    const recheck = () => askServer();
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) recheck();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") recheck();
    };

    active(); // opening a page counts as activity
    const events = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    let moved = 0;
    const onMove = () => {
      if (Date.now() - moved > 30_000) {
        moved = Date.now();
        active();
      }
    };
    events.forEach((e) => window.addEventListener(e, active, { passive: true, capture: true }));
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("pageshow", onShow);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(check, 30_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, active, { capture: true }));
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("pageshow", onShow);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [guarded]);

  return null;
}
