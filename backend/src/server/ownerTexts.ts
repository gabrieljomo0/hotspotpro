// Texts to a business owner about their own business: a router off, a package made, vouchers finishing and so on.
//
// Each kind is on until switched off. The owner switches it for the business (Settings → Messages & alerts). They go
// out through the business's own SMS company when it has one; otherwise the platform sends them, for the kinds the
// super admin has on (Message setup), a limited number a day; otherwise SMS the business bought are used.

import { accessDecision } from "./accessGate";
import { platformSms, platformSmsReady } from "./installers";
import { limited } from "./limit";
import { planOf } from "./pricing";
import { ownSmsReady, platformTenant, sendSms, smsReady, toInternational } from "./sms";
import { currentTenantId, getState, getTenant, listAccounts, platformSettings, setPlatformSettings, setState, withTenant } from "./store";

export const OWNER_TEXTS = [
  { key: "routers", label: "A router goes off", about: "And when it comes back on" },
  { key: "aps", label: "An access point goes off", about: "And when it comes back on" },
  { key: "routerAdded", label: "A router is connected", about: "The first time a new router checks in" },
  { key: "packages", label: "A package is created", about: "Also when an admin of the business makes it" },
  { key: "stock", label: "Vouchers are finishing", about: "A package is running low or sold out" },
  { key: "agentApplied", label: "Someone wants to be an agent", about: "They filled in the agent form" },
  { key: "feedback", label: "A customer sends feedback", about: "From the WiFi login page" },
  { key: "unused", label: "Old vouchers will be deleted", about: "Not used for 3 months" },
  { key: "subscription", label: "The subscription is ending", about: "3 days before, and when the login page locks" },
  { key: "senderName", label: "The SMS name is answered", about: "Your sender name is ready, or was not accepted" },
  { key: "password", label: "The password is changed", about: "So a stranger cannot do it unseen" },
] as const;
export type OwnerText = (typeof OWNER_TEXTS)[number]["key"];
export const isOwnerText = (key: unknown): key is OwnerText => OWNER_TEXTS.some((t) => t.key === key);
/** The platform pays for at most this many of one kind for one business in a day. */
export const PLATFORM_DAILY = 10;
const DAY = 86_400_000;
const STATE = "ownerTexts";
type Notify = { mikrotikStatusEnabled?: boolean; mikrotikNotificationPhones?: string };

const offHere = () => ((getState(STATE)?.value as { off?: string[] } | undefined)?.off ?? []);
const notify = () => (getState("notificationSettings")?.value ?? {}) as Notify;
export const platformSends = (key: OwnerText) => !(platformSettings().ownerTextsOff ?? []).includes(key);
/** "A router goes off" is the switch of the card with the same name. */
export const wanted = (key: OwnerText) => (key === "routers" ? notify().mikrotikStatusEnabled !== false : !offHere().includes(key));

/** The owner's own number; without one, the first number that is told about routers. */
export function ownerPhone(): string {
  const owner = listAccounts().find((a) => a.id === getTenant(currentTenantId() ?? "")?.ownerAccountId);
  return owner?.phone || owner?.whatsapp || (notify().mikrotikNotificationPhones ?? "").split(/[,;\s]+/).find(Boolean) || "";
}

/** A name somebody typed, without anything a phone would turn into a link. */
export const said = (v: unknown, max = 40) => String(v ?? "").replace(/[<>/\\:]|\.(?=\S)/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

function platformPays(key: OwnerText): boolean {
  const id = currentTenantId() ?? "", tenant = getTenant(id);
  return !!tenant && tenant.status === "active" && tenant.handover !== "setup" && id !== platformTenant() && platformSends(key) && platformSmsReady();
}

/** Send one text. `phones`: other people the business chose for this (routers); the platform pays for the first only. */
export async function textOwner(key: OwnerText, text: string, phones?: string[]): Promise<boolean> {
  // With phones given, whoever chose them already looked at the switch (alerts.ts).
  if (!phones?.length && !wanted(key)) return false;
  const to = phones?.length ? phones : [ownerPhone()].filter(Boolean);
  if (!to.length) return false;
  const message = text.slice(0, 300);
  const own = async (list: string[]) => { let ok = false; for (const p of list) ok = (await sendSms(p, message)).ok || ok; return ok; };
  if (ownSmsReady()) return own(to);
  const number = `+${toInternational(to[0]!)}`;
  if (platformPays(key) && !limited(`owner-text|${currentTenantId()}|${key}`, PLATFORM_DAILY, DAY) && (await platformSms(number, message))) {
    if (to.length > 1 && smsReady()) await own(to.slice(1));
    return true;
  }
  // Numbers the business chose itself: the log says why nothing was sent.
  return smsReady() || phones?.length ? own(to) : false;
}

/** From places that must never fail or wait because of a text. */
export function tellOwner(key: OwnerText, text: string) {
  void textOwner(key, text).catch((error) => console.warn("[owner text]", error instanceof Error ? error.message : error));
}

/** Packages that were not there before the save. A first list of several (a new or copied business) is not news. */
export function tellNewPackages(before: unknown, after: unknown) {
  if (!Array.isArray(before) || !Array.isArray(after)) return;
  const id = (p: { id?: unknown; name?: unknown }) => String(p?.id ?? p?.name);
  const old = new Set(before.map(id));
  const made = (after as { id?: unknown; name?: unknown }[]).filter((p) => p?.name && !old.has(id(p)));
  if (!made.length) return;
  const names = made.slice(0, 3).map((p) => `"${said(p.name, 30)}"`).join(", ");
  tellOwner("packages", made.length === 1 ? `HotspotPro: the package ${names} was created.` : `HotspotPro: ${made.length} packages were created: ${names}${made.length > 3 ? " and more" : ""}.`);
}

const date = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const looked = new Map<string, number>();
/** Hourly: tell the owner once that the free or paid time is ending, is over, or that the login page is locked. */
export function checkSubscriptionTexts(now = Date.now()) {
  const id = currentTenantId() ?? "", tenant = getTenant(id);
  if (!tenant || tenant.status !== "active" || !platformSettings().charging?.on || now - (looked.get(id) ?? 0) < 3_600_000) return;
  looked.set(id, now);
  const d = accessDecision(now);
  if (d.mode === "free" || d.noRouters) return;
  const auto = !!(tenant as { billing?: { autoRenew?: boolean } }).billing?.autoRenew;
  // A share of sales is billed after the month, so there is nothing to pay before it ends.
  const soon = d.untilMs > now && d.untilMs - now <= 3 * DAY && !auto && (d.mode === "trial" || planOf(tenant) === "flat");
  const stage = d.mode === "grace" || d.mode === "locked" ? d.mode : soon ? "soon" : "";
  if (!stage) return;
  const mark = `${stage}|${Math.floor(d.untilMs / DAY)}`;
  if ((getState("subscriptionTexted")?.value as { mark?: string } | undefined)?.mark === mark) return;
  setState("subscriptionTexted", { mark, at: new Date(now).toISOString() }, "server");
  tellOwner("subscription", stage === "soon"
    ? `HotspotPro: your ${d.mode === "trial" ? "free period" : "subscription"} ends on ${date(d.untilMs)}. Renew it on your dashboard so your WiFi login page stays open.`
    : stage === "grace" ? `HotspotPro: your subscription is due. Pay before ${date(d.graceEndsMs)} or your WiFi login page will lock.`
      : "HotspotPro: your WiFi login page is locked because the subscription is not paid. Renew it on your dashboard to open it again.");
}

/** Settings → Messages & alerts. */
export const ownerTextsView = () => ({
  phone: ownerPhone(),
  /** Does the business pay for them itself (its own SMS company)? */
  own: ownSmsReady(),
  canBuy: !ownSmsReady() && smsReady(),
  texts: OWNER_TEXTS.filter((t) => t.key !== "routers").map((t) => ({ ...t, on: wanted(t.key), free: platformPays(t.key) })),
  routersFree: platformPays("routers"),
});
export function setOwnerText(key: OwnerText, on: boolean, by: string) {
  const off = offHere().filter((k) => k !== key);
  setState(STATE, { off: on ? off : [...off, key] }, by);
}

/** The words for something that is off. The super admin can write their own (Message setup). */
export const ALERT_WORDS = {
  router: "HotspotPro: {name} is OFFLINE (no check-in since {time} UTC). Customers there may have no internet. Check its power and internet.",
  ap: "HotspotPro: access point {name} on {router} is OFF. Check its power and cable.",
};
export type AlertWord = keyof typeof ALERT_WORDS;
export const alertWord = (kind: AlertWord, values: Record<string, string>) =>
  (platformSettings().alertWords?.[kind] || ALERT_WORDS[kind]).replace(/\{(\w+)\}/g, (all, k: string) => values[k] ?? all);
export const alertWordsView = () => ({ router: platformSettings().alertWords?.router || ALERT_WORDS.router, ap: platformSettings().alertWords?.ap || ALERT_WORDS.ap, first: ALERT_WORDS });
/** Empty or the first wording = back to the first wording. */
export function setAlertWord(kind: AlertWord, text: string): string | null {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 200);
  if (clean && !clean.includes("{name}")) return "Keep {name} in the message: it becomes the name of the router or access point.";
  setPlatformSettings({ alertWords: { ...platformSettings().alertWords, [kind]: clean && clean !== ALERT_WORDS[kind] ? clean : undefined } });
  return null;
}

/** Super admin → Message setup. */
export const platformTextsView = () => OWNER_TEXTS.map((t) => ({ ...t, on: platformSends(t.key) }));
export function setPlatformText(key: OwnerText, on: boolean) {
  const off = (platformSettings().ownerTextsOff ?? []).filter((k) => k !== key);
  setPlatformSettings({ ownerTextsOff: on ? off : [...off, key] });
}
/** The owner's password was changed. */
export function tellPasswordChanged(tenantId: string) {
  withTenant(tenantId, () => tellOwner("password", "HotspotPro: your password was changed. If it was not you, open the sign-in page now and press Forgot password."));
}
