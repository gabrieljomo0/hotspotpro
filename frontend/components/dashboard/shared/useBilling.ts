"use client";

// HotspotPro subscription payments (Paystack): the platform price, the saved card or wallet used for
// automatic renewal, and the payments made. From /api/billing.

import { useEffect, useState } from "react";

export type BillingInfo = {
  enabled: boolean;
  monthlyFee: number;
  currency: string;
  autoRenew: boolean;
  wantsAutoRenew: boolean;
  months: number;
  method: { channel: string; label: string; reusable: boolean } | null;
  lastAttemptAt: string | null;
  lastResult: string | null;
  /** The MoMo number last used (or the owner's phone), offered in the payment form. */
  momoPhone?: string;
  payments: Array<{ reference: string; at: string; amount: number; currency: string; months: number; channel: string; auto: boolean }>;
};

const EVENT = "hotspotpro:billing-changed";

export function billingChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function useBilling() {
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/billing", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<BillingInfo>) : null))
        .then((body) => {
          if (!cancelled && body) setBilling(body);
        })
        .catch(() => undefined);
    load();
    window.addEventListener(EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(EVENT, load);
    };
  }, []);
  return billing;
}

export const billingMoney = (amount: number, currency: string) =>
  `${currency === "GHS" ? "GH₵" : currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
