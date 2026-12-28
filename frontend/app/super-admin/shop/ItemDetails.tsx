"use client";

// Super admin → Shop → Items → one item: everything about it on one page, and every button that changes it.

import { useState, type ReactNode } from "react";
import { Archive, ArrowLeft, Camera, Package, Pencil, RotateCcw, Tag, Trash2 } from "lucide-react";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { dayText } from "@/lib/dates";
import { Badge, Card, dangerButton, primaryButton, quietButton } from "../ui";
import { PriceBox, PromoBox, stateOf, type Act, type Product } from "./ItemCards";

const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-2"><dt className="shrink-0 text-muted">{name}</dt><dd className="min-w-0 break-words text-right font-semibold text-ink">{children}</dd></div>
);

export function ItemDetails({ p, all, currency, cash, act, onEdit, onPhoto, onBack }: { p: Product; all: Product[]; currency: string; cash: (n: number) => string; act: Act; onEdit: () => void; onPhoto: (f: File) => void; onBack: () => void }) {
  const [promo, setPromo] = useState(false);
  const state = stateOf(p), button = `${quietButton} inline-flex items-center gap-1.5`;
  const onPromo = !p.starter && !!p.promoPrice && p.priceNow !== p.price;
  const parts = (p.bundle ?? []).map((b) => ({ ...b, item: all.find((x) => x.id === b.productId) }));
  const inBundles = all.filter((x) => x.bundle?.some((b) => b.productId === p.id));
  const s = p.sales;
  return (
    <div data-testid="item-details">
      <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:underline" data-testid="item-back"><ArrowLeft size={15} /> All items</button>
      <Card>
        <div className="grid gap-6 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
          <div>
            <div className="flex h-64 items-center justify-center rounded-xl border border-line bg-white p-4">
              {p.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.photoUrl} alt={p.name} className="h-full w-full object-contain" />
              ) : <Package size={48} className="text-slate-300" />}
            </div>
            <label className={`${button} mt-2 w-full cursor-pointer justify-center`}><Camera size={14} /> {p.photoUrl ? "Change photo" : "Add photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPhoto(f); }} data-testid="item-photo" />
            </label>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={state === "live" ? "green" : state === "soon" ? "amber" : "grey"}>{state === "live" ? "Live" : state === "soon" ? "No price" : "Archived"}</Badge>
              {!p.available && <Badge tone="red">Out of stock</Badge>}
              {onPromo && <Badge tone="red">Promotion on</Badge>}
            </div>
            <h2 className="mt-2 text-xl font-black text-ink md:text-2xl">{p.name}</h2>
            <p className="text-sm text-muted">{[p.brand, p.category].filter(Boolean).join(" · ")}</p>
            {p.starter ? (
              <div className="mt-3 max-w-xs"><PriceBox p={p} currency={currency} onSave={(price) => void act({ action: "price", id: p.id, price }, `${p.name} is ${cash(Number(price))}.${p.show ? "" : " It is still archived."}`)} /><p className="mt-1 text-xs text-muted">Type a price to put it on sale.</p></div>
            ) : (
              <p className="mt-3 text-2xl font-black text-ink" data-testid="item-price">{cash(p.priceNow)}{(onPromo || (p.oldPrice ?? 0) > p.price) && <span className="ml-2 text-base font-semibold text-muted line-through">{cash(onPromo ? p.price : p.oldPrice!)}</span>}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={onEdit} className={`${primaryButton} inline-flex items-center gap-1.5`} data-testid="item-edit"><Pencil size={14} /> Edit</button>
              {!p.starter && <button type="button" onClick={() => setPromo(!promo)} className={button} data-testid="shop-promo"><Tag size={14} /> {p.promoPrice ? "Change promotion" : "Promotion"}</button>}
              {p.show
                ? <button type="button" onClick={() => void act({ action: "show", ids: [p.id], show: false }, `${p.name} is archived. Only you see it.`)} className={button} data-testid="shop-archive"><Archive size={14} /> Archive</button>
                : <button type="button" onClick={() => void act({ action: "show", ids: [p.id], show: true }, `${p.name} is back in the shop${p.starter ? ", without a price" : ""}.`)} className={button} data-testid="shop-restore"><RotateCcw size={14} /> Put in shop</button>}
              {!p.show && <button type="button" onClick={() => confirmThen(`Delete ${p.name} for good? To only take it off the shop, leave it archived.`, "Delete", async () => { await act({ action: "remove", id: p.id }, `${p.name} deleted.`); onBack(); })} className={`${dangerButton} inline-flex items-center gap-1.5`}><Trash2 size={14} /> Delete</button>}
            </div>
            {promo && <div className="mt-3 max-w-sm"><PromoBox p={p} cash={cash} act={act} onClose={() => setPromo(false)} /></div>}
            <h3 className="mt-5 text-sm font-bold text-ink">Description</h3>
            <p className="mt-1 whitespace-pre-line text-sm leading-6 text-ink-2">{p.description || "No description yet. Press Edit to say what it is, what it is for and what is in the box."}</p>
          </div>
        </div>
      </Card>
      <div className="grid gap-x-6 md:grid-cols-2">
        <Card title="Price and stock">
          <dl className="divide-y divide-line-soft text-sm">
            <Row name="Price">{p.starter ? (p.price > 0 ? `Not set (suggested ${cash(p.price)})` : "Not set") : cash(p.price)}</Row>
            {p.oldPrice ? <Row name="Old price">{cash(p.oldPrice)}</Row> : null}
            <Row name="Promotion">{p.promoPrice ? `${cash(p.promoPrice)}${p.promoFrom ? `, from ${dayText(p.promoFrom)}` : ""}${p.promoUntil ? `, until ${dayText(p.promoUntil)}` : ""}${onPromo ? "" : " (not running today)"}` : "None"}</Row>
            <Row name="In stock">{p.left === null || p.left === undefined ? "Not counted" : `${p.left} left`}</Row>
            <Row name="In the shop">{p.show ? (p.starter ? "Yes, as Price coming soon" : "Yes, people can buy it") : "No, archived"}</Row>
          </dl>
        </Card>
        <Card title="Sales">
          <dl className="divide-y divide-line-soft text-sm" data-testid="item-sales">
            <Row name="Ordered">{s?.ordered ?? 0}</Row>
            <Row name="Paid for">{s?.sold ?? 0}</Row>
            <Row name="Money in">{cash(s?.income ?? 0)}</Row>
            <Row name="Last order">{s?.last ? dayText(s.last) : "None yet"}</Row>
            <Row name="Added">{p.createdAt ? dayText(p.createdAt) : "With the first list"}{p.updatedAt ? `, changed ${dayText(p.updatedAt)}` : ""}</Row>
          </dl>
        </Card>
      </div>
      {parts.length > 0 && (
        <Card title="What is in the bundle">
          <ul className="divide-y divide-line-soft text-sm">{parts.map((x) => <li key={x.productId} className="flex justify-between gap-3 py-2"><span><strong>{x.qty} ×</strong> {x.item?.name ?? "An item that was deleted"}</span><span className="whitespace-nowrap">{x.item && !x.item.starter ? cash(x.item.priceNow * x.qty) : "No price"}</span></li>)}</ul>
        </Card>
      )}
      {inBundles.length > 0 && <p className="mb-4 text-sm text-muted">Also part of: {inBundles.map((x) => x.name).join(", ")}</p>}
    </div>
  );
}
