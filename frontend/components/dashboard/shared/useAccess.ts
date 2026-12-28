"use client";

// The business's real HotspotPro subscription, from the server (/api/access): trial or paid, the day it
// runs out and how many days are left. When it runs out the captive portal is deactivated.

import { onCustomerPage } from "@/lib/customerPage";
import { useCallback, useEffect, useState } from "react";

/** Flat fee: one router with its own paid-until date. */
export type RouterAccess = { id: string; ip: string; name: string; mode: "trial" | "paid" | "grace" | "locked"; locked: boolean; untilMs: number; graceEndsMs: number };

export type AccessInfo = {
  locked: boolean;
  /** "free": the platform is not charging businesses right now (nothing to pay, nothing locks). */
  mode: "trial" | "paid" | "grace" | "locked" | "free";
  untilMs: number;
  graceEndsMs: number;
  reason: string;
  /** Free because HotspotPro gave this business free access. */
  given?: boolean;
  /** Flat fee: every router with its own date. Only the ones not paid are locked. */
  routers?: RouterAccess[];
  /** Flat fee, and no router to pay for yet. */
  noRouters?: boolean;
  daysLeft: number;
  /** In the 7 days after the end: days left to renew before the Wi-Fi is deactivated. */
  graceDaysLeft?: number;
  memberSince: string | null;
  /** HotspotPro plan set by the platform: "Pro" unlocks premium options. */
  plan?: "Standard" | "Pro";
  /** How it pays: a share of sales (bill after each 30 days) or a flat fee paid ahead. */
  billPlan?: "percent" | "flat";
  /** May change or hide "Powered by": Pro, or bought. */
  ownBrand?: boolean;
  /** One-time extras: "buy" = must be bought first; "off" = not sold, simply works. */
  extras?: Record<"remote" | "balancing" | "brand" | "wishes", "off" | "owned" | "free" | "bill" | "buy">;
};

const EVENT = "hotspotpro:access-changed";

/** Tell every open view to load the subscription again (after a renewal). */
export function accessChanged() {
  asked = null;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

// Several parts of a page want this at the same moment: they share one answer.
let asked: { at: number; answer: Promise<AccessInfo | null> } | null = null;
function askAccess() {
  if (asked && Date.now() - asked.at < 2000) return asked.answer;
  const answer = fetch("/api/access", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<AccessInfo>) : null));
  asked = { at: Date.now(), answer };
  return answer;
}

export function useAccess() {
  const [access, setAccess] = useState<AccessInfo | null>(null);
  useEffect(() => {
    if (onCustomerPage()) return;
    let cancelled = false;
    const load = () =>
      askAccess()
        .then((body) => {
          if (!cancelled && body) setAccess(body);
        })
        .catch(() => undefined);
    load();
    window.addEventListener(EVENT, load);
    // A page left open must notice when a router runs out.
    const timer = window.setInterval(load, 5 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(EVENT, load);
    };
  }, []);
  return access;
}

/** Is this router switched off because it is not paid? (The server decides; this only shows it.) */
export function useRouterLocks() {
  const access = useAccess();
  return useCallback((ip: string) => access?.locked === true || access?.routers?.some((r) => r.ip === ip && r.locked) === true, [access]);
}

export const formatAccessDate = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export function accessStatusLabel(access: AccessInfo | null) {
  if (!access) return "…";
  if (access.locked) return "Deactivated";
  if (access.mode === "free") return access.given ? "Free access" : "Free";
  if (access.noRouters) return "No router yet";
  const off = access.routers?.filter((r) => r.locked).length ?? 0;
  if (off > 0) return `${off} router${off === 1 ? "" : "s"} switched off`;
  if (access.mode === "grace") return "Pay now";
  if (access.mode === "trial") return "Free trial";
  return access.daysLeft <= 7 && access.billPlan !== "percent" ? "Expiring soon" : "Active";
}
