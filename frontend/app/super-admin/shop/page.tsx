"use client";

// Super admin → Shop. The items for sale on the public Shop (/shop) and the orders people place there.
// Buyers pay online (Paystack) or on delivery. Confirm, ship, then move the order along
// (New → Confirmed → Shipped → Delivered). Cancelling puts counted stock back.
// The Shop is switched on or off under Landing menu.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { Camera, Eye, EyeOff, Package, Pencil, Phone, Plus, Search, Trash2, X } from "lucide-react";

import { money } from "@/app/shop/shopCart";
import { dayText } from "@/lib/dates";
import { ShopOfferCard, type Offer } from "./ShopOfferCard";
import { Badge, Card, Loading, PageInfo, Table, Td, ago, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

type Product = {
  id: string; name: string; category: string; brand?: string; price: number; oldPrice?: number; description: string;
  photoUrl: string; stock: number | null; starter?: boolean; show: boolean; createdAt: string; hasUpload?: boolean;
  promoPrice?: number; promoFrom?: string; promoUntil?: string; priceNow: number; available: boolean; bundle?: { productId: string; qty: number }[];
};
type OrderItem = { productId: string; name: string; price: number; qty: number; total: number };
type Order = {
  id: string; number: string; createdAt: string; name: string; phone: string; email?: string; region: string; address: string; note?: string;
  items: OrderItem[]; subtotal?: number; discount?: { label: string; percent: number; amount: number }; total: number; status: "new" | "confirmed" | "shipped" | "delivered" | "cancelled";
  payment?: { method: "online" | "delivery"; status: "pending" | "paid" | "failed"; channel?: string; amount?: number; paidAt?: string };
};
type Data = { open: boolean; categories: string[]; products: Product[]; orders: Order[]; currency?: string; offer: Offer };

/** The shop's currency (the platform's payment currency), from the server. */
let currency = "GHS";
const useCurrency = (c?: string) => { if (c && /^[A-Z]{3}$/.test(c)) currency = c; };
const cedis = (n: number) => money(n, currency);
const STATUS: Record<Order["status"], { label: string; tone: "blue" | "amber" | "green" | "grey" | "red" }> = {
  new: { label: "New", tone: "blue" },
  confirmed: { label: "Confirmed", tone: "amber" },
  shipped: { label: "Shipped", tone: "amber" },
  delivered: { label: "Delivered", tone: "green" },
  cancelled: { label: "Cancelled", tone: "grey" },
};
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
              <label className="text-sm font-semibold">Brand<input className={`${inputClass} mt-1`} value={d.brand} onChange={set("brand")} maxLength={40} placeholder="e.g. MikroTik" /></label>
              <label className="text-sm font-semibold">Category
                <select className={`${inputClass} mt-1`} value={d.category} onChange={set("category")}>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="text-sm font-semibold">Price ({currency})<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.price} onChange={set("price")} required={!d.starter} placeholder={d.suggested ? `e.g. ${d.suggested}` : d.starter ? "add later" : ""} data-testid="shop-form-price" /></label>
              <label className="text-sm font-semibold">Old price<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.oldPrice} onChange={set("oldPrice")} placeholder="optional" /></label>
              <label className="text-sm font-semibold">In stock<input type="number" min={0} step={1} className={`${inputClass} mt-1`} value={d.stock} onChange={set("stock")} placeholder="not counted" data-testid="shop-form-stock" /></label>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="col-span-2 text-sm font-semibold sm:col-span-1">Promotion price<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.promoPrice} onChange={set("promoPrice")} placeholder="optional" data-testid="shop-form-promo" /></label>
              <label className="text-sm font-semibold">First day<input type="date" className={`${inputClass} mt-1`} value={d.promoFrom} onChange={set("promoFrom")} disabled={!d.promoPrice} /></label>
              <label className="text-sm font-semibold">Last day<input type="date" className={`${inputClass} mt-1`} value={d.promoUntil} onChange={set("promoUntil")} disabled={!d.promoPrice} data-testid="shop-form-promo-until" /></label>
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
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={d.show} onChange={(e) => setD((x) => ({ ...x, show: e.target.checked }))} /> Show in the shop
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

/** The price, typed straight into the list: Enter or leaving the box saves it, and puts the item on sale. */
function PriceBox({ p, onSave }: { p: Product; onSave: (price: string) => void }) {
  const now = p.price > 0 ? String(p.price) : "";
  const [v, setV] = useState(p.starter ? "" : now);
  const commit = () => { if (v.trim() && Number(v) > 0 && (p.starter || v !== now)) onSave(v); };
  return (
    <input
      type="number" min={0} step="any" aria-label={`Price of ${p.name}`} data-testid="shop-price" value={v}
      placeholder={p.starter && now ? `e.g. ${now}` : "Price"}
      onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className="h-9 w-28 rounded-lg border border-line bg-surface px-2 text-sm font-bold text-ink outline-none focus:border-focus"
    />
  );
}

/** The item's photo in the list. Tap it to choose another picture, saved straight away. */
function PhotoBox({ p, onPick }: { p: Product; onPick: (file: File) => void }) {
  return (
    <label title="Change the photo" className="group relative flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-line bg-white p-1 focus-within:border-focus hover:border-line-strong">
      {p.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.photoUrl} alt="" loading="lazy" className="h-full w-full object-contain" />
      ) : <Package size={20} className="text-faint" />}
      <span className="absolute bottom-0 right-0 grid h-5 w-5 place-items-center rounded-tl-md bg-soft text-muted group-hover:text-ink"><Camera size={12} /></span>
      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`Change the photo of ${p.name}`} data-testid="shop-row-photo"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
    </label>
  );
}

const PER_PAGE = 60;

export default function SuperShopPage() {
  const { data, error, reload } = useApi<Data>("/api/super/shop", 30000);
  useCurrency(data?.currency);
  const [tab, setTab] = useState<"orders" | "products">("orders");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState("");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [limit, setLimit] = useState(PER_PAGE);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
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
      && (only === "" || (only === "sale" ? !p.starter : only === "unpriced" ? !!p.starter : only === "promo" ? !p.starter && !!p.promoPrice : !p.show)));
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

  return (
    <>
      <PageInfo>
        The items for sale on the public Shop and the orders people place there. Buyers pay online (card or Mobile Money, through
        the platform&apos;s Paystack key) or on delivery; the Payment column shows which. Confirm, ship, then move the order along.
        Items without a price show as &quot;Price coming soon&quot;. Type a price in the list and the item is on sale straight away. Tap a photo to change it, or a name to change anything else; an item can be corrected first and priced later. A promotion price replaces the price between its days, then the price comes back by itself. A bundle is sold as one item and takes its parts out of stock. Switch the Shop on or off under Landing menu.
      </PageInfo>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["orders", "products"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} data-testid={`shop-tab-${t}`}
            className={`rounded-full border px-4 py-2 text-sm font-semibold ${tab === t ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface"}`}>
            {t === "orders" ? `Orders${fresh ? ` · ${fresh} new` : ""}` : `Items for sale · ${data.products.length}`}
          </button>
        ))}
        <Badge tone={data.open ? "green" : "grey"}>{data.open ? "Shop is open" : "Shop is switched off"}</Badge>
        <Link href="/shop" target="_blank" className="text-sm font-semibold underline">Open the shop</Link>
        <label className="ml-auto flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm">
          <Search size={15} className="text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === "orders" ? "Order, name or phone" : "Item name"} className="w-44 bg-transparent outline-none" />
        </label>
        {tab === "products" && (
          <button type="button" onClick={() => setDraft(emptyDraft(data.categories[0] ?? "Other"))} className={`${primaryButton} inline-flex items-center gap-1.5`} data-testid="shop-add-product">
            <Plus size={16} /> Add item
          </button>
        )}
      </div>
      {message && <p className={`mb-3 rounded-lg px-3 py-2 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{message.text}</p>}

      {tab === "products" && (
        <>
          <ShopOfferCard key={JSON.stringify(data.offer)} offer={data.offer} currency={currency} onSaved={async (text) => { setMessage({ ok: true, text }); await reload(); }} />
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <select aria-label="Show" className={inputClass} value={only} onChange={(e) => setOnly(e.target.value)} data-testid="shop-only">
              <option value="">Every item</option>
              <option value="sale">On sale</option>
              <option value="unpriced">Needs a price</option>
              <option value="promo">With a promotion</option>
              <option value="hidden">Hidden</option>
            </select>
            <select aria-label="Category" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Every category</option>
              {data.categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Brand" className={inputClass} value={brand} onChange={(e) => { setBrand(e.target.value); setLimit(PER_PAGE); }} data-testid="shop-brand">
              <option value="">Every brand</option>
              {brands.map((b) => <option key={b} value={b}>{b} ({data.products.filter((p) => p.brand === b).length})</option>)}
            </select>
            <button type="button" className={quietButton} data-testid="shop-add-bundle" onClick={() => setDraft({ ...emptyDraft("Bundles"), bundle: [{ productId: "", qty: "1" }] })}><Plus size={14} className="inline" /> Make a bundle</button>
          </div>
        </>
      )}
      {tab === "products" && data.products.some((p) => p.starter && p.price > 0) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-tint px-4 py-3 text-sm" data-testid="shop-starter">
          <p><strong>{data.products.filter((p) => p.starter && p.price > 0).length} items have a suggested price.</strong> They are not on sale until you save each one with your price, or accept them all.</p>
          <button type="button" className={primaryButton} onClick={() => confirmThen("Sell all these items at the suggested prices? People can order them straight away.", "Sell them", () => act({ action: "acceptPrices" }, "The items are on sale."))}>Accept all prices</button>
        </div>
      )}

      {tab === "orders" ? (
        <Card flush>
          <Table head={["Order", "Buyer", "Deliver to", "Items", "Total", "Payment", "Status", ""]} empty={orders.length ? undefined : "No orders yet."}>
            {orders.map((o) => (
              <Fragment key={o.id}>
                <tr data-testid="shop-order-row">
                  <Td><button type="button" className="font-bold text-ink hover:underline" onClick={() => setOpenOrder(openOrder === o.id ? null : o.id)}>{o.number}</button><p className="text-xs text-faint">{ago(o.createdAt)}</p></Td>
                  <Td><p className="font-semibold text-ink">{o.name}</p><a href={`tel:${o.phone}`} className="inline-flex items-center gap-1 text-xs underline"><Phone size={11} />{o.phone}</a></Td>
                  <Td><p>{o.region}</p><p className="max-w-[220px] truncate text-xs text-muted" title={o.address}>{o.address}</p></Td>
                  <Td>{o.items.reduce((s, i) => s + i.qty, 0)}</Td>
                  <Td className="font-bold text-ink">{cedis(o.total)}</Td>
                  <Td>
                    {o.payment?.status === "paid" ? (
                      <Badge tone="green">Paid online{o.payment.channel === "mobile_money" ? " · MoMo" : o.payment.channel === "card" ? " · card" : ""}</Badge>
                    ) : o.payment?.method === "online" ? (
                      <Badge tone="amber">Not paid yet</Badge>
                    ) : (
                      <Badge tone="grey">On delivery</Badge>
                    )}
                  </Td>
                  <Td>
                    <select aria-label="Order status" value={o.status} onChange={(e) => act({ action: "status", id: o.id, status: e.target.value }, `${o.number} is now ${STATUS[e.target.value as Order["status"]].label.toLowerCase()}.`)} className="rounded-lg border border-line bg-surface px-2 py-1.5 text-xs font-semibold" data-testid="shop-order-status">
                      {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                  </Td>
                  <Td>
                    <button type="button" aria-label={`Delete ${o.number}`} onClick={() => { confirmThen(`Delete order ${o.number}? This cannot be undone.`, "Delete", () => act({ action: "removeOrder", id: o.id }, "Order deleted.")); }} className="rounded-lg p-1.5 text-muted hover:bg-soft"><Trash2 size={15} /></button>
                  </Td>
                </tr>
                {openOrder === o.id && (
                  <tr>
                    <td colSpan={8} className="border-t border-line-soft bg-soft/40 px-4 py-3 text-sm">
                      <ul className="space-y-1">
                        {o.items.map((i) => <li key={i.productId}>{i.qty} × {i.name} at {cedis(i.price)} = <strong>{cedis(i.total)}</strong></li>)}
                      </ul>
                      {o.discount && <p className="mt-1">{o.discount.label}: {o.discount.percent}% off {cedis(o.subtotal ?? 0)} = <strong>-{cedis(o.discount.amount)}</strong></p>}
                      <p className="mt-2 text-muted">{o.address}{o.email ? ` · ${o.email}` : ""}</p>
                      {o.note && <p className="mt-1 text-muted">Note: {o.note}</p>}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </Table>
        </Card>
      ) : (
        <Card flush>
          <Table head={["Item", "Category", "Price", "In stock", "Shown", ""]} empty={products.length ? undefined : "No items yet. Add the routers, access points and switches you sell."}>
            {products.slice(0, limit).map((p) => (
              <tr key={p.id} data-testid="shop-product-row">
                <Td>
                  <span className="flex items-center gap-3">
                    <PhotoBox p={p} onPick={(f) => void changePhoto(p, f)} />
                    <span className="min-w-0">
                      <button type="button" onClick={() => edit(p)} className="text-left font-semibold text-ink hover:underline" data-testid="shop-row-name">{p.name}</button>
                      {p.description && <span className="mt-0.5 line-clamp-2 block max-w-md text-xs text-muted">{p.description}</span>}
                    </span>
                  </span>
                </Td>
                <Td>{p.category}</Td>
                <Td>
                  <PriceBox key={`${p.price}-${p.starter ? 1 : 0}`} p={p} onSave={(price) => act({ action: "price", id: p.id, price }, `${p.name} is ${cedis(Number(price))}.`)} />
                  {p.starter ? <p className="mt-1 text-xs text-muted">Not on sale yet</p>
                    : p.promoPrice ? <p className="mt-1 text-xs font-semibold">{p.priceNow !== p.price ? "Now" : p.promoUntil && p.promoUntil < new Date().toISOString().slice(0, 10) ? "Ended:" : "Later:"} {cedis(p.promoPrice)}{p.promoUntil ? ` until ${dayText(p.promoUntil)}` : ""}</p>
                    : p.oldPrice ? <p className="mt-1 text-xs text-muted line-through">{cedis(p.oldPrice)}</p> : null}
                </Td>
                <Td>{p.stock === null ? (p.available ? "Not counted" : <Badge tone="red">A part is out</Badge>) : p.stock === 0 ? <Badge tone="red">Out of stock</Badge> : p.stock}</Td>
                <Td>
                  <button type="button" onClick={() => act({ action: "save", product: { ...p, photoUrl: undefined, keepStarter: true, show: !p.show } }, p.show ? `${p.name} hidden.` : `${p.name} is in the shop.`)} className="inline-flex items-center gap-1 text-xs font-semibold" aria-label={p.show ? "Hide" : "Show"}>
                    {p.show ? <><Eye size={14} /> Shown</> : <><EyeOff size={14} /> Hidden</>}
                  </button>
                </Td>
                <Td>
                  <span className="flex gap-1">
                    <button type="button" aria-label={`Edit ${p.name}`} onClick={() => edit(p)} className="rounded-lg p-1.5 text-muted hover:bg-soft"><Pencil size={15} /></button>
                    <button type="button" aria-label={`Remove ${p.name}`} onClick={() => { confirmThen(`Remove ${p.name} from the shop?`, "Remove", () => act({ action: "remove", id: p.id }, `${p.name} removed.`)); }} className={`${dangerButton} px-2 py-1.5`}><Trash2 size={14} /></button>
                  </span>
                </Td>
              </tr>
            ))}
          </Table>
          {products.length > limit && (
            <div className="flex flex-wrap items-center justify-center gap-3 border-t border-line-soft p-4 text-sm text-muted">
              Showing {limit} of {products.length}
              <button type="button" className={quietButton} onClick={() => setLimit(limit + PER_PAGE)} data-testid="shop-show-more">Show more</button>
            </div>
          )}
        </Card>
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
