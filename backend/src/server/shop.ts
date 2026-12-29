// The public Shop: networking equipment (routers, access points, switches, cables…) the super admin
// lists under Super admin → Shop, and the orders people place on /shop. The buyer pays online with
// Paystack (card or Mobile Money, when the platform key is set), sends the money to the shop's own MoMo or
// bank account, or pays on delivery; the super admin confirms and ships.
// Prices always come from the product list on the server, never from the buyer's cart.

import crypto from "node:crypto";
import { addAudit, platformSettings, setPlatformSettings, type ShopOffer, type ShopOrderRecord, type ShopPay, type ShopProductRecord } from "./store";
import { SHOP_MODELS } from "./shopModels";
import { siteView, saveSite, DATA_IMAGE, MAX_DATA_IMAGE } from "./siteSettings";
import { billingCurrency, paystack, paystackEnabled } from "./billing";
import { promptCode, promptPhone, promptReady, promptState, sendPrompt, standInEmail, type PromptOwner, type PromptState } from "./momoPrompt";
import { noteLanded, takePayment } from "./payAccounts";
import { readGps } from "./gps";
import { CURRENCIES } from "./region";

export const SHOP_CATEGORIES = [
  "Bundles", "Routers", "Access points", "Switches", "CPE & wireless bridges", "Starlink", "Mounts & poles",
  "CCTV cameras", "CCTV recorders", "Video intercoms", "Power & UPS", "Cables & accessories", "Home & electronics", "Other",
] as const;
const STATUSES: ShopOrderRecord["status"][] = ["new", "confirmed", "shipped", "delivered", "cancelled"];
const MAX_PRODUCTS = 2000;
const MAX_ORDERS = 50000;
const MAX_QTY = 500;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const money = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n * 100) / 100 : null;
};

export function shopOpen(): boolean {
  return !!siteView().nav.shop;
}
/** Super admin: open or close the shop. The same switch as Shop under Landing page; the other menu items stay as they are. */
export function setShopOpen(on: boolean) {
  saveSite({ nav: { ...siteView().nav, shop: on } });
}

/**
 * Starter items shown until the super admin saves or removes any item (then the saved list is used).
 * Prices are only suggestions (in GH₵, the default payment currency). Until the super admin saves an item, or accepts them
 * all, visitors see it without a price and cannot order it.
 */
const STARTER: Array<[string, string, string, number, string, string]> = [
  // [id, name, category, price, photo, description]
  ["hap-lite", "MikroTik hAP lite", "Routers", 450, "hap-lite", "Small 2.4 GHz router for a shop, kiosk or home hotspot. 4 Ethernet ports."],
  ["hap-ac-lite", "MikroTik hAP ac lite", "Routers", 850, "hap-ac-lite", "Dual-band (2.4 + 5 GHz) router. A good first hotspot router."],
  ["hap-ac2", "MikroTik hAP ac2", "Routers", 1250, "hap-ac2", "Dual-band router with gigabit ports for busy hotspots."],
  ["hap-ax2", "MikroTik hAP ax2", "Routers", 1550, "hap-ax2", "WiFi 6 dual-band router with gigabit ports."],
  ["hap-ax3", "MikroTik hAP ax3", "Routers", 2300, "hap-ax3", "Fast WiFi 6 router with a 2.5 Gb port, for many users."],
  ["rb951ui-2hnd", "MikroTik RB951Ui-2HnD", "Routers", 950, "rb951ui-2hnd", "Popular 2.4 GHz hotspot router with 5 ports and PoE out."],
  ["hex", "MikroTik hEX", "Routers", 1000, "hex", "Wired 5-port gigabit router. Pair it with access points."],
  ["rb4011", "MikroTik RB4011", "Routers", 3600, "rb4011", "10-port gigabit router for large sites, hostels and campuses."],
  ["rb5009", "MikroTik RB5009", "Routers", 3900, "rb5009", "Powerful router with 2.5 Gb and 10 Gb ports for ISPs and campuses."],
  ["ccr2004", "MikroTik CCR2004", "Routers", 7800, "ccr2004", "Cloud core router for ISPs and very busy networks."],
  ["chateau-lte12", "MikroTik Chateau LTE12", "Routers", 3800, "chateau-lte12", "4G LTE router: get online from a SIM card where there is no fibre."],
  ["cap-ac", "MikroTik cAP ac", "Access points", 1350, "cap-ac", "Ceiling access point, dual-band. For classrooms, halls and shops."],
  ["cap-ax", "MikroTik cAP ax", "Access points", 1900, "cap-ax", "WiFi 6 ceiling access point for crowded rooms."],
  ["wap-ac", "MikroTik wAP ac", "Access points", 1500, "wap-ac", "Weatherproof dual-band access point for outdoors."],
  ["wap-ax", "MikroTik wAP ax", "Access points", 1950, "wap-ax", "Weatherproof WiFi 6 access point for outdoor areas."],
  ["lhg-5-ac", "MikroTik LHG 5 ac", "CPE & wireless bridges", 1200, "lhg-5-ac", "5 GHz dish to link two buildings several kilometres apart."],
  ["sxt-lte6", "MikroTik SXT LTE6", "CPE & wireless bridges", 1700, "sxt-lte6", "Outdoor 4G antenna and router for a stronger signal."],
  ["cat6-305", "CAT6 network cable, 305 m box", "Cables & accessories", 1500, "/shop/cable-box", "Outdoor-grade CAT6 cable for linking routers and access points."],
  ["rj45-100", "RJ45 connectors, pack of 100", "Cables & accessories", 120, "/shop/rj45", "CAT6 connectors for making network cables."],
  ["poe-injector", "PoE injector, gigabit", "Power & UPS", 180, "", "Powers an access point over its network cable."],
  ["ups-650", "UPS 650 VA", "Power & UPS", 900, "/shop/ups", "Keeps the router and access points on during short power cuts."],
];
const STARTER_PRODUCTS: ShopProductRecord[] = STARTER.map(([id, name, category, price, photo, description]) => ({
  id: `sp_start_${id}`, name, category, price, description, brand: name.startsWith("MikroTik") ? "MikroTik" : undefined,
  photoUrl: photo ? `${photo.startsWith("/") ? "" : "/routers/"}${photo}.webp` : undefined, stock: null, starter: true, show: true, createdAt: "2026-12-22T00:00:00.000Z",
}));

const mapOf = (list: ShopProductRecord[]) => new Map(list.map((p) => [p.id, p]));
const MODEL_IDS = new Set(SHOP_MODELS.map((p) => p.id));
const UNTOUCHED = new Set<ShopProductRecord>(SHOP_MODELS);
/** The items: the saved ones (or the first suggestions), then the built-in models in their own order, as edited here, without the removed ones. */
const products = (): ShopProductRecord[] => {
  const s = platformSettings();
  const list = s.shopProducts ?? STARTER_PRODUCTS;
  const saved = mapOf(list), gone = new Set(s.shopRemoved ?? []);
  return [...list.filter((p) => !MODEL_IDS.has(p.id)), ...SHOP_MODELS.flatMap((p) => saved.get(p.id) ?? (gone.has(p.id) ? [] : p))];
};
/** What is kept: built-in models nobody edited are left out, so they stay small and get later corrections. */
const toKeep = (list: ShopProductRecord[]) => list.filter((p) => !UNTOUCHED.has(p));

/** The currency of the prices in the Shop. */
export const shopCurrency = () => platformSettings().shopCurrency ?? billingCurrency();
/** The first suggestions are prices asked in Ghana. */
const SUGGESTED_IN = "GHS";
/** Buyers can pay online when Paystack is connected and takes the Shop's currency. */
const payOnline = () => paystackEnabled() && shopCurrency() === billingCurrency();
/** ...and with a PIN prompt straight to their phone (Ghana's networks). */
const payPrompt = () => payOnline() && promptReady();
/** Where buyers can send the money themselves: the shop's own MoMo or bank account. */
export const shopPay = (): ShopPay => platformSettings().shopPay ?? {};
const WAYS = ["momo", "bank"] as const;
type Way = (typeof WAYS)[number];
/** Super admin: the MoMo number and bank account of the shop. An empty number takes it away. */
export function saveShopPay(v: Record<string, unknown>): { pay: ShopPay } | { error: string } {
  const m = (v.momo ?? {}) as Record<string, unknown>, b = (v.bank ?? {}) as Record<string, unknown>;
  const number = text(m.number, 30), account = text(b.account, 40);
  const pay: ShopPay = {};
  if (number) {
    if (!/^\+?[0-9][0-9 ()-]{7,19}$/.test(number)) return { error: "That MoMo number does not look right." };
    pay.momo = { network: text(m.network, 40), number, name: text(m.name, 80) };
    if (!pay.momo.network || !pay.momo.name) return { error: "Enter the network and the name on the MoMo number, so buyers can check it." };
  }
  if (account) {
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]{4,39}$/.test(account)) return { error: "That bank account number does not look right." };
    pay.bank = { bank: text(b.bank, 80), account, name: text(b.name, 80) };
    if (!pay.bank.bank || !pay.bank.name) return { error: "Enter the bank and the name on the account, so buyers can check it." };
  }
  setPlatformSettings({ shopPay: pay });
  return { pay };
}
/** Super admin: what currency the prices are in. The numbers stay as they were typed. */
export function setShopCurrency(v: unknown): { currency: string } | { error: string } {
  if (typeof v !== "string" || !CURRENCIES.includes(v)) return { error: "Choose a currency from the list." };
  setPlatformSettings({ shopCurrency: v });
  return { currency: v };
}

const today = () => new Date().toISOString().slice(0, 10);
const inDates = (from?: string, until?: string) => (!from || from <= today()) && (!until || until >= today());
/** What it costs now: the promotion price while the promotion runs, else the price. */
export const priceNow = (p: ShopProductRecord) => (!p.starter && p.promoPrice && inDates(p.promoFrom, p.promoUntil) ? p.promoPrice : p.price);

/** Can `qty` of this be sold? A bundle also needs every item in it. Returns how many are left (null = not counted). */
function left(p: ShopProductRecord, byId: Map<string, ShopProductRecord>): number | null {
  const counts = [p.stock, ...(p.bundle ?? []).map((b) => {
    const part = byId.get(b.productId);
    return !part ? 0 : part.stock === null ? null : Math.floor(part.stock / b.qty);
  })].filter((n): n is number => n !== null);
  return counts.length ? Math.min(...counts) : null;
}

/** How many of each product an order takes out of stock, counting what is inside bundles. */
function takes(items: ShopOrderRecord["items"]) {
  const out = new Map<string, number>();
  const add = (id: string, n: number) => out.set(id, (out.get(id) ?? 0) + n);
  for (const i of items) {
    add(i.productId, i.qty);
    for (const b of i.parts ?? []) add(b.productId, b.qty * i.qty);
  }
  return out;
}
const moveStock = (list: ShopProductRecord[], items: ShopOrderRecord["items"], sign: 1 | -1) => {
  const n = takes(items);
  return list.map((p) => (n.has(p.id) && p.stock !== null ? { ...p, stock: Math.max(0, p.stock + sign * n.get(p.id)!) } : p));
};

const NO_OFFER: ShopOffer = { on: false, percent: 5, minTotal: 0, label: "Online discount" };
export const shopOffer = (): ShopOffer => platformSettings().shopOffer ?? NO_OFFER;
/** The discount visitors get now, if any. */
const liveOffer = () => { const o = shopOffer(); return o.on && inDates(undefined, o.until) ? o : null; };

export function saveOffer(v: Record<string, unknown>): { offer: ShopOffer } | { error: string } {
  const percent = Number(v.percent), minTotal = v.minTotal === "" || v.minTotal === undefined ? 0 : money(v.minTotal);
  if (!(percent > 0 && percent <= 90)) return { error: "The discount must be from 1 to 90 percent." };
  if (minTotal === null) return { error: "Enter the smallest order as a number, or leave it empty." };
  const until = day(v.until);
  if (until === null) return { error: "That end date does not look right." };
  const offer: ShopOffer = { on: v.on === true, percent: Math.round(percent * 10) / 10, minTotal, until, label: text(v.label, 40) || NO_OFFER.label };
  setPlatformSettings({ shopOffer: offer });
  return { offer };
}
/** A YYYY-MM-DD day, undefined when empty, null when wrong. */
function day(v: unknown): string | undefined | null {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v ? v : null;
}

/** The address a product's photo is served from (uploaded photos are not sent inline). */
function photoOf(p: ShopProductRecord) {
  if (p.photoUrl && DATA_IMAGE.test(p.photoUrl)) return `/api/shop/image?id=${encodeURIComponent(p.id)}&v=${p.photoUrl.length}`;
  // A first suggestion saved before it had a picture gets today's picture.
  return p.photoUrl || STARTER_PRODUCTS.find((s) => s.id === p.id)?.photoUrl || "";
}

/** Every item's name, for the device reviews: also while the Shop is closed. */
export const shopNames = () => products().filter((p) => p.show);
export const publicPhotoOf = (p: ShopProductRecord) => photoOf(p) || undefined;

/** What visitors see: shown items only, without the stock count itself. */
export function publicShop() {
  if (!shopOpen()) return { open: false, categories: [], products: [] };
  const all = products();
  const byId = mapOf(all);
  const list = all
    .filter((p) => p.show)
    .map((p) => {
      const price = p.starter ? 0 : priceNow(p);
      const promo = !p.starter && price !== p.price;
      const parts = (p.bundle ?? []).flatMap((b) => { const x = byId.get(b.productId); return x ? [{ name: x.name, qty: b.qty, price: x.starter ? 0 : priceNow(x) }] : []; });
      // What the items cost one by one, when every one has a price: shows what the bundle saves.
      const apart = parts.length && parts.every((x) => x.price > 0) ? Math.round(parts.reduce((s, x) => s + x.price * x.qty, 0) * 100) / 100 : 0;
      const n = left(p, byId);
      return {
        id: p.id, name: p.name, category: p.category, brand: p.brand, price,
        oldPrice: p.starter ? undefined : promo ? p.price : p.oldPrice ?? (apart > price ? apart : undefined),
        promo: promo || undefined, promoUntil: promo ? p.promoUntil : undefined,
        parts: parts.length ? parts.map(({ name, qty }) => ({ name, qty })) : undefined,
        description: p.description, photoUrl: photoOf(p), inStock: !p.starter && (n === null || n > 0), soon: p.starter,
      };
    });
  const offer = liveOffer();
  return {
    open: true,
    // Is the hotspot estimate page open too? (The shop links to it.)
    planOpen: !!siteView().nav.plan && shopCurrency() === billingCurrency(),
    categories: SHOP_CATEGORIES.filter((c) => list.some((p) => p.category === c)),
    products: list,
    // Pay online at checkout (card or Mobile Money) when the platform's Paystack key is set.
    payOnline: payOnline(),
    // The Mobile Money PIN prompt on the buyer's phone, without Paystack's page.
    payPrompt: payPrompt(),
    // Sending the money themselves: which ways there are. The numbers are shown with the order (transferView).
    payTo: WAYS.filter((w) => shopPay()[w]),
    currency: shopCurrency(),
    offer: offer ? { label: offer.label, percent: offer.percent, minTotal: offer.minTotal, until: offer.until } : undefined,
  };
}

export function productPhoto(id: string): string | null {
  const p = products().find((x) => x.id === id);
  return p?.photoUrl && DATA_IMAGE.test(p.photoUrl) ? p.photoUrl : null;
}

/** Super admin: every product, with stock and the photo address. */
export function listProducts() {
  const all = products();
  const byId = mapOf(all);
  // What was ordered of each item, and paid: for the item's own page.
  const sold = new Map<string, { ordered: number; sold: number; income: number; last: string }>();
  for (const o of platformSettings().shopOrders ?? []) {
    if (o.status === "cancelled") continue;
    // Income only in the currency the shop has now.
    const paid = o.payment?.status === "paid", same = (o.currency ?? billingCurrency()) === shopCurrency();
    for (const i of o.items) {
      const s = sold.get(i.productId) ?? { ordered: 0, sold: 0, income: 0, last: "" };
      s.ordered += i.qty;
      if (paid) { s.sold += i.qty; if (same) s.income = Math.round((s.income + i.total) * 100) / 100; }
      if (o.createdAt > s.last) s.last = o.createdAt;
      sold.set(i.productId, s);
    }
  }
  return all.map((p) => { const n = left(p, byId); const price = p.starter && shopCurrency() !== SUGGESTED_IN ? 0 : p.price; return { ...p, price, photoUrl: photoOf(p), hasUpload: !!(p.photoUrl && DATA_IMAGE.test(p.photoUrl)), priceNow: priceNow(p), available: n === null || n > 0, left: n, sales: sold.get(p.id) }; });
}

export function saveProduct(input: Record<string, unknown>): { product: ShopProductRecord } | { error: string } {
  const list = products();
  const id = text(input.id, 40);
  const existing = id ? list.find((p) => p.id === id) : undefined;
  if (id && !existing) return { error: "That product no longer exists." };
  const name = text(input.name, 120);
  if (!name) return { error: "Give the product a name." };
  const category = SHOP_CATEGORIES.includes(input.category as (typeof SHOP_CATEGORIES)[number]) ? String(input.category) : "Other";
  const keep = input.keepStarter === true && !!existing?.starter;
  const price = money(input.price);
  if (price === null || (price <= 0 && !keep)) return { error: "Enter the price (more than 0)." };
  const oldPriceRaw = input.oldPrice === "" || input.oldPrice === null || input.oldPrice === undefined ? null : money(input.oldPrice);
  if (oldPriceRaw !== null && oldPriceRaw <= price) return { error: "The old price must be higher than the price, or left empty." };
  const promoPrice = input.promoPrice === "" || input.promoPrice === null || input.promoPrice === undefined ? null : money(input.promoPrice);
  if (promoPrice !== null && !(promoPrice > 0 && promoPrice < price)) return { error: "The promotion price must be lower than the price." };
  const promoFrom = day(input.promoFrom), promoUntil = day(input.promoUntil);
  if (promoFrom === null || promoUntil === null) return { error: "Check the promotion dates." };
  if (promoFrom && promoUntil && promoUntil < promoFrom) return { error: "The promotion ends before it starts." };
  const byId = mapOf(list);
  const parts: NonNullable<ShopProductRecord["bundle"]> = [];
  for (const raw of Array.isArray(input.bundle) ? input.bundle.slice(0, 30) : []) {
    const b = (raw ?? {}) as { productId?: unknown; qty?: unknown };
    const part = byId.get(String(b.productId ?? ""));
    const qty = Math.round(Number(b.qty));
    if (!part || part.id === id) return { error: "One of the items in the bundle no longer exists. Choose another." };
    if (part.bundle?.length) return { error: "A bundle can't be put inside another bundle." };
    if (!(qty >= 1 && qty <= MAX_QTY)) return { error: `Enter how many ${part.name} are in the bundle.` };
    if (parts.some((x) => x.productId === part.id)) return { error: `${part.name} is in the bundle twice.` };
    parts.push({ productId: part.id, qty });
  }
  if (parts.length && id && list.some((p) => p.bundle?.some((b) => b.productId === id))) return { error: "This item is inside a bundle, so it can't be a bundle itself." };
  let stock: number | null = null;
  if (input.stock !== "" && input.stock !== null && input.stock !== undefined) {
    const n = Math.round(Number(input.stock));
    if (!(n >= 0 && n <= 1_000_000)) return { error: "Stock must be a whole number from 0 up, or empty if you don't count it." };
    stock = n;
  }
  // Photo: keep the current one unless a new one is sent ("" removes it).
  let photoUrl = existing?.photoUrl;
  if (input.photoUrl !== undefined) {
    const raw = typeof input.photoUrl === "string" ? input.photoUrl.trim() : "";
    if (!raw) photoUrl = undefined;
    else if (DATA_IMAGE.test(raw)) {
      if (raw.length > MAX_DATA_IMAGE) return { error: "That photo is too big. Use a smaller picture." };
      photoUrl = raw;
    } else if (/^\/(routers|shop)\/[a-z0-9-]+\.webp$/.test(raw)) photoUrl = raw;
    else if (raw.startsWith("/api/shop/image")) photoUrl = existing?.photoUrl;
    else return { error: "Upload a photo (JPEG, PNG or WebP)." };
  }
  const now = new Date().toISOString();
  const product: ShopProductRecord = {
    id: existing?.id ?? `sp_${crypto.randomBytes(5).toString("hex")}`,
    // Saved without a price: the suggested one stays as a suggestion.
    name, category, price: keep && !price ? existing!.price : price, oldPrice: oldPriceRaw ?? undefined,
    promoPrice: promoPrice ?? undefined, promoFrom: promoPrice ? promoFrom : undefined, promoUntil: promoPrice ? promoUntil : undefined,
    bundle: parts.length ? parts : undefined,
    brand: text(input.brand, 40) || undefined,
    description: text(input.description, 2000),
    photoUrl, stock,
    // Hiding or showing a suggestion does not accept its price; saving the form does.
    starter: keep || undefined,
    show: input.show === undefined ? existing?.show ?? true : !!input.show,
    createdAt: existing?.createdAt ?? now,
    updatedAt: existing ? now : undefined,
  };
  if (!existing && list.length >= MAX_PRODUCTS) return { error: "The shop is full." };
  setPlatformSettings({ shopProducts: toKeep(existing ? list.map((p) => (p.id === product.id ? product : p)) : [...list, product]) });
  return { product };
}

/** Super admin: just the price, typed in the list. A price puts a suggested item on sale. */
export function setPrice(id: string, value: unknown): { product: ShopProductRecord } | { error: string } {
  const p = products().find((x) => x.id === id);
  if (!p) return { error: "That product no longer exists." };
  const price = money(value);
  // An old or promotion price that no longer fits the new price is dropped.
  return saveProduct({ ...p, photoUrl: undefined, price: value, oldPrice: p.oldPrice && price && p.oldPrice > price ? p.oldPrice : "", promoPrice: p.promoPrice && price && p.promoPrice < price ? p.promoPrice : "" });
}

/** Super admin: a promotion price from the item's card, until its last day (empty = until it is ended). No price ends it. */
export function setPromo(id: string, value: unknown, until: unknown): { product: ShopProductRecord } | { error: string } {
  const p = products().find((x) => x.id === id);
  if (!p) return { error: "That product no longer exists." };
  if (p.starter) return { error: "Give the item its price first." };
  if (typeof until === "string" && until && until < today()) return { error: "The last day is already over." };
  return saveProduct({ ...p, photoUrl: undefined, promoPrice: value ?? "", promoFrom: "", promoUntil: until });
}

/** Super admin: archive items (kept here, gone from the shop) or put them back. Prices stay as they are. */
export function showProducts(ids: unknown, show: boolean): number {
  const want = new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string").slice(0, MAX_PRODUCTS) : []);
  let n = 0;
  const now = new Date().toISOString();
  const next = products().map((p) => (want.has(p.id) && p.show !== show ? (n++, { ...p, show, updatedAt: now }) : p));
  if (n) setPlatformSettings({ shopProducts: toKeep(next) });
  return n;
}

/** Super admin: the suggested prices are right, sell them all. Items with no price yet stay as they are. */
export function acceptStarterPrices(): number {
  if (shopCurrency() !== SUGGESTED_IN) return 0;
  const list = products();
  const right = (p: ShopProductRecord) => p.starter && p.price > 0 && p.show; // archived ones stay out
  const n = list.filter(right).length;
  if (n) setPlatformSettings({ shopProducts: toKeep(list.map((p) => (right(p) ? { ...p, starter: undefined, updatedAt: new Date().toISOString() } : p))) });
  return n;
}

export function removeProduct(id: string): { ok: true } | { error: string } {
  const list = products();
  const next = list.filter((p) => p.id !== id);
  if (next.length === list.length) return { error: "Not found." };
  const inside = next.find((p) => p.bundle?.some((b) => b.productId === id));
  if (inside) return { error: `It is in the bundle "${inside.name}". Take it out of the bundle first.` };
  setPlatformSettings({ shopProducts: toKeep(next), shopRemoved: SHOP_MODELS.some((p) => p.id === id) ? [...(platformSettings().shopRemoved ?? []), id] : platformSettings().shopRemoved });
  return { ok: true };
}

/** Public: place an order from the cart. Prices are taken from the product list here. */
export function placeOrder(input: Record<string, unknown>, who?: { customerId: string; device: string }): { order: ShopOrderRecord } | { error: string } {
  if (!shopOpen()) return { error: "The shop is closed right now." };
  const name = text(input.name, 80);
  const phone = text(input.phone, 30).replace(/[^0-9+]/g, "");
  const email = text(input.email, 120).toLowerCase();
  const region = text(input.region, 60);
  const address = text(input.address, 300);
  if (!name) return { error: "Enter your name." };
  if (!/^\+?\d{9,15}$/.test(phone)) return { error: "Enter a phone number we can reach you on." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email does not look right." };
  if (!region) return { error: "Enter your country and region or state." };
  if (!address) return { error: "Enter where we should deliver to (city or town, street, landmark)." };
  const rawItems = Array.isArray(input.items) ? input.items.slice(0, 100) : [];
  const list = products();
  const byId = mapOf(list);
  const items: ShopOrderRecord["items"] = [];
  for (const raw of rawItems) {
    const row = (raw ?? {}) as { productId?: unknown; qty?: unknown };
    const product = list.find((p) => p.id === row.productId && p.show && !p.starter);
    if (!product) return { error: "Something in your cart is no longer sold. Remove it and try again." };
    const qty = Math.round(Number(row.qty));
    if (!(qty >= 1 && qty <= MAX_QTY)) return { error: `Choose 1 to ${MAX_QTY} of ${product.name}.` };
    const can = left(product, byId);
    if (can !== null && qty > can) return { error: can > 0 ? `Only ${can} ${product.name} left.` : `${product.name} is out of stock.` };
    if (items.some((i) => i.productId === product.id)) continue;
    items.push({ productId: product.id, name: product.name, price: priceNow(product), qty, total: Math.round(priceNow(product) * qty * 100) / 100, parts: product.bundle });
  }
  if (!items.length) return { error: "Your cart is empty." };
  // An item bought alone and again inside a bundle: together there must be enough.
  for (const [pid, n] of takes(items)) {
    const p = byId.get(pid);
    if (p && p.stock !== null && n > p.stock) return { error: `Only ${p.stock} ${p.name} left, counting the ones in the bundles.` };
  }
  const subtotal = Math.round(items.reduce((s, i) => s + i.total, 0) * 100) / 100;
  const offer = liveOffer();
  const off = offer && subtotal >= offer.minTotal ? Math.round(subtotal * offer.percent) / 100 : 0;
  const settings = platformSettings();
  const orders = settings.shopOrders ?? [];
  if (orders.length >= MAX_ORDERS) return { error: "We can't take more orders right now. Try again later." };
  const seq = (settings.shopOrderSeq ?? 0) + 1;
  const way = WAYS.find((w) => w === input.pay && shopPay()[w]);
  if (!way && WAYS.some((w) => w === input.pay)) return { error: "That way to pay was just switched off. Choose another." };
  if (input.pay === "prompt") {
    if (!payPrompt()) return { error: "That way to pay was just switched off. Choose another." };
    const to = promptPhone(input.payPhone);
    if ("error" in to) return to;
  }
  const order: ShopOrderRecord = {
    id: `so_${crypto.randomBytes(5).toString("hex")}`,
    number: `ORD-${String(seq).padStart(4, "0")}`,
    createdAt: new Date().toISOString(), ...who,
    name, phone, email: email || undefined, region, address, gps: readGps(input.gps), note: text(input.note, 500) || undefined,
    items, total: Math.round((subtotal - off) * 100) / 100,
    ...(off > 0 ? { subtotal, discount: { label: offer!.label, percent: offer!.percent, amount: off } } : {}),
    currency: shopCurrency(),
    status: "new",
    payment: way ? { method: "transfer", status: "pending", channel: way } : { method: input.pay === "prompt" || (input.pay === "online" && payOnline()) ? "online" : "delivery", status: "pending" },
  };
  if (input.pay === "online" && order.payment!.method === "online" && !email) return { error: "Enter your email to pay online. Paystack sends the receipt there." };
  // Counted stock goes down when the order is placed (and back up if it is cancelled).
  const stockLeft = moveStock(list, items, -1);
  setPlatformSettings({ shopOrders: [...orders, order], shopOrderSeq: seq, shopProducts: toKeep(stockLeft) });
  return { order };
}

export function listOrders() {
  return [...(platformSettings().shopOrders ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function setOrderStatus(id: string, status: unknown): ShopOrderRecord | { error: string } {
  if (!STATUSES.includes(status as ShopOrderRecord["status"])) return { error: "Unknown status." };
  const orders = platformSettings().shopOrders ?? [];
  const order = orders.find((o) => o.id === id);
  if (!order) return { error: "Order not found." };
  const next: ShopOrderRecord = { ...order, status: status as ShopOrderRecord["status"], updatedAt: new Date().toISOString() };
  // Paid on delivery: the money is in when it is delivered, and not when that is taken back.
  if ((order.payment?.method ?? "delivery") === "delivery" && (status === "delivered") !== (order.payment?.status === "paid")) next.payment = status === "delivered" ? { method: "delivery", status: "paid", amount: order.total, paidAt: next.updatedAt } : { method: "delivery", status: "pending" };
  // Cancelling gives counted stock back; un-cancelling takes it again.
  let list = products();
  const delta = order.status !== "cancelled" && next.status === "cancelled" ? 1 : order.status === "cancelled" && next.status !== "cancelled" ? -1 : 0;
  if (delta) list = moveStock(list, order.items, delta);
  setPlatformSettings({ shopOrders: orders.map((o) => (o.id === id ? next : o)), shopProducts: toKeep(list) });
  return next;
}

export function removeOrder(id: string) {
  const orders = platformSettings().shopOrders ?? [];
  const next = orders.filter((o) => o.id !== id);
  if (next.length === orders.length) return false;
  setPlatformSettings({ shopOrders: next });
  return true;
}

// ---- paying by sending the money (the shop's own MoMo or bank account) -----------------------

/** What the buyer of a transfer order sees: how much to send, to whom, and how far it is. */
export function transferView(o: ShopOrderRecord) {
  const p = o.payment;
  if (p?.method !== "transfer") return null;
  const pay = shopPay();
  return {
    id: o.id, number: o.number, total: o.total, currency: o.currency ?? shopCurrency(), way: p.channel === "bank" ? "bank" : "momo",
    to: p.status === "paid" || o.status === "cancelled" ? undefined : p.channel === "bank" ? pay.bank : pay.momo,
    state: o.status === "cancelled" ? "cancelled" : p.status === "paid" ? "paid" : p.status === "failed" ? "missing" : p.saidAt ? "checking" : "waiting",
    reference: p.reference,
  };
}

/** The buyer says the money is sent, with the transaction ID from the MoMo or bank message. */
export function sayTransferSent(id: string, reference: unknown): { order: ShopOrderRecord } | { error: string } {
  const order = listOrders().find((o) => o.id === id);
  if (order?.payment?.method !== "transfer" || order.status === "cancelled") return { error: "Unknown order." };
  if (order.payment.status === "paid") return { order };
  const ref = text(reference, 41).replace(/\s+/g, " ");
  if (!/^[A-Za-z0-9][A-Za-z0-9 ./-]{3,39}$/.test(ref)) return { error: "Type the transaction ID from the message you got after sending the money." };
  const now = new Date().toISOString();
  const next: ShopOrderRecord = { ...order, payment: { method: "transfer", channel: order.payment.channel, status: "pending", reference: ref, saidAt: now }, updatedAt: now };
  saveOrder(next);
  return { order: next };
}

/** Super admin: the money was found on the MoMo or bank account, or it was not. */
export function checkTransfer(id: string, received: boolean): { order: ShopOrderRecord } | { error: string } {
  const order = listOrders().find((o) => o.id === id);
  const p = order?.payment;
  if (!order || p?.method !== "transfer") return { error: "Order not found." };
  const now = new Date().toISOString();
  const next: ShopOrderRecord = { ...order, updatedAt: now, payment: received ? { ...p, status: "paid", amount: order.total, paidAt: now } : { method: "transfer", channel: p.channel, reference: p.reference, status: "failed" } };
  saveOrder(next);
  return { order: next };
}

/** Another order that carries the same transaction ID: one payment cannot pay for two. */
export function sameReference(o: ShopOrderRecord, all: ShopOrderRecord[]): string | undefined {
  const key = (x: ShopOrderRecord) => (x.payment?.method === "transfer" ? (x.payment.reference ?? "").replace(/[^A-Za-z0-9]/g, "").toLowerCase() : "");
  const mine = key(o);
  return mine ? all.find((x) => x.id !== o.id && key(x) === mine)?.number : undefined;
}

// ---- paying online (Paystack, the platform's own key) ---------------------------------------

type Tx = { status?: string; reference?: string; amount?: number; currency?: string; channel?: string; metadata?: unknown };
function shopMeta(tx: Tx) {
  const raw = typeof tx.metadata === "string" ? (() => { try { return JSON.parse(tx.metadata as string); } catch { return {}; } })() : tx.metadata ?? {};
  return raw as { kind?: string; orderId?: string };
}

export function isShopPayment(tx: Tx) {
  return shopMeta(tx).kind === "hotspotpro-shop";
}

export function saveOrder(next: ShopOrderRecord) {
  const orders = platformSettings().shopOrders ?? [];
  setPlatformSettings({ shopOrders: orders.map((o) => (o.id === next.id ? next : o)) });
}

/** Opens Paystack checkout for an order that is to be paid online. The amount is the order's own total. */
export async function startOrderPayment(orderId: string, callbackUrl: string): Promise<{ url: string } | { error: string }> {
  const order = (platformSettings().shopOrders ?? []).find((o) => o.id === orderId);
  if (!order || order.payment?.method !== "online") return { error: "Unknown order." };
  if (order.payment.status === "paid") return { error: "This order is already paid." };
  const reference = `SHOP-${order.number}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();
  // Checkout could not start: the super admin is told, and calls the buyer.
  const result = await takePayment("/transaction/initialize", "shop", {
    email: order.email || standInEmail(order.phone),
    amount: Math.round(order.total * 100),
    currency: order.currency ?? billingCurrency(),
    reference,
    callback_url: callbackUrl,
    metadata: { kind: "hotspotpro-shop", orderId: order.id, order: order.number },
  });
  // As it is now: an earlier prompt may have been approved while Paystack was answering.
  const now = (platformSettings().shopOrders ?? []).find((o) => o.id === orderId);
  if (now?.payment?.status === "paid") return { error: "This order is already paid." };
  if (!result.ok || typeof result.data.authorization_url !== "string") {
    saveOrder({ ...order, payment: { ...order.payment, status: "failed" } });
    return { error: result.message || "Could not start the payment." };
  }
  saveOrder(withTry(order, reference));
  return { url: result.data.authorization_url as string };
}

/** The order with a new try to pay it online; earlier tries are kept, in case one is approved late. */
const withTry = (order: ShopOrderRecord, reference: string): ShopOrderRecord => ({
  ...order, payment: { method: "online", status: "pending", reference, startedAt: new Date().toISOString(), tried: [order.payment?.reference, ...(order.payment?.tried ?? [])].filter((r): r is string => !!r).slice(0, 5) },
});
const ownerOf = (orderId: string): PromptOwner => ({ mine: (tx) => shopMeta(tx).orderId === orderId, paid: (tx) => { applyShopPayment(tx); return { message: "Payment received." }; } });

/** Sends the Mobile Money PIN prompt for an order to the buyer's phone. */
export async function promptOrder(orderId: string, phoneIn: unknown): Promise<PromptState | { error: string }> {
  const order = listOrders().find((o) => o.id === orderId);
  if (order?.payment?.method !== "online" || order.status === "cancelled") return { error: "Unknown order." };
  if (!payPrompt() || (order.currency ?? billingCurrency()) !== billingCurrency()) return { error: "Mobile Money is not open right now. Choose another way to pay." };
  const to = promptPhone(phoneIn);
  if ("error" in to) return to;
  // The try before this one may have been approved after all: nobody pays twice.
  const before = order.payment.reference ? await orderPrompt(orderId) : null;
  if (before && !("error" in before) && before.status === "paid") return before;
  const reference = `SHOP-${order.number}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();
  // Saved first, so the payment is known even when the answer from Paystack is lost.
  const current = listOrders().find((o) => o.id === orderId)!;
  saveOrder(withTry(current, reference));
  const { started: _started, ...state } = await sendPrompt("shop", to, { email: order.email, amount: order.total, currency: order.currency ?? billingCurrency(), reference, metadata: { kind: "hotspotpro-shop", orderId: order.id, order: order.number } }, ownerOf(orderId));
  return state;
}
/** How far the payment of an order is. */
export async function orderPrompt(orderId: string): Promise<PromptState | { error: string }> {
  const p = listOrders().find((o) => o.id === orderId)?.payment;
  if (p?.status === "paid") return { status: "paid", message: "Payment received." };
  if (p?.method !== "online" || !p.reference) return { error: "No payment was started for this order." };
  return promptState(p.reference, ownerOf(orderId));
}
export async function orderCode(orderId: string, otp: unknown): Promise<PromptState | { error: string }> {
  const p = listOrders().find((o) => o.id === orderId)?.payment;
  return p?.method === "online" && p.reference ? promptCode(p.reference, otp, ownerOf(orderId)) : { error: "No payment was started for this order." };
}
/** The buyer pays when it arrives after all. A prompt approved late still marks the order paid. */
export function payOnDelivery(orderId: string): { order: ShopOrderRecord } | { error: string } {
  const order = listOrders().find((o) => o.id === orderId);
  if (order?.payment?.method !== "online" || order.status === "cancelled") return { error: "Unknown order." };
  if (order.payment.status === "paid") return { order };
  const next: ShopOrderRecord = { ...order, updatedAt: new Date().toISOString(), payment: { method: "delivery", status: "pending", tried: [order.payment.reference, ...(order.payment.tried ?? [])].filter((r): r is string => !!r) } };
  saveOrder(next);
  return { order: next };
}

/** A successful Paystack payment for a shop order: mark it paid. Safe to call more than once. */
export function applyShopPayment(tx: Tx) {
  const meta = shopMeta(tx);
  if (meta.kind !== "hotspotpro-shop" || !meta.orderId) return { applied: false, message: "Not a shop payment." };
  if (tx.status !== "success") return { applied: false, message: "The payment did not go through." };
  const order = (platformSettings().shopOrders ?? []).find((o) => o.id === meta.orderId);
  const fresh = noteLanded("shop", tx, order ? `${order.number} ${order.name}` : "An order that was deleted");
  if (!order) return { applied: false, message: "The order no longer exists." };
  if (order.payment?.status === "paid") {
    if (fresh && order.payment.reference !== tx.reference) addAudit({ type: "billing", text: `Shop order ${order.number} was paid a second time: ${tx.currency ?? ""} ${(tx.amount ?? 0) / 100}, reference ${tx.reference}. Send that payment back from Paystack.`, actor: "shop" });
    return { applied: false, message: "Already paid." };
  }
  const amount = (tx.amount ?? 0) / 100;
  saveOrder({
    ...order,
    payment: { method: "online", status: "paid", reference: tx.reference, amount, channel: tx.channel, paidAt: new Date().toISOString() },
    updatedAt: new Date().toISOString(),
  });
  addAudit({ type: "site", text: `Shop order ${order.number} paid online: ${tx.currency ?? ""} ${amount}`, actor: "shop" });
  void import("./shopAlerts").then((m) => m.sendOrderAlerts()).catch(() => undefined);
  return { applied: true, message: "Payment received." };
}

/** After the buyer comes back from Paystack: ask Paystack what happened to this order's payment. */
export async function verifyOrderPayment(orderId: string, ref?: string): Promise<{ ok: true; paid: boolean; number: string; message: string } | { error: string }> {
  const order = (platformSettings().shopOrders ?? []).find((o) => o.id === orderId);
  if (!order?.payment || (order.payment.method !== "online" && !ref)) return { error: "Unknown order." };
  if (order.payment.status === "paid") return { ok: true, paid: true, number: order.number, message: "Payment received." };
  const reference = ref ?? order.payment.reference ?? "";
  if (!paystackEnabled() || !/^[A-Za-z0-9_-]{6,100}$/.test(reference)) return { error: "No payment was started for this order." };
  const result = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (!result.ok) return { error: result.message };
  const tx = result.data as Tx;
  if (shopMeta(tx).orderId !== order.id) return { error: "This payment belongs to another order." };
  if (tx.status !== "success") {
    return { ok: true, paid: false, number: order.number, message: tx.status === "abandoned" ? "The payment was not finished." : "The payment did not go through." };
  }
  applyShopPayment(tx);
  return { ok: true, paid: true, number: order.number, message: "Payment received." };
}
