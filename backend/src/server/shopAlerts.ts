// Tells the super admin about a shop order by text and email, with the whole invoice: who bought, what, how much,
// paid or not, and where to deliver. An order paid online is told when the money is in, one paid on delivery as soon
// as it is placed, and one paid by sending MoMo or a bank transfer when the buyer says it is sent. One reminder
// follows when an order is close to its delivery time and not delivered yet.

import { platformSms, platformSmsReady } from "./installers";
import { mailConfig, sendMail } from "./mail";
import { listOrders, saveOrder, shopCurrency } from "./shop";
import { DEFAULT_REGION, region } from "./region";
import { toInternational } from "./sms";
import { siteAddress } from "./siteAddress";
import { getTenant, listAccounts, platformSettings, setPlatformSettings, withTenant, type ShopOrderRecord } from "./store";

const HOUR = 3600_000, TRIES = 3;
export const DELIVER_HOURS = [6, 12, 24, 48, 72, 168];

/** Who is told and how. On until switched off. */
export function orderAlertSettings() {
  const s = platformSettings(), saved = s.orderAlerts ?? {};
  const me = listAccounts().find((a) => a.role === "superadmin");
  return {
    sms: saved.sms !== false, email: saved.email !== false, hours: saved.hours ?? 24,
    phone: saved.phone ?? s.deviceAlerts?.phone ?? me?.phone ?? "", emailTo: me?.email ?? "",
    whatsapp: saved.whatsapp ?? "",
    smsReady: platformSmsReady(), emailReady: mailConfig().ready,
  };
}

/** The super admin's own country, for a number typed without its country code. */
export function myDialCode() {
  const me = listAccounts().find((a) => a.role === "superadmin");
  return me && getTenant(me.tenantId) ? withTenant(me.tenantId, () => region().dialCode) : DEFAULT_REGION.dialCode;
}

/** A WhatsApp number, or a link with the number in it (wa.me/233…, wa.me/c/233…, api.whatsapp.com/send?phone=233…). Null when there is none. */
export function whatsappDigits(v: string): string | null {
  const text = v.trim(), link = /^(?:https?:\/\/)?(?:www\.)?(?:wa\.me|(?:api\.|web\.)?whatsapp\.com)\//i.test(text);
  const raw = link ? /(?:wa\.me\/(?:c\/)?|whatsapp\.com\/catalog\/|[?&]phone=)(?:\+|%2B)?(\d{9,15})(?!\w)/i.exec(text)?.[1] : /^\+?[0-9][0-9 ()-]{7,19}$/.test(text) ? toInternational(text, myDialCode()) : undefined;
  return raw && /^[1-9]\d{8,14}$/.test(raw) ? raw : null;
}

export function saveOrderAlerts(v: Record<string, unknown>): { ok: true } | { error: string } {
  const next = { ...platformSettings().orderAlerts };
  if (typeof v.sms === "boolean") next.sms = v.sms;
  if (typeof v.email === "boolean") next.email = v.email;
  if (v.hours !== undefined) {
    if (!DELIVER_HOURS.includes(Number(v.hours))) return { error: "Choose how fast you deliver." };
    next.hours = Number(v.hours);
  }
  if (typeof v.phone === "string") {
    const phone = v.phone.trim();
    if (phone && !/^\+?[0-9][0-9 ()-]{7,19}$/.test(phone)) return { error: "That phone number does not look right." };
    next.phone = phone;
  }
  if (typeof v.whatsapp === "string") {
    const digits = v.whatsapp.trim() ? whatsappDigits(v.whatsapp) : "";
    if (digits === null) return { error: "There is no phone number in that link. Type your WhatsApp number instead, like 0244 123 456." };
    next.whatsapp = digits;
  }
  setPlatformSettings({ orderAlerts: next });
  return { ok: true };
}

const online = (o: ShopOrderRecord) => o.payment?.method === "online";
/** The buyer sends the money to the shop's own MoMo or bank account. */
const sent = (o: ShopOrderRecord) => o.payment?.method === "transfer";
const WAIT = 30 * 60_000;
const paid = (o: ShopOrderRecord) => o.payment?.status === "paid";
/**
 * When it became an order to deliver: paid, or placed when it is paid on delivery. Null while an online payment is open.
 * Money the buyer sends themselves: when they say it is sent, or half an hour after the order when they say nothing.
 */
const startOf = (o: ShopOrderRecord, now = Date.now()) => (sent(o) ? (paid(o) ? o.payment!.paidAt! : o.payment!.saidAt ?? (o.payment!.status === "failed" || now - Date.parse(o.createdAt) >= WAIT ? o.createdAt : null)) : !online(o) ? o.createdAt : paid(o) ? o.payment!.paidAt ?? o.createdAt : o.payment?.status === "failed" ? o.createdAt : null);
/** Deliver before this time; null when it is not to be delivered (yet, or any more). */
export function dueBy(o: ShopOrderRecord, hours = orderAlertSettings().hours): string | null {
  const from = startOf(o);
  if (!from || o.status === "delivered" || o.status === "cancelled" || ((online(o) || sent(o)) && !paid(o))) return null;
  return new Date(Date.parse(from) + hours * HOUR).toISOString();
}

const line = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);
const cash = (o: ShopOrderRecord, n: number) => `${o.currency ?? shopCurrency()} ${n.toFixed(2)}`;
const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" }).format(new Date(iso)).replace("UTC", "GMT");
const mapLink = (o: ShopOrderRecord) => (o.gps ? `https://maps.google.com/?q=${o.gps.lat},${o.gps.lng}` : "");
const payWords = (o: ShopOrderRecord) => (sent(o) && !paid(o) ? (o.payment!.saidAt ? `CHECK YOUR ${o.payment!.channel === "bank" ? "BANK" : "MOMO"}: they say they sent ${cash(o, o.total)}, ID ${o.payment!.reference}` : `NOT PAID ${cash(o, o.total)} (they chose to send it by ${o.payment!.channel === "bank" ? "bank" : "MoMo"})`) : paid(o) ? `PAID ${cash(o, o.payment?.amount ?? o.total)}` : online(o) ? `NOT PAID ${cash(o, o.total)} (online payment did not start, call them)` : `Collect ${cash(o, o.total)} on delivery`);

/** The words of one order's message. The text is short; the email is the whole invoice. */
export function orderWords(o: ShopOrderRecord, late = false) {
  const due = dueBy(o), link = `${siteAddress()}/super-admin/shop?order=${o.number}`;
  const items = o.items.slice(0, 5).map((i) => `${i.qty} x ${line(i.name, 40)}`).join(", ") + (o.items.length > 5 ? ` and ${o.items.length - 5} more` : "");
  const head = late ? `Still to deliver: ${o.number}` : `New order ${o.number}`;
  return {
    sms: [`${head}. ${payWords(o)}.`, `${items}.`, `To: ${line(o.name, 40)}, ${o.phone}, ${line(o.address, 110)}, ${line(o.region, 40)}.`, mapLink(o), due ? `Deliver by ${time(due)}.` : "", link].filter(Boolean).join("\n"),
    subject: `${head}: ${payWords(o)}`,
    email: [
      `INVOICE ${o.number}`, payWords(o), due ? `Deliver by ${time(due)}` : "", "",
      ...o.items.map((i) => `${i.qty} x ${i.name} at ${cash(o, i.price)} = ${cash(o, i.total)}`),
      o.discount ? `${o.discount.label} (${o.discount.percent}%): -${cash(o, o.discount.amount)}` : "",
      `TOTAL ${cash(o, o.total)}`, "", "Deliver to", o.name, o.phone, o.email ?? "", `${o.address}, ${o.region}`, mapLink(o), o.note ? `Note: ${o.note}` : "", "", `Open the order: ${link}`,
    ].filter((l, i, all) => l !== "" || all[i - 1] !== "").join("\n"),
  };
}

const CHANNEL: Record<string, string> = { momo: "Mobile Money", mobile_money: "Mobile Money", card: "card", bank: "bank", bank_transfer: "bank transfer", ussd: "USSD" };
/** Opens the buyer's own WhatsApp with their whole invoice written to the shop's number: they only press send. "" without a number. */
export function invoiceLink(o: ShopOrderRecord): string {
  const to = orderAlertSettings().whatsapp;
  if (!to) return "";
  const p = o.payment;
  const text = [
    `*INVOICE ${o.number}*`, `Ordered: ${time(o.createdAt)}`, "",
    "*Payment*", (sent(o) && !paid(o) && p?.saidAt ? `Sent ${cash(o, o.total)} by ${CHANNEL[p.channel ?? ""]}, transaction ID ${p.reference}` : payWords(o)).replace("(online payment did not start, call them)", "(the online payment did not start)"),
    paid(o) && (online(o) || sent(o)) ? [CHANNEL[p?.channel ?? ""] ? `Paid with ${CHANNEL[p!.channel!]}` : "Paid online", p?.paidAt ? time(p.paidAt) : "", p?.reference ? `Reference ${p.reference}` : ""].filter(Boolean).join(", ") : "", "",
    "*Items*", ...o.items.slice(0, 40).map((i) => `${i.qty} x ${line(i.name, 80)} = ${cash(o, i.total)}`), o.items.length > 40 ? `and ${o.items.length - 40} more` : "",
    o.discount ? `${o.discount.label} (${o.discount.percent}%): -${cash(o, o.discount.amount)}` : "", `*Total: ${cash(o, o.total)}*`, "",
    "*Deliver to*", o.name, o.phone, `${line(o.address, 300)}, ${o.region}`, mapLink(o), o.note ? `Note: ${line(o.note, 300)}` : "",
  ].filter((l, i, all) => l !== "" || (i > 0 && all[i - 1] !== "")).join("\n");
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

async function tell(words: { sms: string; subject: string; email: string }) {
  const to = orderAlertSettings();
  const jobs: Promise<boolean>[] = [];
  if (to.sms && to.smsReady && to.phone) jobs.push(platformSms(to.phone, words.sms));
  if (to.email && to.emailReady && to.emailTo) jobs.push(sendMail(to.emailTo, words.subject, words.email));
  if (!jobs.length) return null;
  return (await Promise.allSettled(jobs)).some((r) => r.status === "fulfilled" && r.value);
}

let running = false, again = false;
/** Sends what has not been told yet. Called at every order and payment, and every minute for what could not be sent. */
export async function sendOrderAlerts(now = Date.now()): Promise<number> {
  if (running) { again = true; return 0; }
  running = true;
  let sent = 0;
  try {
    const { hours } = orderAlertSettings();
    for (const o of listOrders()) {
      const from = startOf(o, now);
      if (!from || o.status === "delivered" || o.status === "cancelled") continue;
      const a = o.alert ?? {}, age = now - Date.parse(from), due = dueBy(o, hours);
      const fresh = !a.at && (a.tries ?? 0) < TRIES && age < 24 * HOUR;
      // Once, when a quarter of the time is left. Not on its way yet, and never for an order long forgotten.
      const late = !fresh && !!due && !a.lateAt && (a.lateTries ?? 0) < TRIES && o.status !== "shipped" && age >= hours * HOUR * 0.75 && age < hours * HOUR + 24 * HOUR;
      if (!fresh && !late) continue;
      const ok = await tell(orderWords(o, late));
      if (ok === null) break; // nothing is connected: nobody to tell
      const latest = listOrders().find((x) => x.id === o.id); // it may have changed while the message went out
      if (!latest) continue;
      const at = new Date(now).toISOString(), was = latest.alert ?? {};
      saveOrder({ ...latest, alert: ok ? { ...was, ...(late ? { lateAt: at } : { at }) } : { ...was, ...(late ? { lateTries: (was.lateTries ?? 0) + 1 } : { tries: (was.tries ?? 0) + 1 }) } });
      if (ok) sent += 1;
    }
  } finally {
    running = false;
  }
  if (again) { again = false; return sent + (await sendOrderAlerts(now)); }
  return sent;
}

/** A pretend order to the super admin, to see that the messages arrive. */
export async function testOrderAlert(): Promise<{ ok: true } | { error: string }> {
  const ok = await tell({ sms: `HotspotPro: this is a test. New shop orders will reach you like this, with the items, the amount and where to deliver.`, subject: "Test: shop orders will reach you here", email: "This is a test. New shop orders will reach you like this, with the items, the amount and where to deliver." });
  return ok ? { ok: true } : { error: ok === null ? "Nothing is connected yet. Add your phone number and connect SMS or email first." : "The message was not accepted. Check Message setup." };
}

export function startOrderAlerts() {
  setInterval(() => void sendOrderAlerts().catch((e) => console.warn("[shop alerts]", e instanceof Error ? e.message : e)), 60_000).unref();
}
