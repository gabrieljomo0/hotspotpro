// ISP subscriptions: people pay their internet provider's bill (Starlink by default) through HotspotPro,
// with Mobile Money (MTN, Telecel, AirtelTigo) or a card on Paystack, and HotspotPro keeps a small fee.
//
//  - A subscription is the customer's account with the provider (account number, email), their monthly
//    bill and the date it is paid up to. Anyone can add one from the landing page (/isp) and pay through a
//    private link; a business can add its own from the dashboard.
//  - The customer pays bill × months + the fee (Super admin → ISP subscriptions, 2% to start). Providers
//    like Starlink have no way for another system to pay a customer's bill, so the super admin pays the
//    provider and marks the payment "Paid to Starlink"; the customer gets a text when that is done.
//  - Reminders by text 7, 3 and 1 days before the date, on the day, and every day for 14 days after, until
//    they pay. With "Renew automatically" and a card or wallet Paystack can charge again, it is charged 2
//    days before; if that fails (no money), the reminders carry on.

import crypto from "node:crypto";
import { billingCurrency, metaOf, paystack, paystackEnabled, PROVIDERS, type PaystackTransaction } from "./billing";
import { detectNetwork, normalizeGhanaPhone } from "./payments";
import { sendSms } from "./sms";
import {
  addAudit, listAccounts, platformSettings, setPlatformSettings, withTenant,
  type IspPaymentRecord, type IspSettings, type IspSubscriptionRecord,
} from "./store";

export const ISP_KIND = "hotspotpro-isp";
const DAY = 86400000;
const RETRY_MS = 12 * 3600 * 1000;
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export const DEFAULT_ISP: IspSettings = { on: false, landing: false, feePercent: 2, providers: [{ id: "starlink", name: "Starlink" }] };

export function ispSettings(): IspSettings {
  const s = platformSettings().ispSettings;
  return { ...DEFAULT_ISP, ...(s ?? {}), providers: s?.providers?.length ? s.providers : DEFAULT_ISP.providers };
}

export function saveIspSettings(input: Record<string, unknown>): IspSettings | { error: string } {
  const now = ispSettings();
  const fee = input.feePercent === undefined ? now.feePercent : Number(input.feePercent);
  if (!Number.isFinite(fee) || fee < 0 || fee > 20) return { error: "The fee must be 0 to 20%." };
  let providers = now.providers;
  if (Array.isArray(input.providers)) {
    providers = [];
    for (const raw of input.providers.slice(0, 20)) {
      const name = String((raw as { name?: unknown })?.name ?? "").trim().slice(0, 40);
      if (!name) continue;
      const given = String((raw as { id?: unknown })?.id ?? "");
      const id = /^[a-z0-9-]{2,30}$/.test(given) ? given : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || `isp-${providers.length + 1}`;
      if (!providers.some((p) => p.id === id)) providers.push({ id, name });
    }
    if (!providers.length) return { error: "Keep at least one provider." };
  }
  const next: IspSettings = {
    on: input.on === undefined ? now.on : input.on === true,
    landing: input.landing === undefined ? now.landing : input.landing === true,
    feePercent: round2(fee),
    providers,
  };
  setPlatformSettings({ ispSettings: next });
  return next;
}

/** What the landing page and the forms need. */
export function publicIsp() {
  const s = ispSettings();
  return { on: s.on, landing: s.on && s.landing, feePercent: s.feePercent, providers: s.providers, currency: billingCurrency(), payOnline: paystackEnabled() };
}

const subs = () => platformSettings().ispSubs ?? [];
function saveSub(sub: IspSubscriptionRecord) {
  const list = subs();
  const i = list.findIndex((s) => s.id === sub.id);
  const next = { ...sub, updatedAt: new Date().toISOString() };
  setPlatformSettings({ ispSubs: i < 0 ? [next, ...list] : list.map((s, j) => (j === i ? next : s)) });
  return next;
}

/** The fee and total for paying `months` of a bill. */
export function priceFor(monthlyBill: number, months: number, feePercent = ispSettings().feePercent) {
  const bill = round2(monthlyBill * months);
  const fee = round2((bill * feePercent) / 100);
  return { bill, fee, total: round2(bill + fee) };
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
function addMonths(iso: string, months: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

/** What the customer (or the business) sees: no secrets, no saved card code. */
export function subView(sub: IspSubscriptionRecord, now = Date.now()) {
  const s = ispSettings();
  const provider = s.providers.find((p) => p.id === sub.providerId)?.name ?? sub.providerId;
  const daysLeft = Math.ceil((dayMs(sub.paidUntil) - now) / DAY);
  return {
    id: sub.id, key: sub.key, providerId: sub.providerId, provider, accountNumber: sub.accountNumber, accountEmail: sub.accountEmail ?? "",
    label: sub.label ?? "", name: sub.name, phone: sub.phone, email: sub.email ?? "", monthlyBill: sub.monthlyBill,
    paidUntil: sub.paidUntil, daysLeft, status: daysLeft < 0 ? "overdue" : daysLeft <= 7 ? "due" : "paid",
    autoRenew: sub.autoRenew, months: sub.months || 1,
    method: sub.authorization ? { label: sub.authorization.label, reusable: sub.authorization.reusable } : null,
    momoPhone: sub.momoPhone || sub.phone, lastResult: sub.lastResult ?? "",
    feePercent: s.feePercent, currency: billingCurrency(),
    payments: sub.payments.slice(0, 30).map((p) => ({ reference: p.reference, at: p.at, months: p.months, bill: p.bill, fee: p.fee, total: p.total, channel: p.channel, auto: p.auto, forwarded: !!p.forwardedAt })),
  };
}

function text(v: unknown, max: number) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Check the form: account details, the bill and the date it is paid up to. */
function readDetails(input: Record<string, unknown>, current?: IspSubscriptionRecord): Omit<IspSubscriptionRecord, "id" | "key" | "payments" | "createdAt" | "updatedAt" | "autoRenew" | "months"> | { error: string } {
  const s = ispSettings();
  const providerId = text(input.providerId, 30) || current?.providerId || s.providers[0]!.id;
  if (!s.providers.some((p) => p.id === providerId)) return { error: "Choose the internet provider." };
  const accountNumber = text(input.accountNumber, 40).toUpperCase();
  if (accountNumber.length < 4) return { error: "Enter the account number (on Starlink: Account → the number starting with ACC-)." };
  const accountEmail = text(input.accountEmail, 120);
  if (accountEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(accountEmail)) return { error: "The account email does not look right." };
  const name = text(input.name, 80);
  if (name.length < 2) return { error: "Enter your name." };
  const phone = normalizeGhanaPhone(text(input.phone, 20));
  if (detectNetwork(phone) === "unknown") return { error: "Enter your phone number, like 0241234567. Reminders come to it." };
  const email = text(input.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: "Your email does not look right." };
  const monthlyBill = round2(Number(input.monthlyBill));
  if (!(monthlyBill >= 1 && monthlyBill <= 100000)) return { error: "Enter your monthly bill in GH₵, as on your Starlink app." };
  const paidUntil = text(input.paidUntil, 10) || current?.paidUntil || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidUntil) || Number.isNaN(dayMs(paidUntil))) return { error: "Enter the date of your next bill." };
  const ms = dayMs(paidUntil);
  if (ms < Date.now() - 90 * DAY || ms > Date.now() + 400 * DAY) return { error: "The next bill date must be within the last 3 months or the next year." };
  return { providerId, accountNumber, accountEmail: accountEmail || undefined, label: text(input.label, 40) || undefined, name, phone, email: email || undefined, monthlyBill, paidUntil, tenantId: current?.tenantId };
}

export function findSub(id: string, key: string | null, tenantId?: string | null) {
  const sub = subs().find((s) => s.id === id);
  if (!sub) return null;
  if (tenantId && sub.tenantId === tenantId) return sub;
  if (!key || key.length !== sub.key.length) return null;
  return crypto.timingSafeEqual(Buffer.from(key), Buffer.from(sub.key)) ? sub : null;
}

export function createSub(input: Record<string, unknown>, tenantId?: string) {
  if (!ispSettings().on) return { error: "ISP subscriptions are not open yet." };
  if (tenantId && subs().filter((s) => s.tenantId === tenantId).length >= 50) return { error: "A business can keep up to 50 subscriptions." };
  const d = readDetails(input);
  if ("error" in d) return d;
  const now = new Date().toISOString();
  const sub = saveSub({
    ...d, tenantId: tenantId || undefined,
    id: `isp_${crypto.randomBytes(5).toString("hex")}`, key: crypto.randomBytes(16).toString("hex"),
    autoRenew: false, months: 1, payments: [], createdAt: now, updatedAt: now,
  });
  addAudit({ type: "isp", text: `New ISP subscription: ${sub.name}, ${sub.accountNumber}${tenantId ? " (business)" : ""}.`, actor: "isp", tenantId });
  return { sub: subView(sub) };
}

export function updateSub(sub: IspSubscriptionRecord, input: Record<string, unknown>) {
  const d = readDetails({ ...subView(sub), ...input }, sub);
  if ("error" in d) return d;
  const next: IspSubscriptionRecord = { ...sub, ...d };
  if (typeof input.autoRenew === "boolean") next.autoRenew = input.autoRenew;
  if (input.forgetMethod === true) {
    next.authorization = null;
    next.autoRenew = false;
  }
  // A new date: the reminders start over for it.
  if (next.paidUntil !== sub.paidUntil) next.reminded = undefined;
  return { sub: subView(saveSub(next)) };
}

export function deleteSub(sub: IspSubscriptionRecord) {
  setPlatformSettings({ ispSubs: subs().filter((s) => s.id !== sub.id) });
  return { ok: true };
}

export const subsOfTenant = (tenantId: string) => subs().filter((s) => s.tenantId === tenantId).map((s) => subView(s));

// ---- paying ----

function payerEmail(sub: IspSubscriptionRecord) {
  const e = sub.email || sub.accountEmail || "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : `isp-${sub.id}@billing.hotspotpro.app`;
}

function startPending(sub: IspSubscriptionRecord, months: number, auto = false) {
  const reference = `ISP-${sub.id.slice(4)}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`.toUpperCase();
  const price = priceFor(sub.monthlyBill, months);
  const pending = [{ reference, months, ...price, auto, at: new Date().toISOString() }, ...(sub.pending ?? [])].slice(0, 10);
  return { reference, price, pending };
}

/** The record as it is now (another payment may have been added while Paystack was answering), with the new one waiting. */
function latest(sub: IspSubscriptionRecord, pending: IspSubscriptionRecord["pending"]): IspSubscriptionRecord {
  const now = subs().find((s) => s.id === sub.id) ?? sub;
  return { ...now, pending: [...(pending ?? []).slice(0, 1), ...(now.pending ?? [])].slice(0, 10) };
}

const meta = (sub: IspSubscriptionRecord, months: number, autoRenew: boolean, auto = false) => ({ kind: ISP_KIND, ispId: sub.id, months, autoRenew, auto });

function checkPay(sub: IspSubscriptionRecord, monthsIn: number): { error: string } | { months: number } {
  if (!ispSettings().on) return { error: "ISP subscriptions are not open right now." };
  if (!paystackEnabled()) return { error: "Online payment is not set up yet. Contact HotspotPro support." };
  const months = Math.round(monthsIn);
  if (!(months >= 1 && months <= 12)) return { error: "Choose 1 to 12 months." };
  return { months };
}

/** Card (or any Paystack method): returns Paystack's checkout link. */
export async function payByCard(sub: IspSubscriptionRecord, input: { months: number; autoRenew: boolean; callbackUrl: string }) {
  const ok = checkPay(sub, input.months);
  if ("error" in ok) return { error: ok.error };
  const { reference, price, pending } = startPending(sub, ok.months);
  const result = await paystack("/transaction/initialize", {
    method: "POST",
    body: {
      email: payerEmail(sub), amount: Math.round(price.total * 100), currency: billingCurrency(), reference,
      callback_url: input.callbackUrl, metadata: meta(sub, ok.months, input.autoRenew),
    },
  });
  if (!result.ok || typeof result.data.authorization_url !== "string") return { error: result.message || "Could not open Paystack." };
  saveSub({ ...latest(sub, pending), months: ok.months, autoRenew: input.autoRenew });
  return { url: result.data.authorization_url as string, reference };
}

export type IspMomoState = { reference: string; status: "prompt" | "otp" | "paid" | "failed"; message: string };

function momoState(reference: string, tx: PaystackTransaction & { display_text?: string; gateway_response?: string; message?: string }, subId: string): IspMomoState {
  const status = tx.status ?? "";
  if (status === "success") {
    const r = applyIspPayment(tx);
    if (r.subId && r.subId !== subId) return { reference, status: "failed", message: "This payment belongs to another subscription." };
    return { reference, status: "paid", message: r.message };
  }
  if (status === "send_otp") return { reference, status: "otp", message: tx.display_text || "Enter the code your network sent you." };
  if (status === "failed" || status === "abandoned" || status === "reversed") return { reference, status: "failed", message: tx.gateway_response || tx.message || "The payment was declined or cancelled." };
  return { reference, status: "prompt", message: tx.display_text || "Check your phone and enter your MoMo PIN to approve." };
}

/** Mobile money: the PIN prompt goes straight to the phone. */
export async function payByMomo(sub: IspSubscriptionRecord, input: { months: number; autoRenew: boolean; phone: string }): Promise<IspMomoState | { error: string }> {
  const ok = checkPay(sub, input.months);
  if ("error" in ok) return { error: ok.error };
  const phone = normalizeGhanaPhone(input.phone);
  const provider = PROVIDERS[detectNetwork(phone)];
  if (!provider) return { error: "Enter an MTN, Telecel or AirtelTigo Mobile Money number, like 0241234567." };
  const { reference, price, pending } = startPending(sub, ok.months);
  const result = await paystack("/charge", {
    method: "POST",
    body: {
      email: payerEmail(sub), amount: Math.round(price.total * 100), currency: billingCurrency(), reference,
      mobile_money: { phone, provider }, metadata: meta(sub, ok.months, input.autoRenew),
    },
  });
  if (!result.ok && !result.data.status) return { error: result.message || "Could not send the payment prompt." };
  saveSub({ ...latest(sub, pending), months: ok.months, autoRenew: input.autoRenew, momoPhone: phone });
  if (result.data.status === "success") return payStatus(sub.id, reference);
  return momoState(reference, { ...(result.data as PaystackTransaction), status: String(result.data.status ?? "pending") }, sub.id);
}

/** Has it been paid yet? (MoMo approval, or back from the card page.) Only Paystack's own record counts. */
export async function payStatus(subId: string, reference: string): Promise<IspMomoState | { error: string }> {
  if (!paystackEnabled()) return { error: "Online payment is not set up." };
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference)) return { error: "Unknown payment." };
  const result = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (!result.ok) return { reference, status: "prompt", message: "Waiting for you to approve on your phone." };
  const tx = result.data as PaystackTransaction;
  if ((metaOf(tx) as { ispId?: string }).ispId !== subId) return { error: "This payment belongs to another subscription." };
  return momoState(reference, tx, subId);
}

export async function submitOtp(subId: string, reference: string, otp: string): Promise<IspMomoState | { error: string }> {
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference) || !/^[0-9A-Za-z]{3,12}$/.test(otp.trim())) return { error: "Enter the code you were sent." };
  const check = await payStatus(subId, reference);
  if ("error" in check) return check;
  const result = await paystack("/charge/submit_otp", { method: "POST", body: { otp: otp.trim(), reference } });
  if (!result.ok && !result.data.status) return { error: result.message || "That code was not accepted." };
  if (result.data.status === "success") return payStatus(subId, reference);
  return momoState(reference, { ...(result.data as PaystackTransaction), status: String(result.data.status ?? "pending") }, subId);
}

export const isIspPayment = (tx: PaystackTransaction) => metaOf(tx).kind === ISP_KIND;

/** Text through the super admin's SMS gateway (Super admin → Settings → SMS). */
async function textCustomer(phone: string, message: string) {
  const owner = listAccounts().find((a) => a.role === "superadmin");
  if (!owner?.tenantId) return;
  await withTenant(owner.tenantId, () => sendSms(phone, message.slice(0, 450))).catch(() => undefined);
}

const money = (n: number) => `GH₵ ${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const siteUrl = () => (process.env.HOTSPOTPRO_SITE_URL || "https://hotspotpro-mu.vercel.app").replace(/\/+$/, "");
export const payLink = (sub: IspSubscriptionRecord) => `${siteUrl()}/isp?id=${sub.id}&k=${sub.key}`;

/** A successful Paystack payment: move the date on (once per reference) and queue it to be paid to the provider. */
export function applyIspPayment(tx: PaystackTransaction): { applied: boolean; subId?: string; message: string } {
  if (tx.status !== "success" || !tx.reference) return { applied: false, message: "The payment did not go through." };
  const m = metaOf(tx) as { ispId?: string; autoRenew?: boolean | string; auto?: boolean | string };
  const sub = subs().find((s) => s.id === m.ispId);
  if (!sub) return { applied: false, message: "Unknown subscription." };
  if (sub.payments.some((p) => p.reference === tx.reference)) return { applied: false, subId: sub.id, message: "Payment received." };
  const pend = (sub.pending ?? []).find((p) => p.reference === tx.reference);
  if (!pend) return { applied: false, subId: sub.id, message: "Unknown payment." };
  if ((tx.currency ?? "").toUpperCase() !== billingCurrency() || Number(tx.amount) < Math.round(pend.total * 100)) {
    addAudit({ type: "isp", text: `ISP payment ${tx.reference} was less than the amount due and was not applied.`, actor: "isp" });
    return { applied: false, subId: sub.id, message: "The amount paid does not match." };
  }
  const auth = tx.authorization;
  const auto = m.auto === true || m.auto === "true";
  const wantsAuto = m.autoRenew === true || m.autoRenew === "true" || (auto && sub.autoRenew);
  const label = auth?.last4 ? `${auth.brand || auth.card_type || "Card"} ending ${auth.last4}` : auth?.mobile_money_number ? `Mobile money ${auth.mobile_money_number}` : auth?.bank || tx.channel || "Paystack";
  const from = dayMs(sub.paidUntil) > Date.now() ? sub.paidUntil : isoDay(Date.now());
  const payment: IspPaymentRecord = {
    reference: tx.reference, at: new Date().toISOString(), months: pend.months, bill: pend.bill, fee: pend.fee, total: round2(Number(tx.amount) / 100),
    currency: billingCurrency(), channel: tx.channel ?? "", auto,
  };
  const next = saveSub({
    ...sub,
    paidUntil: addMonths(from, pend.months),
    reminded: undefined,
    autoRenew: wantsAuto,
    authorization: auth?.authorization_code && wantsAuto
      ? { code: auth.authorization_code, email: tx.customer?.email ?? payerEmail(sub), channel: auth.channel || tx.channel || "", label, reusable: auth.reusable === true }
      : sub.authorization ?? null,
    lastResult: auto ? "Renewed automatically." : sub.lastResult,
    pending: (sub.pending ?? []).filter((p) => p.reference !== tx.reference),
    payments: [payment, ...sub.payments].slice(0, 200),
  });
  const provider = ispSettings().providers.find((p) => p.id === sub.providerId)?.name ?? "your provider";
  addAudit({ type: "isp", text: `ISP payment ${payment.reference}: ${money(payment.total)} from ${sub.name} for ${provider} ${sub.accountNumber} (${pend.months} month(s), fee ${money(pend.fee)}). Pay ${money(pend.bill)} to ${provider}.`, actor: "isp", tenantId: sub.tenantId });
  void textCustomer(sub.phone, `HotspotPro: We received ${money(payment.total)} for your ${provider} (${sub.accountNumber}). We are paying ${provider} now; next bill ${next.paidUntil}. Ref ${payment.reference}.`);
  return { applied: true, subId: sub.id, message: `Payment received. Your ${provider} is paid to ${next.paidUntil}.` };
}

// ---- Super admin ----

export function superIsp() {
  const all = subs();
  const toForward = all.flatMap((s) => s.payments.filter((p) => !p.forwardedAt).map((p) => ({ ...p, subId: s.id })));
  const sum = (list: IspPaymentRecord[], k: "bill" | "fee" | "total") => round2(list.reduce((t, p) => t + p[k], 0));
  const payments = all.flatMap((s) => s.payments);
  return {
    settings: ispSettings(), payOnline: paystackEnabled(), currency: billingCurrency(),
    subs: all.map((s) => ({ ...subView(s), tenantId: s.tenantId ?? null, createdAt: s.createdAt, allPayments: s.payments, link: payLink(s) })),
    totals: { collected: sum(payments, "total"), fees: sum(payments, "fee"), toForward: sum(toForward, "bill"), toForwardCount: toForward.length },
  };
}

/** The super admin paid the provider: mark it and tell the customer. */
export function markForwarded(subId: string, reference: string, by: string, note: string) {
  const sub = subs().find((s) => s.id === subId);
  const p = sub?.payments.find((x) => x.reference === reference);
  if (!sub || !p) return { error: "Unknown payment." };
  if (p.forwardedAt) return { error: "Already marked as paid." };
  saveSub({ ...sub, payments: sub.payments.map((x) => (x.reference === reference ? { ...x, forwardedAt: new Date().toISOString(), forwardedBy: by, forwardNote: note.trim().slice(0, 120) || undefined } : x)) });
  const provider = ispSettings().providers.find((x) => x.id === sub.providerId)?.name ?? "your provider";
  addAudit({ type: "isp", text: `${by} paid ${money(p.bill)} to ${provider} for ${sub.accountNumber} (${reference}).`, actor: by, tenantId: sub.tenantId });
  void textCustomer(sub.phone, `HotspotPro: Your ${provider} (${sub.accountNumber}) has been paid: ${money(p.bill)}, to ${sub.paidUntil}. Thank you.`);
  return { ok: true };
}

// ---- reminders and automatic renewal ----

/** Which reminder is due now for this subscription, if any: d7, d3, d1, d0, then o1…o14 (days overdue). */
export function reminderStep(sub: IspSubscriptionRecord, now = Date.now()): string | null {
  const days = Math.ceil((dayMs(sub.paidUntil) - now) / DAY);
  const step = days > 7 ? null : days >= 4 ? "d7" : days >= 2 ? "d3" : days === 1 ? "d1" : days === 0 ? "d0" : -days <= 14 ? `o${-days}` : null;
  if (!step) return null;
  return sub.remindedFor === sub.paidUntil && sub.reminded === step ? null : step;
}

async function chargeSaved(sub: IspSubscriptionRecord, now: number) {
  const months = Math.min(12, Math.max(1, sub.months || 1));
  const { reference, price, pending } = startPending(sub, months, true);
  saveSub({ ...sub, pending, lastAttemptAt: new Date(now).toISOString() });
  const result = await paystack("/transaction/charge_authorization", {
    method: "POST",
    body: { authorization_code: sub.authorization!.code, email: sub.authorization!.email, amount: Math.round(price.total * 100), currency: billingCurrency(), reference, metadata: meta(sub, months, true, true) },
  });
  const tx = result.data as PaystackTransaction;
  if (result.ok && tx.status === "success") return applyIspPayment(tx);
  const why = result.ok ? (tx.status === "failed" ? "Not enough money, or the payment was declined." : `Waiting for Paystack (${tx.status ?? "pending"}).`) : result.message;
  const latest = subs().find((s) => s.id === sub.id);
  if (latest) saveSub({ ...latest, lastResult: why });
  return { applied: false, subId: sub.id, message: why };
}

let running = false;
export async function runIspReminders(now = Date.now()) {
  if (running || !ispSettings().on) return { renewed: 0, reminded: 0 };
  running = true;
  let renewed = 0;
  let reminded = 0;
  try {
    for (const sub of subs()) {
      const days = Math.ceil((dayMs(sub.paidUntil) - now) / DAY);
      // Automatic renewal from 2 days before, at most every 12 hours.
      if (paystackEnabled() && sub.autoRenew && sub.authorization?.reusable && days <= 2 && days >= -14 && (!sub.lastAttemptAt || now - Date.parse(sub.lastAttemptAt) >= RETRY_MS)) {
        const r = await chargeSaved(sub, now).catch(() => ({ applied: false }));
        if (r.applied) {
          renewed += 1;
          continue;
        }
      }
      const latest = subs().find((s) => s.id === sub.id);
      if (!latest) continue;
      // Texts only in the day (8:00 to 20:00 Ghana time); the step waits for the next hour in that window.
      const hour = new Date(now).getUTCHours();
      if (hour < 8 || hour >= 20) continue;
      const step = reminderStep(latest, now);
      if (!step) continue;
      const provider = ispSettings().providers.find((p) => p.id === latest.providerId)?.name ?? "internet";
      const { total } = priceFor(latest.monthlyBill, 1);
      const when = days > 0 ? `is due on ${latest.paidUntil}` : days === 0 ? "is due today" : `ran out on ${latest.paidUntil}`;
      const failed = latest.autoRenew && latest.lastResult && !/Renewed/.test(latest.lastResult) ? " Automatic renewal did not go through." : "";
      saveSub({ ...latest, reminded: step, remindedFor: latest.paidUntil });
      await textCustomer(latest.phone, `HotspotPro: Your ${provider} (${latest.accountNumber}) ${when}.${failed} Pay ${money(total)} for 1 month with MoMo or card: ${payLink(latest)}`);
      reminded += 1;
    }
  } finally {
    running = false;
  }
  return { renewed, reminded };
}

export function startIspReminders() {
  setTimeout(() => void runIspReminders(), 90_000).unref();
  setInterval(() => void runIspReminders(), 3600 * 1000).unref();
}
