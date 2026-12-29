// Who a customer on the Wi-Fi login page can call: what the router's own page has, else what the business wrote under
// Settings, and once the network is locked, whatever number is on the account.

import { siteOwnersNumber } from "./handle";
import { toInternational } from "./sms";
import { currentTenantId, getState, getTenant, listAccounts } from "./store";

export type Contact = { supportPhone: string; whatsapp: string; /** With its country code, for the WhatsApp link. */ whatsappIntl: string; email: string };

const words = (value: unknown, limit: number) =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit) : "";
const number = (value: unknown) => { const v = words(value, 20); return /\d{5}/.test(v.replace(/\D/g, "")) ? v : ""; };
const make = (phone: unknown, whatsapp: unknown, email: unknown): Contact => {
  const wa = number(whatsapp), mail = words(email, 80);
  return { supportPhone: number(phone), whatsapp: wa, whatsappIntl: wa ? toInternational(wa) : "", email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) ? mail : "" };
};
const callable = (c: Contact) => !!(c.supportPhone || c.whatsapp);
const NOBODY = make("", "", "");

/** The contacts under Settings, Your business. Not the site owner's number, which old businesses were saved with. */
function businessContact(): Contact & { shown: boolean } {
  const b = (getState("branding")?.value ?? {}) as Record<string, unknown>;
  const owners = siteOwnersNumber(currentTenantId() ?? "");
  const own = (n: unknown) => (owners && n === owners ? "" : n);
  return { ...make(own(b.supportNumber) || own(b.secondSupportNumber), own(b.whatsappNumber), b.supportEmail === "support@hotspotpro.com" ? "" : b.supportEmail), shown: b.showContactOnPortal !== false };
}

/** What the login page shows. Switched off on this router's page: nothing. */
export function portalContact(config: Record<string, unknown>): Contact {
  if (config.showSupportButton === false) return NOBODY;
  const own = make(config.supportPhone, config.whatsappNumber, config.supportEmail);
  if (callable(own) || own.email) return own;
  const { shown, ...business } = businessContact();
  return shown ? business : NOBODY;
}

/** Once the network is locked customers always see somebody to call, whatever is switched off. */
export function lockedContact(config: Record<string, unknown>): Contact {
  const own = make(config.supportPhone, config.whatsappNumber, config.supportEmail);
  if (callable(own)) return own;
  const { shown: _shown, ...business } = businessContact();
  void _shown;
  if (callable(business)) return business;
  const id = currentTenantId();
  const tenant = id ? getTenant(id) : null;
  const accounts = listAccounts().filter((a) => a.id === tenant?.ownerAccountId || (a.tenantId === id && a.role === "admin"));
  accounts.sort((a, b) => Number(b.id === tenant?.ownerAccountId) - Number(a.id === tenant?.ownerAccountId));
  const reachable = accounts.find((a) => number(a.phone) || number(a.whatsapp));
  return { ...make(reachable?.phone, reachable?.whatsapp, ""), email: own.email || business.email };
}
