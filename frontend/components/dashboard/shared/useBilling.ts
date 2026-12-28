"use client";

// HotspotPro subscription payments (Paystack): the platform price, the saved card or wallet used for
// automatic renewal, and the payments made. From /api/billing.

import { useEffect, useState } from "react";

export type PayPlan = "percent" | "flat";
export type ExtraKey = "remote" | "balancing" | "brand" | "wishes";
export type Bill = { plan: PayPlan; lines: { key: string; label: string; detail: string; amount: number; monthly?: boolean }[]; once: number; monthly: number; credit?: number };
const round2 = (n: number) => Math.round(n * 100) / 100;
/** The server never asks for less than this. */
const MIN_BILL = 1;
/** Money paid before that also covers part of the months. */
export const billCreditUsed = (bill: Bill, months: number) => Math.max(0, Math.min(bill.credit ?? 0, round2(bill.once + bill.monthly * months - MIN_BILL)));
export const billAmount = (bill: Bill, months: number) => round2(bill.once + bill.monthly * months - billCreditUsed(bill, months));
/** The flat fee for some of the routers. */
export function flatBillFor(flat: NonNullable<BillingInfo["flat"]>, count: number): Bill {
  const before = flat.bill.lines.find((l) => l.key === "routers")?.amount ?? 0;
  const amount = round2(count * flat.perRouter);
  return {
    ...flat.bill,
    monthly: round2(flat.bill.monthly - before + amount),
    lines: flat.bill.lines.map((l) => (l.key === "routers" ? { ...l, label: `Flat fee, ${count} router${count === 1 ? "" : "s"}`, amount } : l)),
  };
}

export type BillingInfo = {
  plan: PayPlan;
  /** The ways to pay that are switched on (null = not offered). */
  share: { rate: number; smsPercent: number; bill: Bill; counted: boolean } | null;
  flat: { perRouter: number; routers: number; smsMonthly: number; bill: Bill } | null;
  /** A smaller bill waits for the next month. */
  minBill: number;
  extras: { key: ExtraKey; label: string; price: number; state: "owned" | "free" | "bill" | "buy" }[];
  /** SMS bought from HotspotPro: what is left and what can be bought. Null = not offered here. */
  sms?: { left: number; bundles: { id: string; sms: number; price: number }[] } | null;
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
  payments: Array<{ reference: string; at: string; amount: number; currency: string; months: number; channel: string; auto: boolean; what?: string }>;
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
          // An older server does not send the ways to pay yet.
          if (!cancelled && body) setBilling({ ...{ extras: [], share: null, flat: null }, ...body });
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

/** Total paid, number of payments and the latest one (payments come newest first). */
export function paymentTotals(billing: BillingInfo | null) {
  const payments = billing?.payments ?? [];
  return { total: payments.reduce((sum, p) => sum + p.amount, 0), count: payments.length, last: payments[0] ?? null };
}

/** Paystack's channel name, as owners know it. */
export function paymentChannel(channel: string) {
  if (channel === "mobile_money") return "Mobile Money";
  if (channel === "card") return "Card";
  if (channel === "bank" || channel === "bank_transfer") return "Bank";
  return channel ? channel[0].toUpperCase() + channel.slice(1).replace(/_/g, " ") : "Paystack";
}
