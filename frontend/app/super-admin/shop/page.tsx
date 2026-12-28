"use client";

// Super admin → Shop. The orders people place on the public Shop (/shop) and the items for sale there.
// Tabs: Orders (OrderCards.tsx), Items (ItemCards.tsx, one item in ItemDetails.tsx, the form here), Promotions, Customers, and
// Settings: open or closed (the same switch as under Landing page), the currency, ways to pay and messages about orders.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Package, Plus, Search, Trash2, X } from "lucide-react";

import { money } from "@/app/shop/shopCart";
import { currencyLabel } from "@/lib/platformMoney";
import { ShopOfferCard, type Offer } from "./ShopOfferCard";
import { BrandSelect } from "./BrandSelect";
import { ItemCards, stateOf, type Product } from "./ItemCards";
import { Customers } from "./Customers";
import { ItemDetails } from "./ItemDetails";
import { OrderAlertCard, type OrderAlerts } from "./OrderAlertCard";
import { OrderCards, type Order } from "./OrderCards";
import { Toggle } from "../Toggle";
import { Badge, Card, Loading, PageInfo, Stat, api, inputClass, primaryButton, quietButton, scrollToTop, useApi } from "../ui";

type Data = { open: boolean; pay: { paystack: boolean; momo?: string; bank?: string }; categories: string[]; products: Product[]; orders: Order[]; alerts: OrderAlerts; currency?: string; payCurrency?: string; currencies?: string[]; offer: Offer };

type Tab = "orders" | "products" | "promotions" | "customers" | "settings";
const isState = (p: Product, id: string) => !id || (id === "out" ? stateOf(p) === "live" && !p.available : stateOf(p) === id);

/** The shop's currency, chosen under Settings. */
let currency = "GHS";
const useCurrency = (c?: string) => { if (c && /^[A-Z]{3}$/.test(c)) currency = c; };
const cedis = (n: number, c = currency) => money(n, c);
/** "Ghanaian Cedi (GH₵)" */
const currencyName = (c: string) => { let name = c; try { name = new Intl.DisplayNames(["en"], { type: "currency" }).of(c) ?? c; } catch { /* an old browser: the code */ } return `${name} (${currencyLabel(c) === c ? c : `${currencyLabel(c)}, ${c}`})`; };
/** Product photos already on the site (MikroTik models), to pick instead of uploading. */
const STOCK_PHOTOS = [
  "rb951ui-2hnd", "hap", "hap-lite", "hap-ac", "hap-ac-lite", "hap-ac2", "hap-ac3", "hap-ax2", "hap-ax3", "hap-ax-lite", "hap-ax-s", "map-lite",
  "hex", "hex-s", "hex-lite", "rb2011", "rb3011", "rb4011", "rb5009", "l009", "ccr2004",
  "cap-ac", "cap-ax", "wap", "wap-ac", "wap-ax", "chateau-lte12", "lhg-5-ac", "sxt-lte6",
];

/** Shrinks a picture to fit 640 px and returns it as a JPEG data URL. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file is not a picture."));
      el.src = url;
    });
    const scale = Math.min(1, 640 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Draft = { id?: string; starter?: boolean; suggested?: number; name: string; brand: string; category: string; price: string; oldPrice: string; stock: string; description: string; photoUrl: string; show: boolean; promoPrice: string; promoFrom: string; promoUntil: string; bundle: { productId: string; qty: string }[] };
const emptyDraft = (category: string): Draft => ({ name: "", brand: "", category, price: "", oldPrice: "", stock: "", description: "", photoUrl: "", show: true, promoPrice: "", promoFrom: "", promoUntil: "", bundle: [] });

function ProductForm({ draft, categories, products, onClose, onSaved }: { draft: Draft; categories: string[]; products: Product[]; onClose: () => void; onSaved: (text: string) => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Photos already on the site: the MikroTik ones and every model's own.
  const photos = [...new Map([...STOCK_PHOTOS.map((s) => [`/routers/${s}.webp`, `MikroTik ${s}`] as const), ...products.filter((p) => p.photoUrl.startsWith("/shop/")).map((p) => [p.photoUrl, p.name] as const)])];
  const parts = products.filter((p) => !p.bundle?.length && p.id !== d.id);
  const isBundle = d.category === "Bundles" || d.bundle.length > 0;
  const setPart = (i: number, patch: Partial<Draft["bundle"][number]>) => setD((x) => ({ ...x, bundle: x.bundle.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const apart = d.bundle.reduce((s, b) => s + (products.find((p) => p.id === b.productId)?.priceNow ?? 0) * (Number(b.qty) || 0), 0);
  const noPrice = d.bundle.filter((b) => products.find((p) => p.id === b.productId)?.starter).length;
  const set = (k: Exclude<keyof Draft, "bundle">) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setD((x) => ({ ...x, [k]: e.target.value }));

  // A suggested item can be corrected first and priced later.
  const noPriceYet = !!d.starter && !(Number(d.price) > 0);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/super/shop", { method: "POST", body: JSON.stringify({ action: "save", product: { ...d, keepStarter: noPriceYet } }) });
      onSaved(noPriceYet ? `${d.name} saved. It goes on sale when you give it a price.` : d.id ? "Saved." : `${d.name} added to the shop.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-2xl overflow-auto rounded-2xl bg-surface p-5" data-testid="shop-product-form">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{d.id ? "Edit item" : "Add an item"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-muted hover:bg-soft"><X size={18} /></button>
        </div>
        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <div>
            <div className="flex h-44 items-center justify-center overflow-hidden rounded-xl border border-line bg-white p-2">
              {d.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={d.photoUrl} alt="" className="h-full w-full object-contain" />
              ) : (
                <Package size={36} className="text-faint" />
              )}
            </div>
            <label className={`${quietButton} mt-2 block cursor-pointer text-center`}>
              Upload photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try { const url = await shrink(f); setD((x) => ({ ...x, photoUrl: url })); } catch (err) { setError((err as Error).message); }
                }}
              />
            </label>
            <select aria-label="Or pick a photo on the site" className={`${inputClass} mt-2`} value={photos.some(([u]) => u === d.photoUrl) ? d.photoUrl : ""} onChange={(e) => setD((x) => ({ ...x, photoUrl: e.target.value || x.photoUrl }))}>
              <option value="">Or pick a photo on the site</option>
              {photos.map(([u, name]) => <option key={u} value={u}>{name}</option>)}
            </select>
            {d.photoUrl && <button type="button" onClick={() => setD((x) => ({ ...x, photoUrl: "" }))} className="mt-1 text-xs font-semibold text-muted underline">Remove photo</button>}
          </div>
          <div className="grid gap-3">
            <label className="text-sm font-semibold">Name<input className={`${inputClass} mt-1`} value={d.name} onChange={set("name")} required maxLength={120} placeholder="e.g. MikroTik hAP ax3" data-testid="shop-form-name" /></label>
            <div className="grid grid-cols-2 gap-3">
              <BrandSelect value={d.brand} used={products.map((p) => p.brand ?? "").filter(Boolean)} onChange={(brand) => setD((x) => ({ ...x, brand }))} />
              <label className="text-sm font-semibold">Category
                <select className={`${inputClass} mt-1`} value={d.category} onChange={set("category")}>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-semibold">Price ({currencyLabel(currency)})<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.price} onChange={set("price")} required={!d.starter} placeholder={d.suggested ? `e.g. ${d.suggested}` : d.starter ? "add later" : ""} data-testid="shop-form-price" /></label>
              <label className="text-sm font-semibold">In stock<input type="number" min={0} step={1} className={`${inputClass} mt-1`} value={d.stock} onChange={set("stock")} placeholder="not counted" data-testid="shop-form-stock" /></label>
            </div>
            {isBundle && (
              <div className="rounded-lg border border-line p-3" data-testid="shop-form-bundle">
                <p className="text-sm font-semibold">What is in the bundle</p>
                <div className="mt-2 grid gap-2">
                  {d.bundle.map((b, i) => (
                    <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_72px_auto]">
                      <select aria-label="Item in the bundle" className={`${inputClass} col-span-2 sm:col-span-1`} value={b.productId} onChange={(e) => setPart(i, { productId: e.target.value })}>
                        <option value="">Choose an item</option>
                        {parts.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.starter ? "no price yet" : cedis(p.priceNow)}</option>)}
                      </select>
                      <input aria-label="How many" type="number" min={1} max={500} className={inputClass} value={b.qty} onChange={(e) => setPart(i, { qty: e.target.value })} />
                      <button type="button" aria-label="Take out" onClick={() => setD((x) => ({ ...x, bundle: x.bundle.filter((_, j) => j !== i) }))} className="rounded-lg p-2 text-muted hover:bg-soft"><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <button type="button" className={quietButton} onClick={() => setD((x) => ({ ...x, bundle: [...x.bundle, { productId: "", qty: "1" }] }))} data-testid="bundle-add"><Plus size={13} className="inline" /> Add an item</button>
                  {apart > 0 && <span className="text-muted">One by one: <strong>{cedis(apart)}</strong>{noPrice ? ` (${noPrice} with no price yet)` : ""}</span>}
                </div>
              </div>
            )}
            <label className="text-sm font-semibold">Description<textarea className={`${inputClass} mt-1 min-h-24`} value={d.description} onChange={set("description")} maxLength={2000} placeholder="What it is, what it's for, what's in the box" /></label>
            <details open={!!draft.promoPrice || !!draft.oldPrice} className="rounded-lg border border-line px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold">Promotion or old price</summary>
              <div className="mt-3 grid gap-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="col-span-2 text-sm font-semibold sm:col-span-1">Promotion price<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.promoPrice} onChange={set("promoPrice")} placeholder="optional" data-testid="shop-form-promo" /></label>
              <label className="text-sm font-semibold">First day<input type="date" className={`${inputClass} mt-1`} value={d.promoFrom} onChange={set("promoFrom")} disabled={!d.promoPrice} /></label>
              <label className="text-sm font-semibold">Last day<input type="date" className={`${inputClass} mt-1`} value={d.promoUntil} onChange={set("promoUntil")} disabled={!d.promoPrice} data-testid="shop-form-promo-until" /></label>
            </div>
              <label className="text-sm font-semibold">Old price<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.oldPrice} onChange={set("oldPrice")} placeholder="optional" /></label>
              </div>
            </details>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={d.show} onChange={(e) => setD((x) => ({ ...x, show: e.target.checked }))} /> In the shop (untick to archive it)
            </label>
          </div>
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={quietButton}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryButton} data-testid="shop-form-save">{busy ? "Saving…" : d.id ? "Save" : "Add to shop"}</button>
        </div>
      </form>
    </div>
  );
}

export default function SuperShopPage() {
  const { data, error, reload } = useApi<Data>("/api/super/shop", 30000);
  useCurrency(data?.currency);
  const [tab, setTab] = useState<Tab>("orders");
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState("");
  // The link in the text and email about an order (?order=ORD-0001) opens that order.
  useEffect(() => { const n = new URLSearchParams(window.location.search).get("order"); if (n) queueMicrotask(() => setQuery(n)); }, []);
  const [only, setOnly] = useState("");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const orders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data?.orders ?? [];
    return q ? list.filter((o) => `${o.number} ${o.name} ${o.phone} ${o.region} ${o.address}`.toLowerCase().includes(q)) : list;
  }, [data, query]);
  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data?.products ?? [];
    return list.filter((p) => (!q || `${p.name} ${p.brand ?? ""} ${p.category}`.toLowerCase().includes(q))
      && (!category || p.category === category)
      && (!brand || p.brand === brand)
      && isState(p, only));
  }, [data, query, only, category, brand]);
  const brands = useMemo(() => [...new Set((data?.products ?? []).map((p) => p.brand).filter(Boolean))].sort() as string[], [data]);

  async function act(body: Record<string, unknown>, text: string) {
    try {
      await api("/api/super/shop", { method: "POST", body: JSON.stringify(body) });
      setMessage({ ok: true, text });
      await reload();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
  }

  /** The form, filled with an item. A suggestion without a price starts empty. */
  const edit = (p: Product) => setDraft({ id: p.id, starter: p.starter, name: p.name, brand: p.brand ?? "", category: p.category, suggested: p.starter ? p.price : 0, price: !p.starter && p.price > 0 ? String(p.price) : "", promoPrice: p.promoPrice ? String(p.promoPrice) : "", promoFrom: p.promoFrom ?? "", promoUntil: p.promoUntil ?? "", bundle: (p.bundle ?? []).map((b) => ({ productId: b.productId, qty: String(b.qty) })), oldPrice: p.oldPrice ? String(p.oldPrice) : "", stock: p.stock === null ? "" : String(p.stock), description: p.description, photoUrl: p.photoUrl, show: p.show });
  async function changePhoto(p: Product, file: File) {
    try {
      const photoUrl = await shrink(file);
      await act({ action: "save", product: { ...p, photoUrl, keepStarter: true } }, `${p.name} has a new photo.`);
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
  }

  if (!data) return <Loading error={error} />;
  const fresh = data.orders.filter((o) => o.status === "new").length;
  const item = openItem ? data.products.find((p) => p.id === openItem) : undefined;
  const toCheck = data.orders.filter((o) => o.payment?.method === "transfer" && o.payment.status === "pending" && o.payment.saidAt && o.status !== "cancelled").length;
  const live = data.products.filter((p) => stateOf(p) === "live");
  const month = new Date().toISOString().slice(0, 7);
  const paidNow = data.orders.filter((o) => o.payment?.status === "paid" && (o.payment.paidAt ?? "").startsWith(month) && (o.currency ?? currency) === currency).reduce((s, o) => s + (o.payment!.amount ?? o.total), 0);
  const go = (t: Tab) => { setTab(t); setQuery(""); setOpenItem(null); setMessage(null); };
  const pill = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface"}`;
  const TABS: [Tab, string][] = [["orders", `Orders${fresh ? ` · ${fresh} new` : ""}`], ["products", `Items · ${data.products.length}`], ["promotions", "Promotions"], ["customers", "Customers"], ["settings", "Settings"]];
  const prompt = data.pay.paystack && data.payCurrency === currency;
  const promos = data.products.filter((p) => !p.starter && !!p.promoPrice);

  return (
    <>
      <PageInfo>
        Orders: people pay with Mobile Money (the PIN message comes to their phone) or a card through your Paystack account, send the money to your own MoMo or bank account, or pay on delivery. When someone says they sent it, look for the transaction ID on your phone or bank, then press Money received. Confirm, send it out, then mark it delivered.
        Items: tap one to see everything about it and change it. Live means people can buy it. No price means it shows as &quot;Price coming soon&quot; until you type a price. Archived means only you see it here. A bundle is sold as one item and takes its parts out of stock. Promotions: a lower price for one item, or a discount on every online order. Customers: people with a shop account; you can text them or open WhatsApp. Settings: open or close the shop, the currency, and who is told about orders.
      </PageInfo>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TABS.map(([t, name]) => (
          <button key={t} type="button" onClick={() => go(t)} aria-pressed={tab === t} data-testid={`shop-tab-${t}`}
            className={`rounded-full border px-4 py-2 text-sm font-semibold ${tab === t ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface"}`}>{name}</button>
        ))}
        <span className="flex items-center gap-2 text-sm lg:ml-auto"><Badge tone={data.open ? "green" : "grey"}>{data.open ? "Shop is open" : "Shop is closed"}</Badge><Link href="/shop" target="_blank" className="font-semibold underline">See the shop</Link></span>
      </div>
      {message && <p className={`mb-3 rounded-lg px-3 py-2 text-sm ${message.ok ? "bg-tint text-ink" : "bg-red-50 text-red-700"}`} role="status" data-testid="shop-message">{message.text}</p>}

      {(tab === "orders" || tab === "customers") && (
        <label className="mb-4 flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm sm:max-w-sm">
          <Search size={15} className="text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === "orders" ? "Order number, name or phone" : "Name or phone"} className="w-full bg-transparent outline-none" data-testid="shop-search" />
        </label>
      )}

      {tab === "orders" && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="shop-stats">
            <Stat label="To deliver" value={data.orders.filter((o) => o.dueBy).length} />
            <Stat label="Money to check" value={toCheck} />
            <Stat label="Paid this month" value={cedis(paidNow)} />
            <Stat label="Items on sale" value={live.length} hint={live.some((p) => !p.available) ? `${live.filter((p) => !p.available).length} out of stock` : undefined} />
          </div>
          <OrderCards orders={orders} cash={cedis} act={act} searching={!!query.trim()} />
        </>
      )}

      {tab === "products" && (item ? (
        <ItemDetails key={item.id} p={item} all={data.products} currency={currencyLabel(currency)} cash={cedis} act={act} onEdit={() => edit(item)} onPhoto={(f) => void changePhoto(item, f)} onBack={() => { setOpenItem(null); setMessage(null); }} />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
            <label className="col-span-2 flex h-11 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-sm lg:col-span-1">
              <Search size={15} className="text-faint" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search items" className="w-full bg-transparent outline-none" data-testid="shop-search" />
            </label>
            <select aria-label="Category" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Every category</option>
              {data.categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Brand" className={inputClass} value={brand} onChange={(e) => { setBrand(e.target.value); }} data-testid="shop-brand">
              <option value="">Every brand</option>
              {brands.map((b) => <option key={b} value={b}>{b} ({data.products.filter((p) => p.brand === b).length})</option>)}
            </select>
            <button type="button" className={`${quietButton} inline-flex items-center justify-center gap-1.5`} data-testid="shop-add-bundle" onClick={() => setDraft({ ...emptyDraft("Bundles"), bundle: [{ productId: "", qty: "1" }] })}><Plus size={14} /> Make a bundle</button>
            <button type="button" onClick={() => setDraft(emptyDraft(data.categories[0] ?? "Other"))} className={`${primaryButton} inline-flex items-center justify-center gap-1.5`} data-testid="shop-add-product"><Plus size={16} /> Add item</button>
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            {([["", "All"], ["live", "Live"], ["soon", "No price"], ["out", "Out of stock"], ["archived", "Archived"]] as const).map(([id, name]) => (
              <button key={id} type="button" aria-pressed={only === id} onClick={() => setOnly(id)} data-testid={`shop-only-${id || "all"}`} className={pill(only === id)}>
                {name} ({data.products.filter((p) => isState(p, id)).length})
              </button>
            ))}
          </div>
          {only === "soon" && data.products.some((p) => p.show && p.starter && p.price > 0) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-tint px-4 py-3 text-sm" data-testid="shop-starter">
              <p><strong>{data.products.filter((p) => p.show && p.starter && p.price > 0).length} items have a suggested price.</strong> They are not on sale until you save each one with your price, or accept them all.</p>
              <button type="button" className={primaryButton} onClick={() => confirmThen("Sell all these items at the suggested prices? People can order them straight away.", "Sell them", () => act({ action: "acceptPrices" }, "The items are on sale."))}>Accept all prices</button>
            </div>
          )}
          <ItemCards key={`${only}|${category}|${brand}|${query}`} items={products} currency={currencyLabel(currency)} cash={cedis} onOpen={(p) => { setOpenItem(p.id); setMessage(null); scrollToTop(); }} act={act} />
        </>
      ))}

      {tab === "promotions" && (
        <>
          <ShopOfferCard key={JSON.stringify(data.offer)} offer={data.offer} currency={currencyLabel(currency)} onSaved={async (text) => { setMessage({ ok: true, text }); await reload(); }} />
          <h2 className="mb-1 font-bold text-ink">Items on promotion</h2>
          {promos.length ? <ItemCards items={promos} currency={currencyLabel(currency)} cash={cedis} onOpen={(p) => { setTab("products"); setOpenItem(p.id); setMessage(null); scrollToTop(); }} act={act} />
            : <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-12 text-center text-sm text-muted">No item is on promotion. Open an item under Items and press Promotion.</p>}
        </>
      )}

      {tab === "customers" && <Customers query={query} cash={cedis} />}

      {tab === "settings" && (
        <>
          <Card title="The shop">
            <div className="grid gap-5 text-sm lg:grid-cols-2">
              <div className="flex items-center gap-3">
                <Toggle on={data.open} label="Shop open" testId="shop-open" onChange={(on) => (on ? void act({ action: "open", on }, "The shop is open. Everybody can see it.") : confirmThen("Close the shop? Nobody can see it or order until you open it again. Your items and orders stay here.", "Close the shop", () => act({ action: "open", on }, "The shop is closed.")))} />
                <span className="font-semibold">{data.open ? "The shop is open for everybody" : "The shop is closed. Only you see it here"}</span>
              </div>
              <label className="flex flex-wrap items-center gap-2 font-semibold">Prices are in
                <select className={`${inputClass} w-full sm:w-72!`} value={currency} data-testid="shop-currency"
                  onChange={(e) => { const c = e.target.value; confirmThen(`Show every price in the shop in ${currencyName(c)}? The numbers stay the same, they are not converted.`, "Change currency", () => act({ action: "currency", currency: c }, `Prices are now in ${currencyName(c)}.`)); }}>
                  {[...(data.currencies ?? [currency])].sort((a, b) => Number(b === "GHS") - Number(a === "GHS") || currencyName(a).localeCompare(currencyName(b))).map((c) => <option key={c} value={c}>{currencyName(c)}</option>)}
                </select>
              </label>
            </div>
            {data.payCurrency && data.payCurrency !== currency && <p className="mt-4 rounded-xl border border-line bg-tint px-4 py-3 text-sm font-semibold" data-testid="shop-currency-note">Online payment works only in {currencyName(data.payCurrency)}. With prices in {currencyName(currency)}, buyers pay on delivery.</p>}
          </Card>
          <Card title="How buyers pay" action={<Link href="/super-admin/receive-payments" className={quietButton}>Change</Link>}>
            <ul className="grid gap-2 text-sm sm:grid-cols-2" data-testid="shop-ways">
              {([["Mobile Money, PIN on their phone", prompt && data.payCurrency === "GHS", "First choice at checkout"], ["Card", prompt, "On Paystack's page"], [`Send it to your MoMo${data.pay.momo ? ` ${data.pay.momo}` : ""}`, !!data.pay.momo, "You check it and press Money received"], [`Send it to your bank account${data.pay.bank ? ` ${data.pay.bank}` : ""}`, !!data.pay.bank, "You check it and press Money received"], ["On delivery", true, "You call to confirm"]] as [string, boolean, string][]).map(([name, on, sub]) => (
                <li key={name} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2"><span><strong className="block">{name}</strong><span className="text-xs text-muted">{sub}</span></span><Badge tone={on ? "green" : "grey"}>{on ? "On" : "Not set up"}</Badge></li>
              ))}
            </ul>
          </Card>
          <OrderAlertCard alerts={data.alerts} reload={reload} />
        </>
      )}

      {draft && (
        <ProductForm
          draft={draft}
          categories={data.categories}
          products={data.products}
          onClose={() => setDraft(null)}
          onSaved={async (text) => { setDraft(null); setMessage({ ok: true, text }); await reload(); }}
        />
      )}
    </>
  );
}
