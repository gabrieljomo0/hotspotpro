// The public Shop: networking equipment (routers, access points, switches, cables…) the super admin
// lists under Super admin → Shop, and the orders people place on /shop. The buyer pays online with
// Paystack (card or Mobile Money, when the platform key is set) or on delivery; the super admin
// confirms and ships.
// Prices always come from the product list on the server, never from the buyer's cart.

import crypto from "node:crypto";
import { addAudit, platformSettings, setPlatformSettings, type ShopOrderRecord, type ShopProductRecord } from "./store";
import { siteView, DATA_IMAGE, MAX_DATA_IMAGE } from "./siteSettings";
import { billingCurrency, paystack, paystackEnabled } from "./billing";

export const SHOP_CATEGORIES = [
  "Routers", "Access points", "Switches", "CPE & wireless bridges", "Starlink", "Mounts & poles",
  "Power & UPS", "Cables & accessories", "Home & electronics", "Other",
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
  ["cat6-305", "CAT6 network cable, 305 m box", "Cables & accessories", 1500, "", "Outdoor-grade CAT6 cable for linking routers and access points."],
  ["rj45-100", "RJ45 connectors, pack of 100", "Cables & accessories", 120, "", "CAT6 connectors for making network cables."],
  ["poe-injector", "PoE injector, gigabit", "Power & UPS", 180, "", "Powers an access point over its network cable."],
  ["ups-650", "UPS 650 VA", "Power & UPS", 900, "", "Keeps the router and access points on during short power cuts."],
];
const STARTER_PRODUCTS: ShopProductRecord[] = STARTER.map(([id, name, category, price, photo, description]) => ({
  id: `sp_start_${id}`, name, category, price, description, brand: name.startsWith("MikroTik") ? "MikroTik" : undefined,
  photoUrl: photo ? `/routers/${photo}.webp` : undefined, stock: null, starter: true, show: true, createdAt: "2026-12-22T00:00:00.000Z",
}));

const products = () => platformSettings().shopProducts ?? STARTER_PRODUCTS;

/** The address a product's photo is served from (uploaded photos are not sent inline). */
function photoOf(p: ShopProductRecord) {
  if (p.photoUrl && DATA_IMAGE.test(p.photoUrl)) return `/api/shop/image?id=${encodeURIComponent(p.id)}&v=${p.photoUrl.length}`;
  return p.photoUrl || "";
}

/** What visitors see: shown items only, without the stock count itself. */
export function publicShop() {
  if (!shopOpen()) return { open: false, categories: [], products: [] };
  const list = products()
    .filter((p) => p.show)
    .map((p) => ({
      id: p.id, name: p.name, category: p.category, brand: p.brand, price: p.starter ? 0 : p.price, oldPrice: p.oldPrice,
      description: p.description, photoUrl: photoOf(p), inStock: !p.starter && (p.stock === null || p.stock > 0), soon: p.starter,
    }));
  return {
    open: true,
    // Is the hotspot estimate page open too? (The shop links to it.)
    planOpen: !!siteView().nav.plan,
    categories: SHOP_CATEGORIES.filter((c) => list.some((p) => p.category === c)),
    products: list,
    // Pay online at checkout (card or Mobile Money) when the platform's Paystack key is set.
    payOnline: paystackEnabled(),
    currency: billingCurrency(),
  };
}

export function productPhoto(id: string): string | null {
  const p = products().find((x) => x.id === id);
  return p?.photoUrl && DATA_IMAGE.test(p.photoUrl) ? p.photoUrl : null;
}

/** Super admin: every product, with stock and the photo address. */
export function listProducts() {
  return products().map((p) => ({ ...p, photoUrl: photoOf(p), hasUpload: !!(p.photoUrl && DATA_IMAGE.test(p.photoUrl)) }));
}

export function saveProduct(input: Record<string, unknown>): { product: ShopProductRecord } | { error: string } {
  const list = products();
  const id = text(input.id, 40);
  const existing = id ? list.find((p) => p.id === id) : undefined;
  if (id && !existing) return { error: "That product no longer exists." };
  const name = text(input.name, 120);
  if (!name) return { error: "Give the product a name." };
  const category = SHOP_CATEGORIES.includes(input.category as (typeof SHOP_CATEGORIES)[number]) ? String(input.category) : "Other";
  const price = money(input.price);
  if (price === null || price <= 0) return { error: "Enter the price (more than 0)." };
  const oldPriceRaw = input.oldPrice === "" || input.oldPrice === null || input.oldPrice === undefined ? null : money(input.oldPrice);
  if (oldPriceRaw !== null && oldPriceRaw <= price) return { error: "The old price must be higher than the price, or left empty." };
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
    } else if (/^\/routers\/[a-z0-9-]+\.webp$/.test(raw)) photoUrl = raw;
    else if (raw.startsWith("/api/shop/image")) photoUrl = existing?.photoUrl;
    else return { error: "Upload a photo (JPEG, PNG or WebP)." };
  }
  const now = new Date().toISOString();
  const product: ShopProductRecord = {
    id: existing?.id ?? `sp_${crypto.randomBytes(5).toString("hex")}`,
    name, category, price, oldPrice: oldPriceRaw ?? undefined,
    brand: text(input.brand, 40) || undefined,
    description: text(input.description, 2000),
    photoUrl, stock,
    // Hiding or showing a suggestion does not accept its price; saving the form does.
    starter: (input.keepStarter === true && existing?.starter) || undefined,
    show: input.show === undefined ? existing?.show ?? true : !!input.show,
    createdAt: existing?.createdAt ?? now,
    updatedAt: existing ? now : undefined,
  };
  if (!existing && list.length >= MAX_PRODUCTS) return { error: "The shop is full." };
  setPlatformSettings({ shopProducts: existing ? list.map((p) => (p.id === product.id ? product : p)) : [...list, product] });
  return { product };
}

/** Super admin: the suggested prices are right, sell them all. */
export function acceptStarterPrices(): number {
  const list = products();
  const n = list.filter((p) => p.starter).length;
  if (n) setPlatformSettings({ shopProducts: list.map((p) => (p.starter ? { ...p, starter: undefined, updatedAt: new Date().toISOString() } : p)) });
  return n;
}

export function removeProduct(id: string) {
  const list = products();
  const next = list.filter((p) => p.id !== id);
  if (next.length === list.length) return false;
  setPlatformSettings({ shopProducts: next });
  return true;
}

/** Public: place an order from the cart. Prices are taken from the product list here. */
export function placeOrder(input: Record<string, unknown>): { order: ShopOrderRecord } | { error: string } {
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
  const items: ShopOrderRecord["items"] = [];
  for (const raw of rawItems) {
    const row = (raw ?? {}) as { productId?: unknown; qty?: unknown };
    const product = list.find((p) => p.id === row.productId && p.show && !p.starter);
    if (!product) return { error: "Something in your cart is no longer sold. Remove it and try again." };
    const qty = Math.round(Number(row.qty));
    if (!(qty >= 1 && qty <= MAX_QTY)) return { error: `Choose 1 to ${MAX_QTY} of ${product.name}.` };
    if (product.stock !== null && qty > product.stock) {
      return { error: product.stock > 0 ? `Only ${product.stock} ${product.name} left.` : `${product.name} is out of stock.` };
    }
    if (items.some((i) => i.productId === product.id)) continue;
    items.push({ productId: product.id, name: product.name, price: product.price, qty, total: Math.round(product.price * qty * 100) / 100 });
  }
  if (!items.length) return { error: "Your cart is empty." };
  const settings = platformSettings();
  const orders = settings.shopOrders ?? [];
  if (orders.length >= MAX_ORDERS) return { error: "We can't take more orders right now. Try again later." };
  const seq = (settings.shopOrderSeq ?? 0) + 1;
  const order: ShopOrderRecord = {
    id: `so_${crypto.randomBytes(5).toString("hex")}`,
    number: `ORD-${String(seq).padStart(4, "0")}`,
    createdAt: new Date().toISOString(),
    name, phone, email: email || undefined, region, address, note: text(input.note, 500) || undefined,
    items, total: Math.round(items.reduce((s, i) => s + i.total, 0) * 100) / 100,
    status: "new",
    payment: { method: input.pay === "online" && paystackEnabled() ? "online" : "delivery", status: "pending" },
  };
  if (order.payment!.method === "online" && !email) return { error: "Enter your email to pay online. Paystack sends the receipt there." };
  // Counted stock goes down when the order is placed (and back up if it is cancelled).
  const stockLeft = list.map((p) => {
    const it = items.find((i) => i.productId === p.id);
    return it && p.stock !== null ? { ...p, stock: Math.max(0, p.stock - it.qty) } : p;
  });
  setPlatformSettings({ shopOrders: [...orders, order], shopOrderSeq: seq, shopProducts: stockLeft });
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
  const next = { ...order, status: status as ShopOrderRecord["status"], updatedAt: new Date().toISOString() };
  // Cancelling gives counted stock back; un-cancelling takes it again.
  let list = products();
  const delta = order.status !== "cancelled" && next.status === "cancelled" ? 1 : order.status === "cancelled" && next.status !== "cancelled" ? -1 : 0;
  if (delta) {
    list = list.map((p) => {
      const it = order.items.find((i) => i.productId === p.id);
      return it && p.stock !== null ? { ...p, stock: Math.max(0, p.stock + delta * it.qty) } : p;
    });
  }
  setPlatformSettings({ shopOrders: orders.map((o) => (o.id === id ? next : o)), shopProducts: list });
  return next;
}

export function removeOrder(id: string) {
  const orders = platformSettings().shopOrders ?? [];
  const next = orders.filter((o) => o.id !== id);
  if (next.length === orders.length) return false;
  setPlatformSettings({ shopOrders: next });
  return true;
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

function saveOrder(next: ShopOrderRecord) {
  const orders = platformSettings().shopOrders ?? [];
  setPlatformSettings({ shopOrders: orders.map((o) => (o.id === next.id ? next : o)) });
}

/** Opens Paystack checkout for an order that is to be paid online. The amount is the order's own total. */
export async function startOrderPayment(orderId: string, callbackUrl: string): Promise<{ url: string } | { error: string }> {
  const order = (platformSettings().shopOrders ?? []).find((o) => o.id === orderId);
  if (!order || order.payment?.method !== "online") return { error: "Unknown order." };
  if (order.payment.status === "paid") return { error: "This order is already paid." };
  if (!order.email) return { error: "Enter your email to pay online." };
  const reference = `SHOP-${order.number}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();
  const result = await paystack("/transaction/initialize", {
    method: "POST",
    body: {
      email: order.email,
      amount: Math.round(order.total * 100),
      currency: billingCurrency(),
      reference,
      callback_url: callbackUrl,
      metadata: { kind: "hotspotpro-shop", orderId: order.id, order: order.number },
    },
  });
  if (!result.ok || typeof result.data.authorization_url !== "string") return { error: result.message || "Could not start the payment." };
  saveOrder({ ...order, payment: { ...order.payment, reference } });
  return { url: result.data.authorization_url as string };
}

/** A successful Paystack payment for a shop order: mark it paid. Safe to call more than once. */
export function applyShopPayment(tx: Tx) {
  const meta = shopMeta(tx);
  if (meta.kind !== "hotspotpro-shop" || !meta.orderId) return { applied: false, message: "Not a shop payment." };
  if (tx.status !== "success") return { applied: false, message: "The payment did not go through." };
  const order = (platformSettings().shopOrders ?? []).find((o) => o.id === meta.orderId);
  if (!order) return { applied: false, message: "The order no longer exists." };
  if (order.payment?.status === "paid") return { applied: false, message: "Already paid." };
  const amount = (tx.amount ?? 0) / 100;
  saveOrder({
    ...order,
    payment: { method: "online", status: "paid", reference: tx.reference, amount, channel: tx.channel, paidAt: new Date().toISOString() },
    updatedAt: new Date().toISOString(),
  });
  addAudit({ type: "site", text: `Shop order ${order.number} paid online: ${tx.currency ?? ""} ${amount}`, actor: "shop" });
  return { applied: true, message: "Payment received." };
}

/** After the buyer comes back from Paystack: ask Paystack what happened to this order's payment. */
export async function verifyOrderPayment(orderId: string): Promise<{ ok: true; paid: boolean; number: string; message: string } | { error: string }> {
  const order = (platformSettings().shopOrders ?? []).find((o) => o.id === orderId);
  if (!order || order.payment?.method !== "online") return { error: "Unknown order." };
  if (order.payment.status === "paid") return { ok: true, paid: true, number: order.number, message: "Payment received." };
  const reference = order.payment.reference ?? "";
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
