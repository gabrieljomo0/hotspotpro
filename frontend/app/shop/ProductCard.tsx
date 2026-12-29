"use client";

import { Check, Package, ShoppingCart } from "lucide-react";

import { dayText } from "@/lib/dates";
import { money, percentOff, saving, type ShopProduct } from "./shopCart";

/** The shop's grid: two items beside each other on a phone, five on a wide screen. */
export const SHOP_GRID = "grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

export function Photo({ p, size = 40 }: { p: ShopProduct; size?: number }) {
  return p.photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.photoUrl} alt={p.name} className="h-full w-full object-contain" loading="lazy" decoding="async" />
  ) : (
    <Package size={size} className="text-faint" />
  );
}

export function Price({ p, big }: { p: ShopProduct; big?: boolean }) {
  if (p.soon) return <p className="text-sm font-semibold text-muted" data-testid="shop-soon">Price coming soon</p>;
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className={`font-black text-ink ${big ? "text-3xl" : "text-lg"}`}>{money(p.price)}</span>
        {p.oldPrice && <span className="text-sm text-muted line-through">{money(p.oldPrice)}</span>}
      </p>
      {saving(p) > 0 && <p className="text-xs font-bold text-red-700" data-testid="shop-save">You save {money(saving(p))}</p>}
      {p.promoUntil && <p className="text-xs font-semibold text-muted">Offer ends {dayText(p.promoUntil)}</p>}
    </div>
  );
}

export const StockTag = ({ p }: { p: ShopProduct }) => p.soon ? null : (
  <span className={`text-xs font-semibold ${p.inStock ? "text-emerald-700" : "text-muted"}`}>{p.inStock ? "In stock" : "Out of stock"}</span>
);

export function ProductCard({ p, inCart, added, late = 0, onOpen, onAdd }: { p: ShopProduct; inCart: number; added: boolean; late?: number; onOpen: () => void; onAdd: () => void }) {
  return (
    <article data-testid="shop-product" style={{ animationDelay: `${late}ms` }} className="hp-rise group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-shadow hover:shadow-[0_10px_28px_rgba(26,26,26,0.12)]">
      <button type="button" onClick={onOpen} className="flex aspect-square w-full items-center justify-center overflow-hidden bg-white p-4" aria-label={`See ${p.name}`}>
        <span className="flex h-full w-full items-center justify-center transition-transform duration-300 group-hover:scale-105"><Photo p={p} /></span>
      </button>
      {percentOff(p) > 0 && <span className="absolute left-2 top-2 rounded bg-red-600 px-2 py-1 text-xs font-bold text-white" data-testid="shop-off">{p.promo ? "Promo " : ""}-{percentOff(p)}%</span>}
      <div className="flex flex-1 flex-col border-t border-line-soft p-3">
        <p className="truncate text-xs text-muted">{p.brand || p.category}</p>
        <button type="button" onClick={onOpen} className="mt-0.5 flex min-h-10 items-start text-left text-sm font-semibold leading-5 hover:underline"><span className="line-clamp-2">{p.name}</span></button>
        <div className="mt-2"><Price p={p} /></div>
        <StockTag p={p} />
        <div className="mt-auto pt-3">
          {p.inStock ? (
            <button type="button" onClick={onAdd} data-testid="shop-add" aria-label={`Add ${p.name} to cart`} className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover">
              {added ? <><Check size={16} /> Added</> : <><ShoppingCart size={16} /> {inCart > 0 ? `Add (${inCart})` : "Add to cart"}</>}
            </button>
          ) : (
            <button type="button" onClick={onOpen} data-testid="shop-more" className="h-10 w-full rounded-lg border border-line-strong text-sm font-bold hover:bg-soft">View details</button>
          )}
        </div>
      </div>
    </article>
  );
}

/** Grey shapes where the next items will be. */
export function CardShapes({ n = 5 }: { n?: number }) {
  return Array.from({ length: n }, (_, i) => (
    <div key={i} aria-hidden className="animate-pulse overflow-hidden rounded-xl border border-line bg-surface">
      <div className="aspect-square bg-soft" />
      <div className="space-y-2 p-3"><div className="h-3 w-1/3 rounded bg-soft" /><div className="h-4 rounded bg-soft" /><div className="h-4 w-2/3 rounded bg-soft" /><div className="h-10 rounded-lg bg-soft" /></div>
    </div>
  ));
}
