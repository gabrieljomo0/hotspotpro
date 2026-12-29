// A client who was handed a business confirms, with a code sent to the phone on their account, before anyone can
// set where the money goes. An installer who signed in first and changed the password does not have that phone.

import crypto from "node:crypto";
import { isHandedOverClient } from "./installerAccess";
import { platformSms } from "./installers";
import { addAudit, getTenant, listAccounts, saveAccount, type AccountRecord } from "./store";

const HOURS = 24, TRIES = 5;
const KEYS = new Set(["paymentSettings", "paymentAccounts", "agentPayoutSchedule", "agentPayouts"]);
const PATHS = /^\/api\/(payouts|payments\/paystack-check|business\/referrals\/withdraw)(\/|$)/;
export const MONEY_CODE_MESSAGE = "Confirm with the code sent to your phone first: open Settings, Payments.";

export const PAY_OFF_MESSAGE = "HotspotPro looks after the payment settings of this business. Contact HotspotPro under Help & Support.";
/** Which online payment account the business uses: what the super admin's switch is about. */
const PAY_KEYS = new Set(["paymentSettings", "paymentAccounts"]);
/** The super admin keeps this client from setting up their own online payments. On (not kept back) unless switched off. */
export function payOffFor(tenantId: string | null | undefined): boolean {
  const t = getTenant(tenantId ?? "");
  return isHandedOverClient(t) && t?.payOff === true;
}

export const moneyOwner = (tenantId: string | null | undefined) => {
  const t = getTenant(tenantId ?? "");
  return t ? listAccounts().find((a) => a.id === t.ownerAccountId) ?? null : null;
};
/** The owner (or their staff) cannot set where the money goes yet. */
export function moneyLocked(tenantId: string | null | undefined): boolean {
  return isHandedOverClient(getTenant(tenantId ?? "")) && moneyOwner(tenantId)?.moneyOk !== true;
}
export const moneyKeyLocked = (s: { tid?: string; via?: string; sup?: boolean }, key: string) => !s.via && !s.sup && KEYS.has(key) && ((PAY_KEYS.has(key) && payOffFor(s.tid)) || moneyLocked(s.tid));
export function moneyCodeBlock(tenantId: string, method: string, pathname: string): string | null {
  if (method === "GET" || method === "HEAD") return null;
  const key = pathname.match(/^\/api\/state\/([^/]+)$/)?.[1];
  if (((key && PAY_KEYS.has(decodeURIComponent(key))) || pathname === "/api/payments/paystack-check") && payOffFor(tenantId)) return PAY_OFF_MESSAGE;
  return ((key && KEYS.has(decodeURIComponent(key))) || PATHS.test(pathname)) && moneyLocked(tenantId) ? MONEY_CODE_MESSAGE : null;
}

export const waitingMoneyCode = (a: AccountRecord, now = Date.now()) => (a.moneyCode && a.moneyCode.untilMs > now ? a.moneyCode : null);
export const moneyCodeText = (business: string, code: string) =>
  `HotspotPro: ${code} is your code to set where the money of "${business}" goes. It works for ${HOURS} hours. Give it to nobody, not even the person who set up your business.`;

/** Sends the code to the owner's phone. When no text can go out, it waits under Super admin -> Requests. */
export async function askMoneyCode(tenantId: string): Promise<{ sent: boolean } | null> {
  const owner = moneyOwner(tenantId);
  if (!owner) return null;
  // Asked again: the same code, so one that is already on its way still works.
  const code = waitingMoneyCode(owner) ?? { code: String(crypto.randomInt(100000, 1000000)), untilMs: Date.now() + HOURS * 3600_000, tries: 0, askedAt: "", sent: false };
  saveAccount({ ...owner, moneyCode: { ...code, askedAt: new Date().toISOString(), sent: false } });
  const sent = !!owner.phone && await platformSms(owner.phone, moneyCodeText(getTenant(tenantId)?.name ?? "", code.code));
  markMoneyCodeSent(tenantId, sent);
  addAudit({ type: "money-code", text: sent ? "Payment code sent by SMS" : "Payment code could not be sent; waiting under Requests", tenantId, actor: owner.phone || owner.email });
  return { sent };
}
export function markMoneyCodeSent(tenantId: string, sent: boolean) {
  const owner = moneyOwner(tenantId);
  if (owner?.moneyCode) saveAccount({ ...owner, moneyCode: { ...owner.moneyCode, sent } });
}
/** Null when it was right, else why not. */
export function tryMoneyCode(tenantId: string, typed: string): string | null {
  const owner = moneyOwner(tenantId), wait = owner && waitingMoneyCode(owner);
  if (!owner || !wait) return "There is no code waiting. Ask for a new one.";
  if (typed.replace(/\D/g, "") === wait.code) {
    saveAccount({ ...owner, moneyOk: true, moneyCode: undefined });
    addAudit({ type: "money-code", text: "The owner confirmed with the code sent to their phone", tenantId, actor: owner.phone || owner.email });
    return null;
  }
  const tries = wait.tries + 1;
  saveAccount({ ...owner, moneyCode: tries >= TRIES ? undefined : { ...wait, tries } });
  return tries >= TRIES ? "Wrong code too many times. Ask for a new one." : "That is not the code. Check it and try again.";
}
