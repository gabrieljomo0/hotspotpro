// WhatsApp groups and customer contacts.
//
// WhatsApp does not let an app put someone into a group: the person joins with the group's link. So each
// group has an invite link, and HotspotPro hands it to the right people automatically: new business
// owners (sign-up), installers, agents, and customers who bought online and said yes to offers.
//   Platform groups (super admin):   business owners, installers.
//   Business groups (each business): customers (voucher users), agents.
//
// Customer contacts are the numbers typed when buying online (the payer, and the recipient when bought
// for someone else). Every number is kept with its purchases; offers ("we miss you") go only to people who
// ticked "Send me offers" at checkout, as data-protection law in most African countries requires.

import { sendSms } from "./sms";
import { routerPlace, senderNameFor } from "./senderName";
import { addAudit, allPayments, getState, listAccounts, platformSettings, setState, withTenant } from "./store";

export const GROUP_LINK = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/;

export function cleanGroupLink(value: unknown): string {
  const text = String(value ?? "").trim();
  return GROUP_LINK.test(text) ? text : "";
}

export type BusinessGroups = { customers: string; agents: string };

/** The current business's group links (Settings → WhatsApp). */
export function businessGroups(): BusinessGroups {
  const saved = (getState("communityLinks")?.value ?? {}) as Partial<BusinessGroups>;
  return { customers: cleanGroupLink(saved.customers), agents: cleanGroupLink(saved.agents) };
}

/** The platform's group links (super admin). */
export function platformGroups(): { owners: string; installers: string; clients: string } {
  const p = platformSettings() as { ownersGroupLink?: string; installersGroupLink?: string; clientsGroupLink?: string };
  return { owners: cleanGroupLink(p.ownersGroupLink), installers: cleanGroupLink(p.installersGroupLink), clients: cleanGroupLink(p.clientsGroupLink) };
}

/** Text a new business owner the owners' group link, through the platform owner's SMS gateway. */
export async function inviteNewOwner(phone: string, name: string): Promise<boolean> {
  const link = platformGroups().owners;
  if (!link || phone.replace(/[^0-9]/g, "").length < 9) return false;
  const superAccount = listAccounts().find((a) => a.role === "superadmin");
  if (!superAccount) return false;
  const first = (name || "there").split(" ")[0];
  const result = await withTenant(superAccount.tenantId, () =>
    sendSms(phone, `Welcome to HotspotPro, ${first}! Join the HotspotPro business owners' WhatsApp group for updates and support: ${link}`),
  );
  return result.ok;
}

// ---------- customer contacts ----------

export type Contact = {
  phone: string;
  /** "buyer": paid with this number; "recipient": someone bought for this number; or both. */
  roles: ("buyer" | "recipient")[];
  purchases: number;
  spent: number;
  firstAt: string;
  lastAt: string;
  lastPackage: string;
  optIn: boolean;
  lastOfferAt: string | null;
  /** Where they last bought: the router, and the site it is on. */
  routerIp: string | null;
  routerName: string;
  siteId: string | null;
  siteName: string;
  /** The voucher code of their last purchase (to send it again). */
  lastVoucher: string;
};

const digits = (phone: string) => phone.replace(/[^0-9]/g, "");
/** One key per person: 0244123456, +233244123456 and 233244123456 are the same number. */
export function phoneKey(phone: string): string {
  const d = digits(phone);
  if (d.startsWith("0")) return d.slice(1);
  if (d.length > 9) return d.slice(-9);
  return d;
}

/** Every number from paid online purchases of the current business, newest buyers first. */
export function customerContacts(): Contact[] {
  const offers = (getState("offerLog")?.value ?? {}) as Record<string, string>;
  const optOuts = (getState("offerOptOuts")?.value ?? {}) as Record<string, string>;
  const map = new Map<string, Contact>();
  const touch = (phone: string | null | undefined, role: "buyer" | "recipient", p: { amount: number; createdAt: string; packageName: string; marketingOptIn?: boolean; routerIp: string | null; voucherCode?: string }) => {
    if (!phone || digits(phone).length < 9) return;
    const key = phoneKey(phone);
    const c: Contact = map.get(key) ?? { phone: phone.trim(), roles: [], purchases: 0, spent: 0, firstAt: p.createdAt, lastAt: p.createdAt, lastPackage: p.packageName, optIn: false, lastOfferAt: offers[key] ?? null, routerIp: p.routerIp, routerName: "", siteId: null, siteName: "", lastVoucher: p.voucherCode ?? "" };
    if (!c.roles.includes(role)) c.roles.push(role);
    c.purchases += 1;
    if (role === "buyer") c.spent = Math.round((c.spent + p.amount) * 100) / 100;
    if (p.createdAt < c.firstAt) c.firstAt = p.createdAt;
    if (p.createdAt >= c.lastAt) {
      c.lastAt = p.createdAt;
      c.lastPackage = p.packageName;
      c.routerIp = p.routerIp;
      c.lastVoucher = p.voucherCode ?? "";
    }
    if (p.marketingOptIn) c.optIn = true;
    map.set(key, c);
  };
  for (const p of allPayments() as (ReturnType<typeof allPayments>[number] & { marketingOptIn?: boolean })[]) {
    if (p.status !== "paid") continue;
    touch(p.phone, "buyer", p);
    if (p.buyerType === "other") touch(p.recipientPhone, "recipient", p);
  }
  for (const [key, c] of map) {
    if (optOuts[key]) c.optIn = false;
    const place = routerPlace(c.routerIp);
    c.routerName = place?.name ?? "";
    c.siteId = place?.siteId ?? null;
    c.siteName = place?.siteName ?? "";
  }
  return [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Text an offer to the given numbers; only those who said yes to offers get it. */
export async function sendOffer(phones: string[], message: string, by: string): Promise<{ sent: number; skipped: number; failed: number }> {
  const contacts = new Map(customerContacts().map((c) => [phoneKey(c.phone), c]));
  const offers = { ...((getState("offerLog")?.value ?? {}) as Record<string, string>) };
  const link = businessGroups().customers;
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const phone of [...new Set(phones.map(phoneKey))].slice(0, 500)) {
    const c = contacts.get(phone);
    if (!c || !c.optIn) {
      skipped += 1;
      continue;
    }
    const text = `${senderNameFor(c.routerIp)}: ${message.trim()}${link ? ` Join our WhatsApp group: ${link}` : ""}`.slice(0, 450);
    const result = await sendSms(c.phone, text);
    if (result.ok) {
      sent += 1;
      offers[phone] = new Date().toISOString();
    } else failed += 1;
  }
  if (sent) setState("offerLog", offers, "server");
  addAudit({ type: "offer-sms", text: `${by} sent an offer to ${sent} customer(s)${skipped ? `, ${skipped} skipped (no consent)` : ""}`, actor: by });
  return { sent, skipped, failed };
}

/**
 * A notice about the customer's own WiFi (e.g. "your voucher is running low", "WiFi down for maintenance").
 * Not an offer, so it goes to everyone picked, not only those who agreed to offers.
 */
export async function sendNotice(phones: string[], message: string, by: string): Promise<{ sent: number; failed: number }> {
  const contacts = new Map(customerContacts().map((c) => [phoneKey(c.phone), c]));
  let sent = 0;
  let failed = 0;
  for (const key of [...new Set(phones.map(phoneKey))].slice(0, 500)) {
    const c = contacts.get(key);
    if (!c) continue;
    const result = await sendSms(c.phone, `${senderNameFor(c.routerIp)}: ${message.trim()}`.slice(0, 450));
    if (result.ok) sent += 1;
    else failed += 1;
  }
  addAudit({ type: "notice-sms", text: `${by} sent a notice to ${sent} customer(s)`, actor: by });
  return { sent, failed };
}

/** Text one customer their last voucher code again. */
export async function resendVoucher(phone: string, by: string): Promise<{ ok: boolean; message: string }> {
  const c = customerContacts().find((x) => phoneKey(x.phone) === phoneKey(phone));
  if (!c || !c.lastVoucher) return { ok: false, message: "No voucher found for that number." };
  const result = await sendSms(c.phone, `${senderNameFor(c.routerIp)}: Your ${c.lastPackage} voucher: ${c.lastVoucher}. Enter it on the WiFi login page.`);
  addAudit({ type: "notice-sms", text: `${by} re-sent a voucher code to ${c.phone}`, actor: by });
  return result.ok ? { ok: true, message: `Voucher sent to ${c.phone}.` } : { ok: false, message: `Not sent: ${result.detail}` };
}

export type WinbackSettings = { enabled: boolean; days: number; message: string };
export const DEFAULT_WINBACK: WinbackSettings = {
  enabled: false,
  days: 14,
  message: "We miss you! Your WiFi is waiting - buy a package on the WiFi login page and get back online.",
};

export function winbackSettings(): WinbackSettings {
  const saved = (getState("winbackSettings")?.value ?? {}) as Partial<WinbackSettings>;
  const days = Math.max(3, Math.min(180, Math.round(Number(saved.days) || DEFAULT_WINBACK.days)));
  return { enabled: saved.enabled === true, days, message: String(saved.message || DEFAULT_WINBACK.message).slice(0, 300) };
}

/**
 * Automatic "we miss you": once a day, customers who said yes to offers, have not bought for the set
 * number of days, and were not sent an offer in that time, get the message. At most 200 a day.
 */
export async function runWinback(now = Date.now()): Promise<number> {
  const s = winbackSettings();
  if (!s.enabled) return 0;
  const cutoff = now - s.days * 86400000;
  const due = customerContacts()
    .filter((c) => c.optIn && Date.parse(c.lastAt) < cutoff && (!c.lastOfferAt || Date.parse(c.lastOfferAt) < cutoff))
    .slice(0, 200);
  if (!due.length) return 0;
  const result = await sendOffer(due.map((c) => c.phone), s.message, "automatic win-back");
  return result.sent;
}
