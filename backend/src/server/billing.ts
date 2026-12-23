// HotspotPro subscription payments through Paystack, with automatic renewal.
//
//  - The owner pays for 1–36 months on Paystack's checkout (card or mobile money). When Paystack
//    confirms the payment (on return to the dashboard, or by webhook), the months are added.
//  - If the owner ticked "Renew automatically" and Paystack says the payment method can be charged
//    again (cards; some mobile money wallets), it is saved on the business. Shortly before the paid
//    days run out (and during the 7 renewal days) the server charges it for another period. When the
//    account has no money the charge fails and is tried again later; the owner can still pay by hand.
//
// The secret key and the monthly price are set in Super admin → Receive payments (or on the server:
// PAYSTACK_SECRET_KEY, HOTSPOTPRO_MONTHLY_FEE, default 6). The currency is PAYSTACK_CURRENCY (default GHS).

import crypto from "node:crypto";
import { accessDecision, extendAccess } from "./accessGate";
import { detectNetwork, normalizeGhanaPhone } from "./payments";
import { creditReferral } from "./referrals";
import { extendSiteBlock, siteBlockPlan } from "./siteBlock";
import { addAudit, forEachTenant, getTenant, listAccounts, platformSettings, setPlatformSettings, updateTenant, withTenant, type TenantRecord } from "./store";
import { readKey } from "./vault";

const API = (process.env.PAYSTACK_API_URL || "https://api.paystack.co").replace(/\/+$/, "");
const DAY = 86400000;
/** Start trying automatic renewal this long before the paid days end. */
const RENEW_AHEAD_MS = 2 * DAY;
/** Wait this long between automatic attempts for the same business. */
const RETRY_MS = 12 * 3600 * 1000;

export type BillingInfo = {
  autoRenew: boolean;
  months: number;
  authorization?: { code: string; email: string; channel: string; label: string; reusable: boolean } | null;
  lastAttemptAt?: string;
  lastResult?: string;
  /** The MoMo number last used to pay, offered again next time. */
  momoPhone?: string;
  payments?: Array<{ reference: string; at: string; amount: number; currency: string; months: number; channel: string; auto: boolean; product?: Product }>;
};

export function paystackKey() {
  return readKey("paystack") || (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
}
export function paystackEnabled() {
  return paystackKey().length > 0;
}
export function monthlyPrice() {
  const set = platformSettings().monthlyFee;
  if (set && set > 0) return set;
  const fee = Number(process.env.HOTSPOTPRO_MONTHLY_FEE);
  return Number.isFinite(fee) && fee > 0 ? fee : 6;
}
/** False while nobody has chosen a price (the built-in 6 is used). */
export function monthlyPriceChosen() {
  return Number(platformSettings().monthlyFee) > 0 || Number(process.env.HOTSPOTPRO_MONTHLY_FEE) > 0;
}
/** Super admin changes the price. The old one still counts for two days, for payments already started. */
export function setMonthlyPrice(price: number) {
  const before = monthlyPrice();
  if (price !== before) setPlatformSettings({ monthlyFee: price, monthlyFeeBefore: { price: before, untilMs: Date.now() + 2 * DAY } });
}
/** The least a month may have cost for a payment arriving now. */
function lowestMonthlyPrice() {
  const old = platformSettings().monthlyFeeBefore;
  return old && old.untilMs > Date.now() ? Math.min(old.price, monthlyPrice()) : monthlyPrice();
}
export function billingCurrency() {
  return (process.env.PAYSTACK_CURRENCY || "GHS").toUpperCase();
}

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** What is being paid for: the HotspotPro subscription, or the Site blocking add-on. */
export type Product = "subscription" | "siteblock";
const KIND: Record<Product, string> = { subscription: "hotspotpro-subscription", siteblock: "hotspotpro-siteblock" };
const priceOf = (product: Product) => (product === "siteblock" ? siteBlockPlan().price : monthlyPrice());

function billingOf(tenant: TenantRecord | null): BillingInfo {
  return { autoRenew: false, months: 1, payments: [], ...((tenant as TenantRecord & { billing?: BillingInfo })?.billing ?? {}) };
}
function saveBilling(tenantId: string, patch: Partial<BillingInfo>) {
  const tenant = getTenant(tenantId);
  if (!tenant) return;
  updateTenant(tenantId, { billing: { ...billingOf(tenant), ...patch } } as Partial<TenantRecord>);
}

export async function paystack(path: string, init: { method?: string; body?: unknown } = {}) {
  const response = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${paystackKey()}`, "Content-Type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  // No answer (network down, timeout): say so instead of failing the whole request.
  if (!response) return { ok: false, message: "Could not reach Paystack. Try again in a minute.", data: {} as Record<string, unknown> };
  const json = (await response.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: Record<string, unknown> };
  return { ok: response.ok && json.status === true, message: json.message ?? `Paystack answered ${response.status}`, data: json.data ?? {} };
}

function ownerPhone(tenant: TenantRecord | null) {
  const owner = tenant ? (listAccounts().find((a) => a.id === tenant.ownerAccountId) as { phone?: string; whatsapp?: string } | undefined) : undefined;
  const phone = normalizeGhanaPhone(owner?.phone || owner?.whatsapp || "");
  return detectNetwork(phone) === "unknown" ? "" : phone;
}

/** The email Paystack needs: the owner's, or a stand-in made from the business code. */
function payerEmail(tenant: TenantRecord) {
  const owner = listAccounts().find((a) => a.id === tenant.ownerAccountId);
  const email = (owner?.email ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : `owner-${tenant.tag}@billing.hotspotpro.app`;
}

export function billingSummary(tenantId: string) {
  const tenant = getTenant(tenantId);
  const billing = billingOf(tenant);
  return {
    enabled: paystackEnabled(),
    monthlyFee: monthlyPrice(),
    currency: billingCurrency(),
    autoRenew: billing.autoRenew && !!billing.authorization?.reusable,
    wantsAutoRenew: billing.autoRenew,
    months: billing.months,
    method: billing.authorization ? { channel: billing.authorization.channel, label: billing.authorization.label, reusable: billing.authorization.reusable } : null,
    lastAttemptAt: billing.lastAttemptAt ?? null,
    lastResult: billing.lastResult ?? null,
    momoPhone: billing.momoPhone || ownerPhone(tenant),
    payments: (billing.payments ?? []).slice(0, 50),
  };
}

/** Start a payment: returns Paystack's checkout link. */
export async function startPayment(tenantId: string, input: { months: number; autoRenew: boolean; callbackUrl: string; product?: Product }) {
  const product = input.product ?? "subscription";
  const tenant = getTenant(tenantId);
  if (!tenant) return { error: "Unknown business." };
  if (!paystackEnabled()) return { error: "Online payment is not set up yet. Contact HotspotPro support." };
  const months = Math.min(36, Math.max(1, Math.round(input.months)));
  const amount = round2(months * priceOf(product));
  const reference = `HSP-${tenant.tag}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`.toUpperCase();
  const result = await paystack("/transaction/initialize", {
    method: "POST",
    body: {
      email: payerEmail(tenant),
      amount: Math.round(amount * 100),
      currency: billingCurrency(),
      reference,
      callback_url: input.callbackUrl,
      metadata: { tenantId, months, autoRenew: product === "subscription" && input.autoRenew, kind: KIND[product] },
    },
  });
  if (!result.ok || typeof result.data.authorization_url !== "string") return { error: result.message || "Could not start the payment." };
  if (product === "subscription") saveBilling(tenantId, { months, autoRenew: input.autoRenew });
  return { url: result.data.authorization_url as string, reference };
}

export type PaystackTransaction = {
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  channel?: string;
  customer?: { email?: string };
  authorization?: { authorization_code?: string; reusable?: boolean; channel?: string; card_type?: string; last4?: string; bank?: string; mobile_money_number?: string; brand?: string };
  metadata?: { tenantId?: string; months?: number | string; autoRenew?: boolean | string; kind?: string; auto?: boolean | string } | string;
};

export function metaOf(tx: PaystackTransaction) {
  const meta = typeof tx.metadata === "string" ? (() => { try { return JSON.parse(tx.metadata as string); } catch { return {}; } })() : tx.metadata ?? {};
  return meta as { tenantId?: string; months?: number | string; autoRenew?: boolean | string; kind?: string; auto?: boolean | string };
}

/**
 * A successful Paystack transaction: add the months (once per reference), credit the referrer and
 * keep the payment method for automatic renewal when asked for. Safe to call more than once.
 */
export function applyPayment(tx: PaystackTransaction): { applied: boolean; tenantId?: string; months?: number; message: string } {
  if (tx.status !== "success" || !tx.reference) return { applied: false, message: "The payment did not go through." };
  const meta = metaOf(tx);
  const product: Product | null = meta.kind === KIND.subscription ? "subscription" : meta.kind === KIND.siteblock ? "siteblock" : null;
  if (!product || !meta.tenantId) return { applied: false, message: "Not a HotspotPro subscription payment." };
  const tenant = getTenant(meta.tenantId);
  if (!tenant) return { applied: false, message: "Unknown business." };
  const billing = billingOf(tenant);
  const months = Math.min(36, Math.max(1, Math.round(Number(meta.months) || 1)));
  if ((billing.payments ?? []).some((p) => p.reference === tx.reference)) return { applied: false, tenantId: tenant.id, months, message: "Already added." };
  // The amount must cover the months at the platform price (paid in the platform currency).
  const expected = Math.round(months * (product === "subscription" ? lowestMonthlyPrice() : priceOf(product)) * 100);
  if ((tx.currency ?? "").toUpperCase() !== billingCurrency() || Number(tx.amount) < expected) {
    addAudit({ type: "billing", text: `Paystack payment ${tx.reference} was less than the price and was not applied.`, tenantId: tenant.id });
    return { applied: false, tenantId: tenant.id, message: "The amount paid does not match the price." };
  }
  const amount = round2(Number(tx.amount) / 100);
  if (product === "siteblock") {
    extendSiteBlock(tenant.id, months);
    saveBilling(tenant.id, {
      payments: [{ reference: tx.reference, at: new Date().toISOString(), amount, currency: billingCurrency(), months, channel: tx.channel ?? "", auto: false, product }, ...(billing.payments ?? [])].slice(0, 200),
    });
    addAudit({ type: "billing", text: `Site blocking paid: ${amount} ${billingCurrency()} for ${months} month(s).`, tenantId: tenant.id });
    return { applied: true, tenantId: tenant.id, months, message: `Site blocking: ${months} month(s) added.` };
  }
  withTenant(tenant.id, () => {
    extendAccess(months);
    creditReferral(tenant.id, months, amount);
  });
  const auth = tx.authorization;
  const wantsAuto = meta.autoRenew === true || meta.autoRenew === "true" || billing.autoRenew;
  const label = auth?.last4 ? `${auth.brand || auth.card_type || "Card"} ending ${auth.last4}` : auth?.mobile_money_number ? `Mobile money ${auth.mobile_money_number}` : auth?.bank || tx.channel || "Paystack";
  const authorization =
    auth?.authorization_code && wantsAuto
      ? { code: auth.authorization_code, email: tx.customer?.email ?? payerEmail(tenant), channel: auth.channel || tx.channel || "", label, reusable: auth.reusable === true }
      : billing.authorization ?? null;
  const auto = meta.auto === true || meta.auto === "true";
  saveBilling(tenant.id, {
    // Automatic charges keep the period the owner chose at checkout.
    months: auto ? billing.months : months,
    autoRenew: wantsAuto,
    authorization,
    lastResult: auto ? "Renewed automatically." : billing.lastResult,
    payments: [{ reference: tx.reference, at: new Date().toISOString(), amount, currency: billingCurrency(), months, channel: tx.channel ?? "", auto }, ...(billing.payments ?? [])].slice(0, 200),
  });
  addAudit({ type: "billing", text: `${auto ? "Automatic renewal" : "Paystack payment"}: ${amount} ${billingCurrency()} for ${months} month(s).`, tenantId: tenant.id });
  return { applied: true, tenantId: tenant.id, months, message: `${months} month(s) added.` };
}

/** Ask Paystack about a payment (after the owner comes back from checkout). */
export async function verifyPayment(tenantId: string, reference: string) {
  if (!paystackEnabled()) return { error: "Online payment is not set up." };
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference)) return { error: "Unknown payment." };
  const result = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (!result.ok) return { error: result.message };
  const tx = result.data as PaystackTransaction;
  if (metaOf(tx).tenantId !== tenantId) return { error: "This payment belongs to another business." };
  const applied = applyPayment(tx);
  if (tx.status !== "success") return { error: tx.status === "abandoned" ? "The payment was not finished." : "The payment did not go through." };
  return { ok: true, ...applied };
}

/** Paystack's webhook signature: HMAC-SHA512 of the raw body with the secret key. */
export function webhookSignatureValid(raw: string, signature: string | null) {
  if (!paystackEnabled() || !signature) return false;
  const expected = crypto.createHmac("sha512", paystackKey()).update(raw).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function setAutoRenew(tenantId: string, enabled: boolean) {
  saveBilling(tenantId, { autoRenew: enabled });
  return billingSummary(tenantId);
}
export function forgetPaymentMethod(tenantId: string) {
  saveBilling(tenantId, { authorization: null, autoRenew: false });
  return billingSummary(tenantId);
}

/** Charge a saved payment method for one more period. */
export async function chargeSaved(tenantId: string, now = Date.now()) {
  const tenant = getTenant(tenantId);
  const billing = billingOf(tenant);
  if (!tenant || !billing.autoRenew || !billing.authorization?.reusable) return { error: "No saved payment method." };
  const months = Math.min(36, Math.max(1, billing.months || 1));
  const reference = `HSP-AUTO-${tenant.tag}-${now.toString(36)}`.toUpperCase();
  saveBilling(tenantId, { lastAttemptAt: new Date(now).toISOString() });
  const result = await paystack("/transaction/charge_authorization", {
    method: "POST",
    body: {
      authorization_code: billing.authorization.code,
      email: billing.authorization.email,
      amount: Math.round(months * monthlyPrice() * 100),
      currency: billingCurrency(),
      reference,
      metadata: { tenantId, months, autoRenew: true, auto: true, kind: "hotspotpro-subscription" },
    },
  });
  const tx = result.data as PaystackTransaction;
  if (result.ok && tx.status === "success") return applyPayment(tx);
  // "pending"/"send_otp": Paystack finishes it later and tells us by webhook.
  const why = result.ok ? (tx.status === "failed" ? "Not enough money, or the payment was declined." : `Waiting for Paystack (${tx.status ?? "pending"}).`) : result.message;
  saveBilling(tenantId, { lastResult: why });
  addAudit({ type: "billing", text: `Automatic renewal did not complete: ${why}`, tenantId });
  return { error: why };
}

/** Businesses whose paid days end soon (or are in the 7 renewal days) and have automatic renewal on. */
export function dueForRenewal(now = Date.now(), force = false) {
  return forEachTenant((tenant) => {
    const billing = billingOf(tenant);
    if (!billing.autoRenew || !billing.authorization?.reusable) return null;
    const decision = withTenant(tenant.id, () => accessDecision(now));
    const due = decision.mode === "grace" || decision.mode === "locked" || decision.untilMs - now <= RENEW_AHEAD_MS;
    const waited = force || !billing.lastAttemptAt || now - Date.parse(billing.lastAttemptAt) >= RETRY_MS;
    return due && waited ? tenant.id : null;
  }).filter((id): id is string => !!id);
}

let running = false;
export async function runAutoRenewals(now = Date.now(), force = false) {
  if (running || !paystackEnabled()) return 0;
  running = true;
  try {
    const due = dueForRenewal(now, force);
    for (const id of due) await chargeSaved(id, now).catch(() => undefined);
    return due.length;
  } finally {
    running = false;
  }
}

export function startAutoRenewals() {
  setTimeout(() => void runAutoRenewals(), 60_000).unref();
  setInterval(() => void runAutoRenewals(), 3600 * 1000).unref();
}

// ---- Mobile money straight to the phone ----
// Paystack's Charge API sends the MoMo approval prompt to the owner's phone: they type their PIN there and
// the payment is done. No checkout page and no one-time code. (Telecel sometimes asks for a voucher
// code instead; then the owner types the code Telecel sends them.)

export const PROVIDERS: Record<string, string> = { mtn: "mtn", telecel: "vod", "at-money": "atl" };

export type MomoState = { reference: string; status: "prompt" | "otp" | "paid" | "failed"; message: string; months?: number };

function momoState(reference: string, tx: PaystackTransaction & { display_text?: string; gateway_response?: string; message?: string }, tenantId: string): MomoState {
  const status = tx.status ?? "";
  if (status === "success") {
    const applied = applyPayment(tx);
    if (applied.tenantId && applied.tenantId !== tenantId) return { reference, status: "failed", message: "This payment belongs to another business." };
    return { reference, status: "paid", months: applied.months, message: applied.applied ? applied.message : applied.message === "Already added." ? "Payment received." : applied.message };
  }
  if (status === "send_otp") return { reference, status: "otp", message: tx.display_text || "Enter the code your network sent you." };
  if (status === "failed" || status === "abandoned" || status === "reversed") {
    return { reference, status: "failed", message: tx.gateway_response || tx.message || "The payment was declined or cancelled." };
  }
  // pay_offline / pending / ongoing / processing: waiting for the PIN on the phone.
  return { reference, status: "prompt", message: tx.display_text || "Check your phone and enter your MoMo PIN to approve." };
}

/** Send the MoMo PIN prompt to the owner's phone. */
export async function startMomoPayment(tenantId: string, input: { months: number; autoRenew: boolean; phone: string; product?: Product }): Promise<MomoState | { error: string }> {
  const product = input.product ?? "subscription";
  const tenant = getTenant(tenantId);
  if (!tenant) return { error: "Unknown business." };
  if (!paystackEnabled()) return { error: "Online payment is not set up yet. Contact HotspotPro support." };
  const phone = normalizeGhanaPhone(input.phone);
  const provider = PROVIDERS[detectNetwork(phone)];
  if (!provider) return { error: "Enter an MTN, Telecel or AirtelTigo Mobile Money number, like 0241234567." };
  const months = Math.min(36, Math.max(1, Math.round(input.months)));
  const reference = `HSP-${tenant.tag}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`.toUpperCase();
  const result = await paystack("/charge", {
    method: "POST",
    body: {
      email: payerEmail(tenant),
      amount: Math.round(months * priceOf(product) * 100),
      currency: billingCurrency(),
      reference,
      mobile_money: { phone, provider },
      metadata: { tenantId, months, autoRenew: product === "subscription" && input.autoRenew, kind: KIND[product] },
    },
  });
  if (!result.ok && !result.data.status) return { error: result.message || "Could not send the payment prompt." };
  saveBilling(tenantId, product === "subscription" ? { months, autoRenew: input.autoRenew, momoPhone: phone } : { momoPhone: phone });
  addAudit({ type: "billing", text: `MoMo payment prompt sent for ${months} month(s)${product === "siteblock" ? " of Site blocking" : ""}.`, tenantId });
  // A success is only trusted from Paystack's own record of the payment.
  if (result.data.status === "success") return momoStatus(tenantId, reference);
  return momoState(reference, { ...(result.data as PaystackTransaction), status: String(result.data.status ?? "pending") }, tenantId);
}

/** Has the owner approved the prompt yet? */
export async function momoStatus(tenantId: string, reference: string): Promise<MomoState | { error: string }> {
  if (!paystackEnabled()) return { error: "Online payment is not set up." };
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference)) return { error: "Unknown payment." };
  const result = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  // Paystack may not know a brand-new charge for a moment.
  if (!result.ok) return { reference, status: "prompt", message: "Waiting for you to approve on your phone." };
  const tx = result.data as PaystackTransaction;
  if (metaOf(tx).tenantId !== tenantId) return { error: "This payment belongs to another business." };
  return momoState(reference, tx, tenantId);
}

/** Telecel: the code the network sent by SMS. */
export async function submitMomoCode(tenantId: string, reference: string, otp: string): Promise<MomoState | { error: string }> {
  if (!paystackEnabled()) return { error: "Online payment is not set up." };
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference) || !/^[0-9A-Za-z]{3,12}$/.test(otp.trim())) return { error: "Enter the code you were sent." };
  const check = await momoStatus(tenantId, reference);
  if ("error" in check) return check;
  const result = await paystack("/charge/submit_otp", { method: "POST", body: { otp: otp.trim(), reference } });
  if (!result.ok && !result.data.status) return { error: result.message || "That code was not accepted." };
  if (result.data.status === "success") return momoStatus(tenantId, reference);
  return momoState(reference, { ...(result.data as PaystackTransaction), status: String(result.data.status ?? "pending") }, tenantId);
}
