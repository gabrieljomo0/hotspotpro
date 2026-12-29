"use client";

// Pick items from the Shop for an invoice: tap one to add it, tap again for one more.

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";

import { Photo } from "@/app/shop/ProductCard";
import type { ShopProduct } from "@/app/shop/shopList";
import { TowerLoading } from "@/components/TowerLoader";
import { invoiceCash } from "@/lib/invoicePdf";

export type ShopData = { open: boolean; categories: string[]; products: ShopProduct[]; currency?: string };
const STEP = 40;

export function ShopPicker({ currency, countOf, onPick, onClose }: { currency: string; countOf: (name: string) => number; onPick: (name: string, price: number | null) => void; onClose: () => void }) {
  const [shop, setShop] = useState<ShopData | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [most, setMost] = useState(STEP);

  useEffect(() => {
    let live = true;
    fetch("/api/shop", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<ShopData>) : Promise.reject(new Error())))
      .then((d) => { if (live) setShop(d); })
      .catch(() => { if (live) setFailed(true); });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => { live = false; document.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (shop?.products ?? []).filter((p) => (!category || p.category === category) && words.every((w) => `${p.brand ?? ""} ${p.name} ${p.category}`.toLowerCase().includes(w)));
  }, [shop, query, category]);
  // A price in another currency is not theirs to charge: they type it.
  const priceOf = (p: ShopProduct) => (!p.soon && p.price > 0 && shop?.currency === currency ? p.price : null);

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Pick from the Shop" data-testid="shop-picker" className="flex h-[88dvh] w-full max-w-4xl flex-col rounded-t-2xl bg-surface sm:rounded-2xl">
        <div className="flex items-center justify-between px-5 pt-5">
          <h3 className="text-lg font-bold">Pick from the Shop</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-soft"><X size={18} /></button>
        </div>
        <div className="flex flex-wrap gap-2 px-5 py-4">
          <label className="flex h-11 min-w-0 flex-1 basis-56 items-center gap-2 rounded-xl border border-line px-3">
            <Search size={16} className="shrink-0 text-muted" />
            <input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setMost(STEP); }} placeholder="Search" aria-label="Search the Shop" data-testid="picker-search" className="w-full min-w-0 bg-transparent text-sm outline-none" />
          </label>
          <select value={category} onChange={(e) => { setCategory(e.target.value); setMost(STEP); }} aria-label="Category" className="h-11 max-w-full rounded-xl border border-line bg-surface px-3 text-sm">
            <option value="">All items</option>
            {(shop?.categories ?? []).map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="flex-1 overflow-y-auto border-t border-line-soft p-5">
          {failed || (shop && !shop.open) ? (
            <p className="py-8 text-center text-sm text-muted">{failed ? "The Shop could not be opened. Try again." : "The Shop is closed right now. You can still type your items."}</p>
          ) : !shop ? (
            <TowerLoading className="py-8" />
          ) : found.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">Nothing found. Close this and type the item yourself.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {found.slice(0, most).map((p) => {
                const n = countOf(p.name), price = priceOf(p);
                return (
                  <button key={p.id} type="button" data-testid="picker-item" aria-label={`Add ${p.name}`} onClick={() => onPick(p.name, price)} className={`relative flex flex-col overflow-hidden rounded-xl border text-left ${n ? "border-focus" : "border-line hover:border-line-strong"}`}>
                    <span className="flex h-24 w-full items-center justify-center bg-white p-2"><Photo p={p} size={28} /></span>
                    <span className="flex flex-1 flex-col p-3">
                      <span className="line-clamp-2 text-sm font-semibold leading-5">{p.name}</span>
                      <span className="mt-1 text-xs text-muted">{price === null ? "Type your price" : invoiceCash(price, currency)}</span>
                    </span>
                    {n > 0 && <span className="absolute right-2 top-2 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-on-primary" data-testid="picker-count">{n}</span>}
                  </button>
                );
              })}
            </div>
          )}
          {found.length > most && <button type="button" onClick={() => setMost((m) => m + STEP)} className="mx-auto mt-5 block rounded-xl border border-line px-5 py-2.5 text-sm font-bold hover:bg-soft">Show more</button>}
        </div>
        <div className="border-t border-line-soft p-4"><button type="button" onClick={onClose} data-testid="picker-done" className="h-11 w-full rounded-xl bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover">Done</button></div>
      </div>
    </div>
  );
}
