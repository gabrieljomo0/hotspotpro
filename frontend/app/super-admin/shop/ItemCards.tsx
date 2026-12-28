"use client";

// Super admin → Shop → Items: a card per item, like a seller's page on a marketplace. Tap the photo to change it,
// type the price, archive it or put it back. Ticked items are archived or put back together.

import { useState } from "react";
import { Archive, Camera, Package, Pencil, RotateCcw, Tag, Trash2 } from "lucide-react";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { dayText } from "@/lib/dates";
import { Badge, inputClass, primaryButton, quietButton } from "../ui";

export type Product = {
  id: string; name: string; category: string; brand?: string; price: number; oldPrice?: number; description: string;
  photoUrl: string; stock: number | null; starter?: boolean; show: boolean; createdAt: string; hasUpload?: boolean;
  promoPrice?: number; promoFrom?: string; promoUntil?: string; priceNow: number; available: boolean; bundle?: { productId: string; qty: number }[];
};
type Act = (body: Record<string, unknown>, text: string) => Promise<void>;
/** Live: people can buy it. Coming soon: in the shop without a price. Archived: only here. */
export const stateOf = (p: Product) => (!p.show ? "archived" : p.starter ? "soon" : "live");

/** The price, typed straight into the card: Enter or leaving the box saves it, and puts the item on sale. */
function PriceBox({ p, currency, onSave }: { p: Product; currency: string; onSave: (price: string) => void }) {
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
function PromoBox({ p, cash, act, onClose }: { p: Product; cash: (n: number) => string; act: Act; onClose: () => void }) {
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

function ItemCard({ p, currency, cash, ticked, onTick, onEdit, onPhoto, act }: { p: Product; currency: string; cash: (n: number) => string; ticked: boolean; onTick: () => void; onEdit: () => void; onPhoto: (f: File) => void; act: Act }) {
  const [promo, setPromo] = useState(false);
  const state = stateOf(p), icon = "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-line-strong px-2.5 text-xs font-bold text-ink-2 hover:bg-soft";
  return (
    <article className={`flex min-w-0 flex-col rounded-2xl border bg-surface p-3 ${ticked ? "border-primary ring-1 ring-primary" : "border-line"}`} data-testid="shop-product-row" data-state={state}>
      <div className="flex items-center justify-between gap-2">
        <Badge tone={state === "live" ? "green" : state === "soon" ? "amber" : "grey"}>{state === "live" ? "Live" : state === "soon" ? "No price" : "Archived"}</Badge>
        <input type="checkbox" checked={ticked} onChange={onTick} aria-label={`Tick ${p.name}`} className="h-5 w-5 accent-current" data-testid="shop-tick" />
      </div>
      <label title="Change the photo" className="group relative mt-2 flex h-32 cursor-pointer items-center justify-center rounded-xl bg-white p-2">
        {p.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.photoUrl} alt="" loading="lazy" className={`h-full w-full object-contain ${state === "archived" ? "opacity-60" : ""}`} />
        ) : <Package size={32} className="text-slate-300" />}
        <span className="absolute bottom-1 right-1 inline-flex items-center gap-1 rounded-md bg-soft px-1.5 py-1 text-[11px] font-semibold text-ink-2 group-hover:text-ink"><Camera size={12} /> {p.photoUrl ? "Change" : "Add photo"}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`Change the photo of ${p.name}`} data-testid="shop-row-photo"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPhoto(f); }} />
      </label>
      <button type="button" onClick={onEdit} className="mt-2 line-clamp-2 min-h-10 text-left text-sm font-semibold text-ink hover:underline" data-testid="shop-row-name">{p.name}</button>
      <p className="mb-2 min-h-4 truncate text-xs text-muted">
        {!p.available ? <span className="font-semibold text-red-700">Out of stock</span>
          : p.promoPrice && p.priceNow !== p.price ? `Promotion: ${cash(p.promoPrice)}${p.promoUntil ? ` until ${dayText(p.promoUntil)}` : ""}`
          : p.stock !== null ? `${p.stock} left` : p.category}
      </p>
      <div className="mt-auto grid grid-cols-[minmax(0,1fr)] gap-2">
        <PriceBox key={`${p.price}-${p.starter ? 1 : 0}`} p={p} currency={currency} onSave={(price) => void act({ action: "price", id: p.id, price }, `${p.name} is ${cash(Number(price))}.${p.show ? "" : " It is still archived."}`)} />
        {promo && <PromoBox p={p} cash={cash} act={act} onClose={() => setPromo(false)} />}
        {state === "live" && !promo && <button type="button" className={`${icon} ${p.promoPrice ? "border-red-600! text-red-700!" : ""}`} onClick={() => setPromo(true)} data-testid="shop-promo"><Tag size={14} /> {p.promoPrice ? "Promotion on" : "Promotion"}</button>}
        <div className="flex flex-wrap gap-2 sm:flex-nowrap">
          {p.show
            ? <button type="button" className={`${icon} flex-1`} onClick={() => void act({ action: "show", ids: [p.id], show: false }, `${p.name} is archived. Only you see it.`)} data-testid="shop-archive"><Archive size={14} /> Archive</button>
            : <button type="button" className={`${primaryButton} inline-flex h-10 basis-full items-center justify-center gap-1.5 whitespace-nowrap px-2! py-0! text-xs! sm:flex-1 sm:basis-0`} onClick={() => void act({ action: "show", ids: [p.id], show: true }, `${p.name} is back in the shop${p.starter ? ", without a price" : ""}.`)} data-testid="shop-restore"><RotateCcw size={14} /> Put in shop</button>}
          <button type="button" aria-label={`Edit ${p.name}`} title="Edit" onClick={onEdit} className={`${icon} ${p.show ? "" : "flex-1 sm:flex-none"}`}><Pencil size={14} /></button>
          {!p.show && <button type="button" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => confirmThen(`Delete ${p.name} for good? To only take it off the shop, leave it archived.`, "Delete", () => act({ action: "remove", id: p.id }, `${p.name} deleted.`))} className={`${icon} flex-1 text-red-600! sm:flex-none`}><Trash2 size={14} /></button>}
        </div>
      </div>
    </article>
  );
}

const STEP = 40;
export function ItemCards({ items, currency, cash, onEdit, onPhoto, act }: { items: Product[]; currency: string; cash: (n: number) => string; onEdit: (p: Product) => void; onPhoto: (p: Product, f: File) => void; act: Act }) {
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
        {items.slice(0, limit).map((p) => <ItemCard key={p.id} p={p} currency={currency} cash={cash} ticked={ticked.includes(p.id)} onTick={() => flip(p.id)} onEdit={() => onEdit(p)} onPhoto={(f) => onPhoto(p, f)} act={act} />)}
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
