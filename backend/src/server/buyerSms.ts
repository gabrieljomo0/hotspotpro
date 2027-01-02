// What people who buy a voucher online are texted, in the business's own words and from its own sender name.
//
// The business writes the message and the name it wants (Settings → Messages & alerts). The name has to exist at the
// platform's SMS company first, so it becomes a request (Super admin → Requests): the super admin creates it there and
// approves it. Until then buyers get the usual text. A business with its own SMS company needs no approval: its own
// Sender ID is used, and its message starts at once.

import { featureOn } from "./features";
import { tellOwner } from "./ownerTexts";
import { ownSmsReady } from "./sms";
import { addAudit, currentTenantId, getState, getTenant, updateTenant, withTenant } from "./store";

export type BuyerSms = {
  message: string;
  /** The name asked for last. */
  name?: string;
  status?: "pending" | "approved" | "rejected";
  askedAt?: string; decidedAt?: string;
  /** The approved name texts go out from, also while a new one waits. */
  live?: string;
};
export const BUYER_MESSAGE = "Thank you for buying {package}. Your WiFi code is {code}. Enter it on the WiFi login page.";
export const BUYER_MAX = 140;
/** Letters, numbers and spaces, 3 to 11, with at least one letter: what SMS companies accept. */
const NAME = /^(?=.*[A-Za-z])[A-Za-z0-9][A-Za-z0-9 ]{1,9}[A-Za-z0-9]$/;
const WEB = /:\/\/|www\.|[a-z0-9-]\.[a-z]{2,}/i;

const saved = (): BuyerSms | undefined => getTenant(currentTenantId() ?? "")?.buyerSms;

export function buyerSmsView() {
  const b = saved();
  return { message: b?.message ?? BUYER_MESSAGE, name: b?.name ?? "", status: b?.status ?? null, live: b?.live ?? null, own: ownSmsReady(), first: BUYER_MESSAGE, max: BUYER_MAX };
}

/** The business saves its message and the name it wants. A new name waits for the super admin; the message does not. */
export function saveBuyerSms(raw: { message?: unknown; name?: unknown }, by: string): { error: string } | { ok: true } {
  const tenant = getTenant(currentTenantId() ?? "");
  if (!tenant) return { error: "Business not found." };
  const message = String(raw.message ?? "").replace(/\s+/g, " ").trim();
  const name = String(raw.name ?? "").replace(/\s+/g, " ").trim();
  if (message.length < 5) return { error: "Write the message first." };
  if (message.length > BUYER_MAX) return { error: `Keep the message under ${BUYER_MAX} letters.` };
  if (!message.includes("{code}")) return { error: "Keep {code} in the message: it becomes the voucher code." };
  if (WEB.test(message)) return { error: "Web addresses are not allowed in this message." };
  const had = tenant.buyerSms, own = ownSmsReady();
  if (!own && !NAME.test(name)) return { error: "The sender name needs 3 to 11 letters or numbers, without signs." };
  const next: BuyerSms = { ...had, message };
  if (!own && name !== had?.name) {
    const now = new Date().toISOString();
    // Back to the name that already works: nothing to approve.
    if (name === had?.live) Object.assign(next, { name, status: "approved" });
    else Object.assign(next, { name, status: "pending", askedAt: now, decidedAt: undefined });
  } else if (!own && had?.status === "rejected") {
    Object.assign(next, { status: "pending", askedAt: new Date().toISOString(), decidedAt: undefined });
  }
  updateTenant(tenant.id, { buyerSms: next });
  if (next.status === "pending" && next.askedAt !== had?.askedAt) addAudit({ type: "request", text: `${tenant.name} asked for the SMS sender name "${name}"`, tenantId: tenant.id, actor: by });
  return { ok: true };
}

/** Super admin → Requests. `name` is the one on their screen: it may have been changed meanwhile. */
export function decideSender(tenantId: string, action: "approve" | "reject" | "stop", name: string, by: string): { error: string } | { ok: true } {
  const tenant = getTenant(tenantId), b = tenant?.buyerSms;
  if (!tenant || !b?.name) return { error: "Request not found." };
  if (b.name !== name) return { error: `The business changed the name to "${b.name}". Look again.` };
  const now = new Date().toISOString();
  if (action === "approve") updateTenant(tenantId, { buyerSms: { ...b, status: "approved", live: b.name, decidedAt: now } });
  else updateTenant(tenantId, { buyerSms: { ...b, status: "rejected", decidedAt: now, live: action === "stop" ? undefined : b.live } });
  addAudit({ type: "request", text: `SMS sender name "${b.name}" of ${tenant.name} ${action === "approve" ? "approved" : action === "stop" ? "stopped" : "rejected"}`, tenantId, actor: by });
  if (action !== "stop") withTenant(tenantId, () => tellOwner("senderName", action === "approve"
    ? `HotspotPro: your SMS name ${b.name} is ready. People who buy your vouchers online now get your message from ${b.name}.`
    : `HotspotPro: the SMS name ${b.name} was not accepted. Choose another one in Settings, Messages & alerts.`));
  return { ok: true };
}

/** Inside a business: the sender and words for one buyer. Null = the usual text from the usual sender. */
export function buyerSmsFor(what: { code: string; package: string }): { sender?: string; text: string } | null {
  const b = saved();
  if (!b || !featureOn("buyer-sms") || (!b.live && !ownSmsReady())) return null;
  const business = String((getState("branding")?.value as { businessName?: string } | undefined)?.businessName ?? "");
  const text = b.message.replaceAll("{code}", what.code).replaceAll("{package}", what.package).replaceAll("{business}", business);
  return { text, ...(b.live ? { sender: b.live } : {}) };
}
