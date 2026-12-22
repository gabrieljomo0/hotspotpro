"use client";

// Prices set by the platform (Hotspot Plan, courses, ISP subscription, the Shop) are in the platform's
// payment currency (PAYSTACK_CURRENCY on the server, GHS unless changed). The public /api/site tells
// which; until it answers, GHS is used. Numbers and dates follow the visitor's own locale.

import { useEffect, useState } from "react";

let current = "GHS";
let loading: Promise<string> | null = null;
const listeners = new Set<(c: string) => void>();

function load() {
  loading ??= fetch("/api/site", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : {}))
    .then((d: { currency?: unknown }) => {
      if (typeof d.currency === "string" && /^[A-Z]{3}$/.test(d.currency)) current = d.currency;
      listeners.forEach((fn) => fn(current));
      return current;
    })
    .catch(() => current);
  return loading;
}

/** The platform currency; re-renders the component once it is known. */
export function usePlatformCurrency(): string {
  const [c, setC] = useState(current);
  useEffect(() => {
    listeners.add(setC);
    void load();
    return () => { listeners.delete(setC); };
  }, []);
  return c;
}

/** A price in the platform currency, e.g. GH₵ 450.00, KSh 450.00 or $450.00. */
export function platformMoney(n: number, decimals = 2, currency = current): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: decimals === 0 ? 0 : 2, maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(decimals === 0 ? 0 : 2)}`;
  }
}

/** The currency's short sign for labels, e.g. "GH₵", "$" or "KES". */
export function currencyLabel(currency = current): string {
  try {
    const part = new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency");
    return part?.value ?? currency;
  } catch {
    return currency;
  }
}

/** A number in the visitor's own format (1,000 or 1 000 …). */
export const num = (n: number) => n.toLocaleString(undefined);
