// Shop accounts: a name and a phone number, asked before someone makes an invoice, opens Hotspot Plan or orders.
// Kept apart from business accounts and from learners, with their own cookie. There is no password and the number
// is not checked, so an account opens nothing private: a person only sees the orders and invoices made in the
// browser they are using (every sign-in gets its own device id), never what somebody else made with that number.

import { welcomeAccount } from "./groupInvites";
import crypto from "node:crypto";
import { shopperFromRequest } from "./auth";
import { platformSms, platformSmsReady } from "./installers";
import { billingCurrency } from "./pricing";
import { myDialCode } from "./shopAlerts";
import { siteAddress } from "./siteAddress";
import { toInternational } from "./sms";
import { addAudit, platformSettings, setPlatformSettings, type ShopCustomerRecord } from "./store";

const MAX_CUSTOMERS = 50_000;
export const REACH = ["both", "sms", "whatsapp"] as const;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const all = () => platformSettings().shopCustomers ?? [];
const save = (next: ShopCustomerRecord) => {
  const list = all();
  setPlatformSettings({ shopCustomers: list.some((c) => c.id === next.id) ? list.map((c) => (c.id === next.id ? next : c)) : [...list, next] });
  return next;
};

export type Shopper = { customer: ShopCustomerRecord; device: string };
/** The shop account of this browser, or null. */
export function shopperOf(request: Request): Shopper | null {
  const s = shopperFromRequest(request);
  const customer = s ? all().find((c) => c.id === s.id) : undefined;
  return s && customer ? { customer, device: s.device } : null;
}

export const customerView = (c: ShopCustomerRecord) => ({ name: c.name, phone: c.phone, reach: c.reach, offers: c.offers });

/** Makes the account, opens the one with this number, or changes the account of this browser. */
export function openShopAccount(input: Record<string, unknown>, now: Shopper | null): Shopper | { error: string } {
  const name = text(input.name, 80), typed = text(input.phone, 30);
  if (name.length < 2) return { error: "Enter your name." };
  if (!/^\+?[0-9][0-9 ()-]{7,19}$/.test(typed)) return { error: "Enter your phone number, like 0244 123 456, or with + and the country code." };
  const phone = `+${toInternational(typed, myDialCode())}`;
  if (!/^\+[1-9]\d{8,14}$/.test(phone)) return { error: "That phone number does not look right." };
  const reach = REACH.find((r) => r === input.reach);
  if (!reach) return { error: "Choose SMS, WhatsApp or both." };
  const offers = input.offers === true, at = new Date().toISOString();
  const list = all();
  const owner = list.find((c) => c.phone === phone);
  const found = owner ?? now?.customer;
  if (!found && list.length >= MAX_CUSTOMERS) return { error: "We can't open more accounts right now. Try again later." };
  const customer = save({
    id: found?.id ?? `sc_${crypto.randomBytes(6).toString("hex")}`, createdAt: found?.createdAt ?? at, lastTextAt: found?.lastTextAt,
    name, phone, reach, offers, offersAt: offers ? (found?.offers ? found.offersAt : at) : undefined, seenAt: at,
  });
  if (!found) addAudit({ type: "site", text: `New shop account: ${name}`, actor: "shop" });
  if (!found) void welcomeAccount("customer", { name, phone, email: "", business: "" }).catch(() => undefined);
  return { customer, device: now?.customer.id === customer.id ? now.device : crypto.randomBytes(8).toString("hex") };
}

type Done = { kind: "order" | "invoice"; number: string; at: string; total: number; currency: string; status: string; /** Money still to be sent: opens the page that says where to. */ payId?: string };
const ordersOf = (test: (r: { customerId?: string; device?: string }) => boolean): Done[] => {
  const s = platformSettings();
  return [
    ...(s.shopOrders ?? []).filter(test).map((o) => ({ kind: "order" as const, number: o.number, at: o.createdAt, total: o.total, currency: o.currency ?? billingCurrency(), status: o.payment?.status === "paid" && o.status !== "delivered" && o.status !== "cancelled" ? "paid" : o.status, payId: o.payment?.method === "transfer" && o.payment.status !== "paid" && o.status !== "cancelled" ? o.id : undefined })),
    ...(s.estimates ?? []).filter(test).map((e) => ({ kind: "invoice" as const, number: e.number, at: e.createdAt, total: e.total, currency: billingCurrency(), status: Date.parse(e.validUntil) < Date.now() ? "expired" : "valid" })),
  ].sort((a, b) => b.at.localeCompare(a.at));
};
/** What was ordered and invoiced from this browser. */
export const historyOf = (who: Shopper) => ordersOf((r) => r.customerId === who.customer.id && r.device === who.device).slice(0, 100);

/** Super admin: everyone with a shop account, newest first, with what they did last. */
export function shopCustomers() {
  const mine = new Map<string, Done[]>();
  const s = platformSettings();
  const idOf = new Map<string, string>();
  for (const r of [...(s.shopOrders ?? []), ...(s.estimates ?? [])]) if (r.customerId) idOf.set(r.number, r.customerId);
  for (const d of ordersOf((r) => !!r.customerId)) { const id = idOf.get(d.number)!; mine.set(id, [...(mine.get(id) ?? []), d]); }
  return {
    smsReady: platformSmsReady(),
    customers: all().map((c) => {
      const done = mine.get(c.id) ?? [];
      return { ...c, orders: done.filter((d) => d.kind === "order").length, invoices: done.filter((d) => d.kind === "invoice").length, last: done[0] ?? null };
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export function removeShopCustomer(id: unknown) {
  const list = all(), next = list.filter((c) => c.id !== id);
  if (next.length === list.length) return false;
  setPlatformSettings({ shopCustomers: next });
  return true;
}
/** Someone asked by phone to get no more offers. Only they can switch offers on. */
export function stopOffers(id: unknown) {
  const c = all().find((x) => x.id === id);
  if (!c) return false;
  save({ ...c, offers: false, offersAt: undefined });
  return true;
}

/** Texts customers. "invoice": about their own last invoice or order. "offer": adverts, only to those who agreed. */
export async function textShopCustomers(input: { kind?: unknown; ids?: unknown; message?: unknown }): Promise<{ sent: number; skipped: number; failed: number } | { error: string }> {
  const kind = input.kind === "invoice" || input.kind === "offer" ? input.kind : null;
  const words = text(input.message, 300);
  if (!kind) return { error: "Choose what the message is about." };
  if (words.length < 5) return { error: "Write the message first." };
  if (kind === "offer" && /\{(number|total)\}/.test(words)) return { error: "An advert cannot have {number} or {total} in it. Those are for messages about an invoice." };
  if (!platformSmsReady()) return { error: "Text messages are not connected yet. Set them up under Message setup." };
  const wanted = new Set(Array.isArray(input.ids) ? input.ids.slice(0, 100).map(String) : []);
  const people = shopCustomers().customers.filter((c) => wanted.has(c.id));
  let sent = 0, failed = 0;
  const go = people.filter((c) => c.reach !== "whatsapp" && (kind === "offer" ? c.offers : !!c.last));
  for (let i = 0; i < go.length; i += 5) {
    await Promise.all(go.slice(i, i + 5).map(async (c) => {
      const body = words.replace(/\{name\}/g, () => c.name.split(" ")[0]!).replace(/\{number\}/g, () => c.last?.number ?? "").replace(/\{total\}/g, () => (c.last ? `${c.last.currency} ${c.last.total.toFixed(2)}` : ""));
      const ok = await platformSms(c.phone, `HotspotPro: ${body}${kind === "offer" ? ` Stop offers: ${siteAddress()}/shop/account` : ""}`);
      if (ok) { sent += 1; const now = all().find((x) => x.id === c.id); if (now) save({ ...now, lastTextAt: new Date().toISOString() }); } else failed += 1;
    }));
  }
  return { sent, failed, skipped: wanted.size - go.length };
}
