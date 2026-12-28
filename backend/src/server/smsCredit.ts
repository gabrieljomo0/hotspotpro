// SMS a business buys from the platform when it has no SMS company of its own (Settings → Messages & alerts). The super
// admin sets the bundles and their prices (Message setup); nothing is on sale until there is a bundle and the platform's
// own SMS account works. Texts sent with bought SMS go out through the platform's account (see sendSms).

import crypto from "node:crypto";
import { addAudit, getTenant, listTenants, platformSettings, setPlatformSettings, updateTenant } from "./store";

export type SmsBundle = { id: string; sms: number; price: number };
const MAX_BUNDLES = 8;

/** The bundles on sale, smallest first. */
export const smsBundles = (): SmsBundle[] => [...(platformSettings().smsBundles ?? [])].sort((a, b) => a.sms - b.sms);

export function saveSmsBundles(raw: unknown): { bundles: SmsBundle[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "The SMS bundles must be a list." };
  if (raw.length > MAX_BUNDLES) return { error: `At most ${MAX_BUNDLES} bundles.` };
  const had = smsBundles();
  const bundles: SmsBundle[] = [];
  for (const row of raw as { id?: unknown; sms?: unknown; price?: unknown }[]) {
    const sms = Number(row?.sms), price = Math.round(Number(row?.price) * 100) / 100;
    if (!Number.isInteger(sms) || sms < 10 || sms > 100_000) return { error: "Each bundle needs 10 to 100,000 SMS." };
    if (!(price >= 1 && price <= 1_000_000)) return { error: `Enter the price of the bundle with ${sms} SMS (at least 1).` };
    if (bundles.some((b) => b.sms === sms)) return { error: `There are two bundles with ${sms} SMS.` };
    bundles.push({ id: had.find((b) => b.id === row.id)?.id ?? `sb_${crypto.randomBytes(4).toString("hex")}`, sms, price });
  }
  setPlatformSettings({ smsBundles: bundles });
  return { bundles: smsBundles() };
}

const GSM = /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[\]~|€]*$/;
/** How many SMS a text is charged as: 160 letters, or 70 when it has letters outside the phone alphabet; less in each part of a longer one. */
export function smsParts(text: string): number {
  const plain = GSM.test(text);
  const length = plain ? text.length + (text.match(/[\^{}\\[\]~|€]/g)?.length ?? 0) : text.length;
  const [one, more] = plain ? [160, 153] : [70, 67];
  return length <= one ? 1 : Math.ceil(length / more);
}

export const smsLeft = (tenantId: string | null | undefined) => (tenantId && getTenant(tenantId)?.smsCredit?.left) || 0;

/** Take SMS before sending, so two texts at once cannot use the same ones. False when there are not enough. */
export function takeSms(tenantId: string, count: number): boolean {
  const c = getTenant(tenantId)?.smsCredit;
  if (!c || c.left < count) return false;
  updateTenant(tenantId, { smsCredit: { ...c, left: c.left - count } });
  return true;
}
/** A text that did not go out costs nothing. */
export function putBackSms(tenantId: string, count: number) {
  const c = getTenant(tenantId)?.smsCredit;
  if (c) updateTenant(tenantId, { smsCredit: { ...c, left: c.left + count } });
}
export function addSmsCredit(tenantId: string, count: number) {
  const c = getTenant(tenantId)?.smsCredit ?? { left: 0, added: 0 };
  updateTenant(tenantId, { smsCredit: { left: c.left + count, added: c.added + count } });
}

/** Super admin: give SMS for free, or take some back (a minus number; never below 0). */
export function giveSms(tenantId: unknown, count: unknown, by: string): { left: number } | { error: string } {
  const tenant = typeof tenantId === "string" ? getTenant(tenantId) : null;
  if (!tenant) return { error: "Choose the business." };
  const n = Number(count);
  if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 100_000) return { error: "Enter how many SMS, up to 100,000." };
  const change = n < 0 ? -Math.min(-n, smsLeft(tenant.id)) : n;
  if (!change) return { error: `${tenant.name} has no SMS left to take back.` };
  addSmsCredit(tenant.id, change);
  addAudit({ type: "billing", text: `${change > 0 ? `${change} SMS given to` : `${-change} SMS taken back from`} ${tenant.name}.`, tenantId: tenant.id, actor: by });
  return { left: smsLeft(tenant.id) };
}

/** Super admin: businesses that ever had SMS from the platform. */
export const smsHolders = () => listTenants().filter((t) => t.smsCredit).map((t) => ({ id: t.id, name: t.name, left: t.smsCredit!.left, added: t.smsCredit!.added })).sort((a, b) => b.added - a.added);
