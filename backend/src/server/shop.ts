// The public Shop: networking equipment (routers, access points, switches, cables…) the super admin
// lists under Super admin → Shop, and the orders people place on /shop. An order is a request:
// nothing is charged here. The super admin calls the buyer to confirm, take payment and ship.
// Prices always come from the product list on the server, never from the buyer's cart.

import crypto from "node:crypto";
import { platformSettings, setPlatformSettings, type ShopOrderRecord, type ShopProductRecord } from "./store";
import { siteView, DATA_IMAGE, MAX_DATA_IMAGE } from "./siteSettings";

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

const products = () => platformSettings().shopProducts ?? [];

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
      id: p.id, name: p.name, category: p.category, brand: p.brand, price: p.price, oldPrice: p.oldPrice,
      description: p.description, photoUrl: photoOf(p), inStock: p.stock === null || p.stock > 0,
    }));
  return { open: true, categories: SHOP_CATEGORIES.filter((c) => list.some((p) => p.category === c)), products: list };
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
  if (price === null || price <= 0) return { error: "Enter the price in GH₵ (more than 0)." };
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
    show: input.show === undefined ? existing?.show ?? true : !!input.show,
    createdAt: existing?.createdAt ?? now,
    updatedAt: existing ? now : undefined,
  };
  if (!existing && list.length >= MAX_PRODUCTS) return { error: "The shop is full." };
  setPlatformSettings({ shopProducts: existing ? list.map((p) => (p.id === product.id ? product : p)) : [...list, product] });
  return { product };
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
  if (!region) return { error: "Choose your region." };
  if (!address) return { error: "Enter where we should deliver to (town, area, landmark)." };
  const rawItems = Array.isArray(input.items) ? input.items.slice(0, 100) : [];
  const list = products();
  const items: ShopOrderRecord["items"] = [];
  for (const raw of rawItems) {
    const row = (raw ?? {}) as { productId?: unknown; qty?: unknown };
    const product = list.find((p) => p.id === row.productId && p.show);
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
  };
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
