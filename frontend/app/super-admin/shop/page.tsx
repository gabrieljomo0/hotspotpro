"use client";

// Super admin → Shop. The items for sale on the public Shop (/shop) and the orders people place there.
// Buyers pay online (Paystack) or on delivery. Confirm, ship, then move the order along
// (New → Confirmed → Shipped → Delivered). Cancelling puts counted stock back.
// The Shop is switched on or off under Landing menu.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Package, Pencil, Phone, Plus, Search, Trash2, X } from "lucide-react";

import { money } from "@/app/shop/shopCart";
import { Badge, Card, Loading, PageInfo, Table, Td, ago, api, dangerButton, inputClass, primaryButton, quietButton, useApi } from "../ui";

type Product = {
  id: string; name: string; category: string; brand?: string; price: number; oldPrice?: number; description: string;
  photoUrl: string; stock: number | null; starter?: boolean; show: boolean; createdAt: string; hasUpload?: boolean;
};
type OrderItem = { productId: string; name: string; price: number; qty: number; total: number };
type Order = {
  id: string; number: string; createdAt: string; name: string; phone: string; email?: string; region: string; address: string; note?: string;
  items: OrderItem[]; total: number; status: "new" | "confirmed" | "shipped" | "delivered" | "cancelled";
  payment?: { method: "online" | "delivery"; status: "pending" | "paid" | "failed"; channel?: string; amount?: number; paidAt?: string };
};
type Data = { open: boolean; categories: string[]; products: Product[]; orders: Order[]; currency?: string };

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

type Draft = { id?: string; name: string; brand: string; category: string; price: string; oldPrice: string; stock: string; description: string; photoUrl: string; show: boolean };
const emptyDraft = (category: string): Draft => ({ name: "", brand: "", category, price: "", oldPrice: "", stock: "", description: "", photoUrl: "", show: true });

function ProductForm({ draft, categories, onClose, onSaved }: { draft: Draft; categories: string[]; onClose: () => void; onSaved: (text: string) => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setD((x) => ({ ...x, [k]: e.target.value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/super/shop", { method: "POST", body: JSON.stringify({ action: "save", product: d }) });
      onSaved(d.id ? "Saved." : `${d.name} added to the shop.`);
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
            <select aria-label="Or pick a router photo" className={`${inputClass} mt-2`} value={STOCK_PHOTOS.find((s) => d.photoUrl === `/routers/${s}.webp`) ?? ""} onChange={(e) => setD((x) => ({ ...x, photoUrl: e.target.value ? `/routers/${e.target.value}.webp` : x.photoUrl }))}>
              <option value="">Or pick a MikroTik photo</option>
              {STOCK_PHOTOS.map((s) => <option key={s} value={s}>{s}</option>)}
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
              <label className="text-sm font-semibold">Price ({currency})<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.price} onChange={set("price")} required data-testid="shop-form-price" /></label>
              <label className="text-sm font-semibold">Old price<input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={d.oldPrice} onChange={set("oldPrice")} placeholder="optional" /></label>
              <label className="text-sm font-semibold">In stock<input type="number" min={0} step={1} className={`${inputClass} mt-1`} value={d.stock} onChange={set("stock")} placeholder="not counted" data-testid="shop-form-stock" /></label>
            </div>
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

export default function SuperShopPage() {
  const { data, error, reload } = useApi<Data>("/api/super/shop", 30000);
  useCurrency(data?.currency);
  const [tab, setTab] = useState<"orders" | "products">("orders");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState("");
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
    return q ? list.filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q)) : list;
  }, [data, query]);

  async function act(body: Record<string, unknown>, text: string) {
    try {
      await api("/api/super/shop", { method: "POST", body: JSON.stringify(body) });
      setMessage({ ok: true, text });
      await reload();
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
        The starter items are suggestions: visitors see them without a price, and can order one only after you have saved it with your own price (or accepted all prices). Switch the Shop on or off under Landing menu.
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

      {data.products.some((p) => p.starter) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-tint px-4 py-3 text-sm" data-testid="shop-starter">
          <p><strong>{data.products.filter((p) => p.starter).length} items have a suggested price.</strong> They are not on sale until you save each one with your price, or accept them all.</p>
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
            {products.map((p) => (
              <tr key={p.id} data-testid="shop-product-row">
                <Td>
                  <span className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-white p-1">
                      {p.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.photoUrl} alt="" className="h-full w-full object-contain" />
                      ) : <Package size={18} className="text-faint" />}
                    </span>
                    <span className="font-semibold text-ink">{p.name}</span>
                  </span>
                </Td>
                <Td>{p.category}</Td>
                <Td className="font-bold text-ink">{cedis(p.price)}{p.starter && <span className="ml-1.5"><Badge tone="amber">Suggested</Badge></span>}{p.oldPrice ? <span className="ml-1 text-xs font-normal text-muted line-through">{cedis(p.oldPrice)}</span> : null}</Td>
                <Td>{p.stock === null ? "Not counted" : p.stock === 0 ? <Badge tone="red">Out of stock</Badge> : p.stock}</Td>
                <Td>
                  <button type="button" onClick={() => act({ action: "save", product: { ...p, photoUrl: undefined, keepStarter: true, show: !p.show } }, p.show ? `${p.name} hidden.` : `${p.name} is in the shop.`)} className="inline-flex items-center gap-1 text-xs font-semibold" aria-label={p.show ? "Hide" : "Show"}>
                    {p.show ? <><Eye size={14} /> Shown</> : <><EyeOff size={14} /> Hidden</>}
                  </button>
                </Td>
                <Td>
                  <span className="flex gap-1">
                    <button type="button" aria-label={`Edit ${p.name}`} onClick={() => setDraft({ id: p.id, name: p.name, brand: p.brand ?? "", category: p.category, price: String(p.price), oldPrice: p.oldPrice ? String(p.oldPrice) : "", stock: p.stock === null ? "" : String(p.stock), description: p.description, photoUrl: p.photoUrl, show: p.show })} className="rounded-lg p-1.5 text-muted hover:bg-soft"><Pencil size={15} /></button>
                    <button type="button" aria-label={`Remove ${p.name}`} onClick={() => { confirmThen(`Remove ${p.name} from the shop?`, "Remove", () => act({ action: "remove", id: p.id }, `${p.name} removed.`)); }} className={`${dangerButton} px-2 py-1.5`}><Trash2 size={14} /></button>
                  </span>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {draft && (
        <ProductForm
          draft={draft}
          categories={data.categories}
          onClose={() => setDraft(null)}
          onSaved={async (text) => { setDraft(null); setMessage({ ok: true, text }); await reload(); }}
        />
      )}
    </>
  );
}
