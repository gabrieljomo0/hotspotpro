"use client";

// The business's real HotspotPro subscription, from the server (/api/access): trial or paid, the day it
// runs out and how many days are left. When it runs out the captive portal is deactivated.

import { useEffect, useState } from "react";

export type AccessInfo = {
  locked: boolean;
  /** "free": the platform is not charging businesses right now (nothing to pay, nothing locks). */
  mode: "trial" | "paid" | "grace" | "locked" | "free";
  untilMs: number;
  graceEndsMs: number;
  reason: string;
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
  extras?: Record<"remote" | "balancing" | "brand", "off" | "owned" | "free" | "bill" | "buy">;
};

const EVENT = "hotspotpro:access-changed";

/** Tell every open view to load the subscription again (after a renewal). */
export function accessChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function useAccess() {
  const [access, setAccess] = useState<AccessInfo | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/access", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<AccessInfo>) : null))
        .then((body) => {
          if (!cancelled && body) setAccess(body);
        })
        .catch(() => undefined);
    load();
    window.addEventListener(EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(EVENT, load);
    };
  }, []);
  return access;
}

export const formatAccessDate = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export function accessStatusLabel(access: AccessInfo | null) {
  if (!access) return "…";
  if (access.locked) return "Deactivated";
  if (access.mode === "free") return "Free";
  if (access.mode === "grace") return "Pay now";
  if (access.mode === "trial") return "Free trial";
  return access.daysLeft <= 7 && access.billPlan !== "percent" ? "Expiring soon" : "Active";
}
