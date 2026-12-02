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
export function platformGroups(): { owners: string; installers: string } {
  const p = platformSettings() as { ownersGroupLink?: string; installersGroupLink?: string };
  return { owners: cleanGroupLink(p.ownersGroupLink), installers: cleanGroupLink(p.installersGroupLink) };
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
  const touch = (phone: string | null | undefined, role: "buyer" | "recipient", p: { amount: number; createdAt: string; packageName: string; marketingOptIn?: boolean }) => {
    if (!phone || digits(phone).length < 9) return;
    const key = phoneKey(phone);
    const c = map.get(key) ?? { phone: phone.trim(), roles: [], purchases: 0, spent: 0, firstAt: p.createdAt, lastAt: p.createdAt, lastPackage: p.packageName, optIn: false, lastOfferAt: offers[key] ?? null };
    if (!c.roles.includes(role)) c.roles.push(role);
    c.purchases += 1;
    if (role === "buyer") c.spent = Math.round((c.spent + p.amount) * 100) / 100;
    if (p.createdAt < c.firstAt) c.firstAt = p.createdAt;
    if (p.createdAt >= c.lastAt) {
      c.lastAt = p.createdAt;
      c.lastPackage = p.packageName;
    }
    if (p.marketingOptIn) c.optIn = true;
    map.set(key, c);
  };
  for (const p of allPayments() as (ReturnType<typeof allPayments>[number] & { marketingOptIn?: boolean })[]) {
    if (p.status !== "paid") continue;
    touch(p.phone, "buyer", p);
    if (p.buyerType === "other") touch(p.recipientPhone, "recipient", p);
  }
  for (const [key, c] of map) if (optOuts[key]) c.optIn = false;
  return [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Text an offer to the given numbers; only those who said yes to offers get it. */
export async function sendOffer(phones: string[], message: string, by: string): Promise<{ sent: number; skipped: number; failed: number }> {
  const contacts = new Map(customerContacts().map((c) => [phoneKey(c.phone), c]));
  const offers = { ...((getState("offerLog")?.value ?? {}) as Record<string, string>) };
  const business = ((getState("branding")?.value ?? {}) as { businessName?: string }).businessName || "Your WiFi";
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
    const text = `${business}: ${message.trim()}${link ? ` Join our WhatsApp group: ${link}` : ""}`.slice(0, 450);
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
