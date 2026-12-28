"use client";

// Super admin → Shop → Items: a card per item, like a seller's page on a marketplace. Tap one to see everything about it
// and change it (ItemDetails). An item without a price gets one here. Ticked items are archived or put back together.

import { useState } from "react";
import { Archive, Package, RotateCcw } from "lucide-react";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { Badge, inputClass, primaryButton, quietButton } from "../ui";

export type Product = {
  id: string; name: string; category: string; brand?: string; price: number; oldPrice?: number; description: string;
  photoUrl: string; stock: number | null; starter?: boolean; show: boolean; createdAt: string; hasUpload?: boolean;
  promoPrice?: number; promoFrom?: string; promoUntil?: string; priceNow: number; available: boolean; updatedAt?: string;
  /** How many can be sold now (a bundle: by its parts); null when not counted. */
  left?: number | null;
  sales?: { ordered: number; sold: number; income: number; last: string }; bundle?: { productId: string; qty: number }[];
};
export type Act = (body: Record<string, unknown>, text: string) => Promise<void>;
/** Live: people can buy it. Coming soon: in the shop without a price. Archived: only here. */
export const stateOf = (p: Product) => (!p.show ? "archived" : p.starter ? "soon" : "live");

/** The price, typed straight into the card: Enter or leaving the box saves it, and puts the item on sale. */
export function PriceBox({ p, currency, onSave }: { p: Product; currency: string; onSave: (price: string) => void }) {
  const now = p.price > 0 ? String(p.price) : "";
  const [v, setV] = useState(p.starter ? "" : now);
  const commit = () => { if (v.trim() && Number(v) > 0 && (p.starter || v !== now)) onSave(v); };
  return (
    <label className="flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-muted focus-within:border-focus">
      {currency}
      <input
        type="number" min={0} step="any" aria-label={`Price of ${p.name}`} data-testid="shop-price" value={v}
        placeholder={p.starter && now ? `e.g. ${now}` : "Type a price"}
        onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="w-full min-w-0 bg-transparent text-sm font-bold text-ink outline-none"
      />
    </label>
  );
}

/** Start, change or end a promotion without opening the form. */
export function PromoBox({ p, cash, act, onClose }: { p: Product; cash: (n: number) => string; act: Act; onClose: () => void }) {
  const [price, setPrice] = useState(p.promoPrice ? String(p.promoPrice) : "");
  const [until, setUntil] = useState(p.promoUntil ?? "");
  const n = Number(price), ok = n > 0 && n < p.price;
  const small = `${inputClass} mt-1 w-full min-w-0 px-2! py-1.5!`;
  return (
    <form className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg bg-soft p-2 text-xs font-semibold" data-testid="promo-box" onSubmit={(e) => { e.preventDefault(); onClose(); void act({ action: "promo", id: p.id, price, until }, `${p.name} is on promotion: ${cash(n)} instead of ${cash(p.price)}.`); }}>
      <label>Promotion price<input type="number" min={0} step="any" required autoFocus value={price} onChange={(e) => setPrice(e.target.value)} className={small} data-testid="promo-price" /></label>
      <label>Last day (optional)<input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={small} data-testid="promo-until" /></label>
      <p className={price && !ok ? "text-red-700" : "font-normal text-muted"} data-testid="promo-words">{!price ? `The price now is ${cash(p.price)}.` : ok ? `Buyers save ${cash(p.price - n)} (${Math.round((1 - n / p.price) * 100)}%).` : `It must be less than ${cash(p.price)}.`}</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!ok} className={`${primaryButton} flex-1 px-2! py-2! text-xs!`} data-testid="promo-save">{p.promoPrice ? "Save" : "Start"}</button>
        {p.promoPrice && <button type="button" className={`${quietButton} px-2! py-2! text-xs!`} onClick={() => { onClose(); void act({ action: "promo", id: p.id, price: "" }, `${p.name} is back to ${cash(p.price)}.`); }} data-testid="promo-end">End it</button>}
        <button type="button" className={`${quietButton} px-2! py-2! text-xs!`} onClick={onClose}>Close</button>
      </div>
    </form>
  );
}

/** One item in the list: what it is, what it costs, how many are left. Tap it for everything else (ItemDetails). */
function ItemCard({ p, currency, cash, ticked, onTick, onOpen, act }: { p: Product; currency: string; cash: (n: number) => string; ticked: boolean; onTick: () => void; onOpen: () => void; act: Act }) {
  const state = stateOf(p), promo = !p.starter && !!p.promoPrice && p.priceNow !== p.price;
  return (
    <article className={`flex min-w-0 flex-col rounded-2xl border bg-surface p-3 ${ticked ? "border-primary ring-1 ring-primary" : "border-line"}`} data-testid="shop-product-row" data-state={state}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex flex-wrap gap-1"><Badge tone={state === "live" ? "green" : state === "soon" ? "amber" : "grey"}>{state === "live" ? "Live" : state === "soon" ? "No price" : "Archived"}</Badge>{promo && <Badge tone="red">Promotion</Badge>}</span>
        <input type="checkbox" checked={ticked} onChange={onTick} aria-label={`Tick ${p.name}`} className="h-5 w-5 shrink-0 accent-current" data-testid="shop-tick" />
      </div>
      <button type="button" onClick={onOpen} className="group mt-2 flex flex-1 flex-col text-left" data-testid="shop-row-name">
        <span className="flex h-32 w-full items-center justify-center rounded-xl bg-white p-2">
          {p.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.photoUrl} alt="" loading="lazy" className={`h-full w-full object-contain ${state === "archived" ? "opacity-60" : ""}`} />
          ) : <Package size={32} className="text-slate-300" />}
        </span>
        <span className="mt-2 line-clamp-2 min-h-10 text-sm font-semibold text-ink group-hover:underline">{p.name}</span>
        <span className="block w-full truncate text-xs text-muted">{[p.brand, p.category].filter(Boolean).join(" · ")}</span>
        {!p.starter && <span className="mt-1.5 block text-base font-black text-ink">{cash(p.priceNow)}{promo && <span className="ml-1.5 text-xs font-semibold text-muted line-through">{cash(p.price)}</span>}</span>}
        <span className="mt-0.5 block text-xs text-muted">{!p.available ? <span className="font-semibold text-red-700">Out of stock</span> : typeof p.left === "number" ? `${p.left} left` : "Stock not counted"}{p.sales?.sold ? ` · ${p.sales.sold} sold` : ""}</span>
      </button>
      {p.starter && <div className="mt-2"><PriceBox p={p} currency={currency} onSave={(price) => void act({ action: "price", id: p.id, price }, `${p.name} is ${cash(Number(price))}.${p.show ? "" : " It is still archived."}`)} /></div>}
    </article>
  );
}

const STEP = 40;
export function ItemCards({ items, currency, cash, onOpen, act }: { items: Product[]; currency: string; cash: (n: number) => string; onOpen: (p: Product) => void; act: Act }) {
  const [limit, setLimit] = useState(STEP);
  const [ticked, setTicked] = useState<string[]>([]);
  // Only what is in the list now counts: an item that left it by a filter is not archived by surprise.
  const chosen = items.filter((p) => ticked.includes(p.id));
  const flip = (id: string) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const move = async (show: boolean) => {
    const ids = chosen.filter((p) => p.show !== show).map((p) => p.id);
    await act({ action: "show", ids, show }, show ? `${ids.length} back in the shop.` : `${ids.length} archived. Only you see them.`);
    setTicked([]);
  };
  const live = chosen.filter((p) => p.show).length;
  return (
    <>
      <div className="mb-3 flex min-h-11 flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5" checked={items.length > 0 && chosen.length === items.length} onChange={(e) => setTicked(e.target.checked ? items.map((p) => p.id) : [])} data-testid="shop-tick-all" /> Tick all {items.length}</label>
        {chosen.length > 0 && <>
          <span className="text-muted">{chosen.length} ticked</span>
          {live > 0 && <button type="button" className={`${quietButton} inline-flex items-center gap-1.5 py-2!`} onClick={() => (live > 1 ? confirmThen(`Take these ${live} items off the shop? You keep them here under Archived.`, "Archive them", () => move(false)) : void move(false))} data-testid="shop-archive-ticked"><Archive size={14} /> Archive {live}</button>}
          {chosen.length > live && <button type="button" className={`${primaryButton} inline-flex items-center gap-1.5 py-2!`} onClick={() => void move(true)} data-testid="shop-restore-ticked"><RotateCcw size={14} /> Put {chosen.length - live} in the shop</button>}
        </>}
      </div>
      {!items.length && <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-12 text-center text-sm text-muted">No items here.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
        {items.slice(0, limit).map((p) => <ItemCard key={p.id} p={p} currency={currency} cash={cash} ticked={ticked.includes(p.id)} onTick={() => flip(p.id)} onOpen={() => onOpen(p)} act={act} />)}
      </div>
      {items.length > limit && (
        <div className="flex flex-wrap items-center justify-center gap-3 p-5 text-sm text-muted">
          Showing {limit} of {items.length}
          <button type="button" className={quietButton} onClick={() => setLimit(limit + STEP)} data-testid="shop-show-more">Show more</button>
        </div>
      )}
    </>
  );
}
