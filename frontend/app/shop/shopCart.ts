"use client";

// The Shop's cart, kept on this device (localStorage) until the order is placed.
// Only product ids and quantities are kept: prices always come from the shop list (and the server).

import { useCallback, useEffect, useState } from "react";

import type { ShopOffer, ShopProduct } from "./shopList";
export { percentOff, saving, type ShopOffer, type ShopProduct } from "./shopList";
export type CartLine = { productId: string; qty: number };

const KEY = "hotspotpro:shop-cart";
const EVENT = "hotspotpro:shop-cart-changed";

/** The shop's currency (the platform's payment currency), set when the shop list loads. */
let shopCurrency = "GHS";
/** A price in the shop's currency, e.g. GH₵ 450.00, KES 450.00 or $450.00. */
export function money(n: number, currency = shopCurrency) {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

function read(): CartLine[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((l) => l && typeof l.productId === "string" && l.qty >= 1).map((l) => ({ productId: l.productId, qty: Math.min(500, Math.round(l.qty)) })) : [];
  } catch {
    return [];
  }
}

function write(lines: CartLine[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    /* storage blocked: the cart lasts until the page closes */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useCart() {
  const [lines, setLines] = useState<CartLine[]>([]);
  useEffect(() => {
    const sync = () => setLines(read());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const setQty = useCallback((productId: string, qty: number) => {
    const cur = read();
    const next = qty <= 0 ? cur.filter((l) => l.productId !== productId) : cur.some((l) => l.productId === productId)
      ? cur.map((l) => (l.productId === productId ? { ...l, qty: Math.min(500, qty) } : l))
      : [...cur, { productId, qty: Math.min(500, qty) }];
    write(next);
  }, []);
  const add = useCallback((productId: string) => {
    const cur = read().find((l) => l.productId === productId);
    setQty(productId, (cur?.qty ?? 0) + 1);
  }, [setQty]);
  const clear = useCallback(() => write([]), []);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  return { lines, add, setQty, clear, count };
}

export type ShopData = {
  open: boolean; categories: string[]; products: ShopProduct[]; payOnline?: boolean;
  /** The Mobile Money PIN message on their phone. */ payPrompt?: boolean; /** Sending the money themselves. */ payTo?: ("momo" | "bank")[];
  planOpen?: boolean; currency?: string; offer?: ShopOffer;
  /** Only the first items, sent with the page; the rest are on their way. */ partial?: boolean;
};

/** The shop's list. `first` is what came with the page, shown until the whole list is here. */
export function useShopProducts(first?: ShopData | null) {
  const [state, setState] = useState<ShopData | null | undefined>(first ?? undefined);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/shop", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        if (d?.currency && /^[A-Z]{3}$/.test(d.currency)) shopCurrency = d.currency;
        setState(d);
      })
      .catch(() => { if (!cancelled) setState((had) => had ?? null); });
    return () => { cancelled = true; };
  }, []);
  return state;
}

