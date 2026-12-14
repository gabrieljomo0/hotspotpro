// WhatsApp groups and customer contacts.
//
// WhatsApp does not let an app put someone into a group: the person joins with the group's link. So each
// group has an invite link, and HotspotPro hands it to the right people automatically.
//   Platform groups (super admin): business owners, installers, WiFi clients (everyone who buys online).
//   Business group (each business): its agents only.
//
// Customer contacts (the numbers typed when buying online) are for the super admin only: the platform's
// "WiFi clients" list and messages (super admin → Messages). Businesses do not see or text them. Offers go
// only to people who ticked "Send me offers" at checkout, as data-protection law in most African countries requires.

import { sendSms } from "./sms";
import { routerPlace } from "./senderName";
import { allPayments, getState, listAccounts, platformSettings, withTenant } from "./store";

export const GROUP_LINK = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/;

export function cleanGroupLink(value: unknown): string {
  const text = String(value ?? "").trim();
  return GROUP_LINK.test(text) ? text : "";
}

export type BusinessGroups = { agents: string };

/** The current business's agents group link (Settings → WhatsApp). */
export function businessGroups(): BusinessGroups {
  const saved = (getState("communityLinks")?.value ?? {}) as Partial<BusinessGroups>;
  return { agents: cleanGroupLink(saved.agents) };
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

/** Every number from paid online purchases of the current business, newest buyers first. Super admin only (superContacts.ts). */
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
