// HotspotPro subscription payments through Paystack, with automatic renewal.
//
//  - What is owed is worked out in pricing.ts: a share of the sales after each month, or a flat fee per router
//    paid 1–36 months ahead. The owner pays it on Paystack (card or mobile money). When Paystack confirms the
//    payment (on return to the dashboard, or by webhook), it is marked paid or the months are added.
//  - On the flat fee the owner chooses which routers to pay for; only those get the months.
//  - The bill is kept with the payment's reference when it starts, and applied exactly as it was shown.
//  - If the owner ticked "Renew automatically" and Paystack says the payment method can be charged
//    again (cards; some mobile money wallets), it is saved on the business. Shortly before the paid
//    days run out (and during the 7 renewal days) the server charges it for another period. When the
//    account has no money the charge fails and is tried again later; the owner can still pay by hand.
//
// The secret key and the monthly price are set in Super admin → Receive payments (or on the server:
// PAYSTACK_SECRET_KEY, HOTSPOTPRO_MONTHLY_FEE, default 6). The currency is PAYSTACK_CURRENCY (default GHS).

import crypto from "node:crypto";
import { accessDecision, extendAccess } from "./accessGate";
import { noteLanded, takePayment, type MoneyKind } from "./payAccounts";
import { detectNetwork, normalizeGhanaPhone } from "./payments";
import {
  backToShare, billCreditUsed, billFor, billingCurrency, billTotal, coverage, EXTRAS, extendRouters, extraState, giveExtra, MIN_BILL, MONTH, monthlyPrice, monthlyPriceChosen, planOf, platformOwned, pricing, routerCount, routerDates, sameCurrency,
  syncAllLedgers, syncLedger, type Bill, type BillLine, type ExtraKey, type PayPlan,
} from "./pricing";
import { creditReferral } from "./referrals";
import { featureOn } from "./features";
import { platformSmsReady } from "./installers";
import { addSmsCredit, smsBundles, smsLeft } from "./smsCredit";
import { extendSiteBlock, siteBlockPlan } from "./siteBlock";
import { addAudit, forEachTenant, getTenant, listAccounts, platformSettings, setPlatformSettings, updateTenant, withTenant, type TenantRecord } from "./store";
import { readKey } from "./vault";

const API = (process.env.PAYSTACK_API_URL || "https://api.paystack.co").replace(/\/+$/, "");
const DAY = 86400000;
/** Start trying automatic renewal this long before the paid days end. */
const RENEW_AHEAD_MS = 2 * DAY;
/** Wait this long between automatic attempts for the same business. */
const RETRY_MS = 12 * 3600 * 1000;

export { billingCurrency, monthlyPrice, monthlyPriceChosen };

/** A bill as it was when its payment was started. */
type Quote = { reference: string; at: string; product: Product; plan: PayPlan; months: number; total: number; lines: BillLine[]; fromMs: number; throughMs: number | null; routers: number; ids?: string[]; /** How many SMS a bundle adds. */ sms?: number };

export type BillingInfo = {
  quotes?: Quote[];
  autoRenew: boolean;
  months: number;
  authorization?: { code: string; email: string; channel: string; label: string; reusable: boolean } | null;
  lastAttemptAt?: string;
  lastResult?: string;
  /** The MoMo number last used to pay, offered again next time. */
  momoPhone?: string;
  payments?: Array<{ reference: string; at: string; amount: number; currency: string; months: number; channel: string; auto: boolean; product?: Product; what?: string }>;
};

export function paystackKey() {
  return readKey("paystack") || (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
}
export function paystackEnabled() {
  return paystackKey().length > 0;
}
/** Super admin changes the price. The old one still counts for two days, for payments already started. */
export function setMonthlyPrice(price: number) {
  const before = monthlyPrice();
  if (price !== before || !monthlyPriceChosen()) setPlatformSettings({ monthlyFee: price, monthlyFeeBefore: { price: before, untilMs: Date.now() + 2 * DAY } });
}
/** The least a month may have cost for a payment arriving now. */
function lowestMonthlyPrice() {
  const old = platformSettings().monthlyFeeBefore;
  return old && old.untilMs > Date.now() ? Math.min(old.price, monthlyPrice()) : monthlyPrice();
}

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** What is being paid for: the HotspotPro bill, the Site blocking add-on, SMS, or a one-time extra. */
export type Product = "subscription" | "siteblock" | "sms" | ExtraKey;
const KIND = { subscription: "hotspotpro-subscription", siteblock: "hotspotpro-siteblock", sms: "hotspotpro-sms", extra: "hotspotpro-extra" };
const kindOf = (product: Product) => (product === "subscription" || product === "siteblock" || product === "sms" ? KIND[product] : KIND.extra);
/** Which receiving account it goes to (Super admin, Receive payments). */
const moneyOf = (product: Product): MoneyKind => (product === "subscription" ? "subscription" : "extras");
export const productOf = (raw: unknown): Product => (raw === "siteblock" || raw === "sms" || EXTRAS.some((e) => e.key === raw) ? (raw as Product) : "subscription");

/** Work out what this payment must come to. */
function quoteFor(tenant: TenantRecord, product: Product, plan: PayPlan, wantMonths: number, wantRouters?: string[], bundle?: string): Omit<Quote, "reference" | "at"> | { error: string } {
  const none = { product, plan, lines: [] as BillLine[], fromMs: 0, throughMs: null, routers: 0 };
  if (product === "siteblock") return { ...none, months: wantMonths, total: round2(wantMonths * siteBlockPlan().price) };
  if (product === "sms") {
    const b = smsOnSale(tenant.id) ? smsBundles().find((x) => x.id === bundle) : undefined;
    if (!b) return { error: "Those SMS are not on sale any more. Refresh the page." };
    return { ...none, months: 0, total: b.price, sms: b.sms, lines: [{ key: "sms-bundle", label: `${b.sms} SMS`, detail: "One time", amount: b.price }] };
  }
  const p = pricing();
  if (product !== "subscription") {
    const extra = EXTRAS.find((e) => e.key === product)!;
    const state = extraState(tenant.id, product);
    if (state === "owned") return { error: `${extra.label} is already yours.` };
    if (state === "off" || !(p.extras[product] > 0)) return { error: `${extra.label} is not sold separately.` };
    return { ...none, months: 0, total: p.extras[product], lines: [{ key: product, label: extra.label, detail: "One time", amount: p.extras[product] }] };
  }
  if (tenant.freeAccess) return { error: "Your business has free access: there is nothing to pay." };
  if (!platformSettings().charging?.on || platformOwned(tenant)) return { error: "HotspotPro is free for now: there is nothing to pay." };
  if (plan === "flat" ? !p.flatOn : !p.percentOn) return { error: "That way to pay is not open." };
  syncLedger(tenant.id);
  const fresh = getTenant(tenant.id)!;
  if (plan === "percent" && planOf(fresh) === "flat") return { error: "Go back to the share of sales under Plans first." };
  // The flat fee: only the routers chosen (all of them when nothing was chosen).
  const dates = plan === "flat" ? routerDates(fresh) : [];
  const chosen = wantRouters ? dates.filter((d) => wantRouters.includes(d.sub.id)) : dates;
  if (plan === "flat" && !chosen.length) return { error: dates.length ? "Choose at least one router to pay for." : "Add a router first. Each router is paid for on its own." };
  const bill = plan === "flat" ? billFor(fresh, plan, Date.now(), Date.now(), chosen.length) : billFor(fresh, plan);
  const months = plan === "flat" ? wantMonths : 0;
  const total = billTotal(bill, months);
  if (total < MIN_BILL) return { error: "Nothing to pay yet." };
  const lines = bill.lines.map((l) => (l.monthly ? { ...l, amount: round2(l.amount * months) } : l));
  const credit = billCreditUsed(bill, months);
  if (credit > 0) lines.push({ key: "credit", label: "Paid before", detail: "Taken off this bill", amount: -credit });
  return { product, plan, months, total, lines, fromMs: bill.fromMs, throughMs: bill.throughMs, routers: chosen.length, ...(plan === "flat" ? { ids: chosen.map((d) => d.sub.id) } : {}) };
}
/** SMS are sold when the super admin released it, set a price, and the platform's SMS account works. */
const smsOnSale = (tenantId: string) => featureOn("buy-sms", tenantId) && smsBundles().length > 0 && platformSmsReady();
function keepQuote(tenantId: string, quote: Omit<Quote, "reference" | "at">, reference: string) {
  saveBilling(tenantId, { quotes: [{ ...quote, reference, at: new Date().toISOString() }, ...(billingOf(getTenant(tenantId)).quotes ?? [])].slice(0, 40) });
}
const planAsked = (tenant: TenantRecord, plan?: string): PayPlan => (plan === "flat" || plan === "percent" ? plan : planOf(tenant));

function billingOf(tenant: TenantRecord | null): BillingInfo {
  return { autoRenew: false, months: 1, payments: [], ...((tenant as TenantRecord & { billing?: BillingInfo })?.billing ?? {}) };
}
function saveBilling(tenantId: string, patch: Partial<BillingInfo>) {
  const tenant = getTenant(tenantId);
  if (!tenant) return;
  updateTenant(tenantId, { billing: { ...billingOf(tenant), ...patch } } as Partial<TenantRecord>);
}

/** Bills whose payment was started but never seen as paid. */
export function unsettledBills(tenantId: string) {
  const b = billingOf(getTenant(tenantId));
  return (b.quotes ?? []).filter((q) => !(b.payments ?? []).some((p) => p.reference === q.reference));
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
  syncLedger(tenantId);
  const tenant = getTenant(tenantId);
  const billing = billingOf(tenant);
  const p = pricing();
  const bill = (plan: PayPlan): Bill | null => (tenant ? billFor(tenant, plan) : null);
  return {
    plan: tenant ? planOf(tenant) : "percent",
    // Only the ways to pay that are switched on are told to businesses.
    share: p.percentOn ? { rate: p.percentRate, smsPercent: p.smsPercent, bill: bill("percent"), counted: sameCurrency(tenantId) } : null,
    flat: p.flatOn ? { perRouter: p.flatPrice, routers: routerCount(tenantId), smsMonthly: p.smsMonthly, bill: bill("flat") } : null,
    minBill: MIN_BILL,
    extras: EXTRAS.map((e) => ({ ...e, price: p.extras[e.key], state: extraState(tenantId, e.key) })).filter((e) => e.state !== "off" && (e.price > 0 || e.state === "owned")),
    // SMS bought from the platform: null when there is nothing to buy and nothing left.
    sms: smsOnSale(tenantId) || smsLeft(tenantId) > 0 ? { left: smsLeft(tenantId), bundles: smsOnSale(tenantId) ? smsBundles() : [] } : null,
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
export async function startPayment(tenantId: string, input: { months: number; autoRenew: boolean; callbackUrl: string; product?: Product; plan?: string; routers?: string[]; bundle?: string }) {
  const product = input.product ?? "subscription";
  const tenant = getTenant(tenantId);
  if (!tenant) return { error: "Unknown business." };
  if (!paystackEnabled()) return { error: "Online payment is not set up yet. Contact HotspotPro support." };
  const quote = quoteFor(tenant, product, planAsked(tenant, input.plan), Math.min(36, Math.max(1, Math.round(input.months))), input.routers, input.bundle);
  if ("error" in quote) return quote;
  const { months, total: amount } = quote;
  const reference = `HSP-${tenant.tag}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`.toUpperCase();
  const result = await takePayment("/transaction/initialize", moneyOf(product), {
    email: payerEmail(tenant),
    amount: Math.round(amount * 100),
    currency: billingCurrency(),
    reference,
    callback_url: input.callbackUrl,
    metadata: { tenantId, months, autoRenew: product === "subscription" && input.autoRenew, kind: kindOf(product) },
  });
  if (!result.ok || typeof result.data.authorization_url !== "string") return { error: result.message || "Could not start the payment." };
  keepQuote(tenantId, quote, reference);
  if (product === "subscription") saveBilling(tenantId, { months: Math.max(1, months), autoRenew: input.autoRenew });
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
  const kind = Object.values(KIND).includes(meta.kind ?? "") ? meta.kind : null;
  if (!kind || !meta.tenantId) return { applied: false, message: "Not a HotspotPro subscription payment." };
  const tenant = getTenant(meta.tenantId);
  noteLanded(kind === KIND.subscription ? "subscription" : "extras", tx, tenant?.name ?? "Unknown business");
  if (!tenant) return { applied: false, message: "Unknown business." };
  const billing = billingOf(tenant);
  const quote = billing.quotes?.find((q) => q.reference === tx.reference);
  const product: Product = quote?.product ?? (kind === KIND.siteblock ? "siteblock" : "subscription");
  if ((kind === KIND.extra || kind === KIND.sms) && !quote) return { applied: false, tenantId: tenant.id, message: "Unknown payment." };
  const months = quote ? quote.months : Math.min(36, Math.max(1, Math.round(Number(meta.months) || 1)));
  if ((billing.payments ?? []).some((p) => p.reference === tx.reference)) return { applied: false, tenantId: tenant.id, months, message: "Already added." };
  // The amount must cover the bill shown when the payment started (or, without one, the months at the flat price).
  const each = product === "siteblock" ? siteBlockPlan().price : lowestMonthlyPrice() * Math.max(1, routerCount(tenant.id));
  const expected = Math.round((quote ? quote.total : months * each) * 100);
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
  if (product === "sms") {
    const count = quote?.sms ?? 0;
    addSmsCredit(tenant.id, count);
    saveBilling(tenant.id, {
      payments: [{ reference: tx.reference, at: new Date().toISOString(), amount, currency: billingCurrency(), months: 0, channel: tx.channel ?? "", auto: false, product, what: `${count} SMS` }, ...(billing.payments ?? [])].slice(0, 200),
    });
    addAudit({ type: "billing", text: `${count} SMS bought: ${amount} ${billingCurrency()}.`, tenantId: tenant.id });
    return { applied: true, tenantId: tenant.id, message: `${count} SMS added. You have ${smsLeft(tenant.id)} left.` };
  }
  const extra = EXTRAS.find((e) => e.key === product);
  if (extra) {
    const twice = !!tenant.extras?.[extra.key];
    if (twice) updateTenant(tenant.id, { billCredit: round2((tenant.billCredit ?? 0) + amount) });
    else giveExtra(tenant.id, extra.key, amount);
    saveBilling(tenant.id, {
      payments: [{ reference: tx.reference, at: new Date().toISOString(), amount, currency: billingCurrency(), months: 0, channel: tx.channel ?? "", auto: false, product, what: extra.label }, ...(billing.payments ?? [])].slice(0, 200),
    });
    addAudit({ type: "billing", text: `${extra.label} paid: ${amount} ${billingCurrency()}, one time.${twice ? " Already paid before: kept as credit." : ""}`, tenantId: tenant.id });
    return { applied: true, tenantId: tenant.id, message: twice ? `${extra.label} was already yours. The money is taken off your next bill.` : `${extra.label} is yours now.` };
  }
  const autoAsked = meta.autoRenew === true || meta.autoRenew === "true";
  const paidByItself = meta.auto === true || meta.auto === "true";
  if (quote) settle(tenant, quote);
  if (quote?.ids) {
    const { missing } = extendRouters(tenant.id, months, { ids: quote.ids, auto: autoAsked && !paidByItself });
    // The router was removed for good before the payment arrived: the money is kept for the next bill.
    if (missing > 0) updateTenant(tenant.id, { billCredit: round2((getTenant(tenant.id)?.billCredit ?? 0) + (missing * (quote.lines.find((l) => l.key === "routers")?.amount ?? 0)) / quote.ids.length) });
  } else if (!quote || months > 0) withTenant(tenant.id, () => extendAccess(months));
  const recurring = quote ? round2(quote.lines.filter((l) => l.key !== "balancing").reduce((s, l) => s + l.amount, 0)) : amount;
  withTenant(tenant.id, () => creditReferral(tenant.id, Math.max(1, months), recurring));
  const what = quote && months === 0 ? "Share of sales" : undefined;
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
    months: auto || !months ? billing.months : months,
    autoRenew: wantsAuto,
    authorization,
    lastResult: auto ? "Renewed automatically." : billing.lastResult,
    payments: [{ reference: tx.reference, at: new Date().toISOString(), amount, currency: billingCurrency(), months, channel: tx.channel ?? "", auto, ...(what ? { what } : {}) }, ...(billing.payments ?? [])].slice(0, 200),
  });
  addAudit({ type: "billing", text: `${auto ? "Automatic renewal" : "Paystack payment"}: ${amount} ${billingCurrency()} ${what ? "for the share of sales" : `for ${months} month(s)${quote?.ids ? `, ${quote.ids.length} router(s)` : ""}`}.`, tenantId: tenant.id });
  return { applied: true, tenantId: tenant.id, months: months || undefined, message: what ? "Your bill is paid." : `${months} month(s) added.` };
}

/** Mark a paid bill as paid: up to when, on which plan, and any extra in it. */
function settle(tenant: TenantRecord, quote: Quote) {
  const covered = coverage(tenant).untilMs;
  const patch: Partial<TenantRecord> = { billPlan: quote.plan };
  let credit = tenant.billCredit ?? 0;
  for (const line of quote.lines) {
    if (line.key === "credit") credit += line.amount;
    // The same sales paid a second time (two payments started for one bill): kept for the next bill.
    else if ((line.key === "sales" || line.key === "sms-sales") && covered > quote.fromMs) credit += line.amount;
    else if (line.key === "balancing") {
      if (tenant.extras?.balancing) credit += line.amount;
      else patch.extras = { ...(tenant.extras ?? {}), balancing: { at: new Date().toISOString(), amount: line.amount } };
    }
  }
  patch.billCredit = credit > 0 ? round2(credit) : undefined;
  if (quote.throughMs && quote.throughMs > covered) patch.accessUntilMs = quote.throughMs;
  const smsBefore = tenant.flat?.smsUntilMs ?? 0;
  const smsUntilMs = quote.lines.some((l) => l.key === "sms") ? Math.max(Date.now(), smsBefore) + quote.months * MONTH : smsBefore;
  patch.flat = quote.plan === "percent" ? undefined : { fromMs: Date.now(), ...(smsUntilMs ? { smsUntilMs } : {}) };
  updateTenant(tenant.id, patch);
}

/** The owner goes back to the share of sales. What was paid ahead on the flat fee is kept (see backToShare). */
export function choosePlan(tenantId: string, plan: unknown) {
  if (plan !== "percent" || !pricing().percentOn) return { error: "Pay the first flat bill to move to the flat fee." };
  backToShare(tenantId);
  addAudit({ type: "billing", text: "Now pays a share of the sales.", tenantId });
  return billingSummary(tenantId);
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
  const flat = planOf(tenant) === "flat";
  const quote = quoteFor(tenant, "subscription", planOf(tenant), Math.min(36, Math.max(1, billing.months || 1)), flat ? routersToRenew(tenant, now) : undefined);
  if ("error" in quote) return quote;
  const { months } = quote;
  const reference = `HSP-AUTO-${tenant.tag}-${now.toString(36)}`.toUpperCase();
  saveBilling(tenantId, { lastAttemptAt: new Date(now).toISOString() });
  keepQuote(tenantId, quote, reference);
  const result = await takePayment("/transaction/charge_authorization", "subscription", {
    authorization_code: billing.authorization.code,
    email: billing.authorization.email,
    amount: Math.round(quote.total * 100),
    currency: billingCurrency(),
    reference,
    metadata: { tenantId, months, autoRenew: true, auto: true, kind: "hotspotpro-subscription" },
  });
  const tx = result.data as PaystackTransaction;
  if (result.ok && tx.status === "success") return applyPayment(tx);
  // "pending"/"send_otp": Paystack finishes it later and tells us by webhook.
  const why = result.ok ? (tx.status === "failed" ? "Not enough money, or the payment was declined." : `Waiting for Paystack (${tx.status ?? "pending"}).`) : result.message;
  saveBilling(tenantId, { lastResult: why });
  addAudit({ type: "billing", text: `Automatic renewal did not complete: ${why}`, tenantId });
  return { error: why };
}

/** Flat fee: routers paid for before whose days end soon or ended less than 30 days ago (not ones the owner left out). */
const routersToRenew = (tenant: TenantRecord, now: number) =>
  routerDates(tenant, now).filter((d) => d.sub.untilMs && !d.sub.noAuto && d.untilMs - now <= RENEW_AHEAD_MS && now - d.untilMs <= 30 * DAY).map((d) => d.sub.id);

/** Businesses whose paid days end soon (or are in the 7 renewal days) and have automatic renewal on. */
export function dueForRenewal(now = Date.now(), force = false) {
  return forEachTenant((tenant) => {
    const billing = billingOf(tenant);
    if (!billing.autoRenew || !billing.authorization?.reusable) return null;
    const decision = withTenant(tenant.id, () => accessDecision(now));
    if (decision.mode === "free" || tenant.status !== "active") return null;
    const due = planOf(tenant) === "flat" ? routersToRenew(tenant, now).length > 0 : decision.mode === "grace" || decision.mode === "locked";
    const waited = force || !billing.lastAttemptAt || now - Date.parse(billing.lastAttemptAt) >= RETRY_MS;
    return due && waited ? tenant.id : null;
  }).filter((id): id is string => !!id);
}

let running = false;
export async function runAutoRenewals(now = Date.now(), force = false) {
  syncAllLedgers();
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
export async function startMomoPayment(tenantId: string, input: { months: number; autoRenew: boolean; phone: string; product?: Product; plan?: string; routers?: string[]; bundle?: string }): Promise<MomoState | { error: string }> {
  const product = input.product ?? "subscription";
  const tenant = getTenant(tenantId);
  if (!tenant) return { error: "Unknown business." };
  if (!paystackEnabled()) return { error: "Online payment is not set up yet. Contact HotspotPro support." };
  const phone = normalizeGhanaPhone(input.phone);
  const provider = PROVIDERS[detectNetwork(phone)];
  if (!provider) return { error: "Enter an MTN, Telecel or AirtelTigo Mobile Money number, like 0241234567." };
  const quote = quoteFor(tenant, product, planAsked(tenant, input.plan), Math.min(36, Math.max(1, Math.round(input.months))), input.routers, input.bundle);
  if ("error" in quote) return quote;
  const { months } = quote;
  const reference = `HSP-${tenant.tag}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`.toUpperCase();
  const result = await takePayment("/charge", moneyOf(product), {
    email: payerEmail(tenant),
    amount: Math.round(quote.total * 100),
    currency: billingCurrency(),
    reference,
    mobile_money: { phone, provider },
    metadata: { tenantId, months, autoRenew: product === "subscription" && input.autoRenew, kind: kindOf(product) },
  });
  if (!result.ok && !result.data.status) return { error: result.message || "Could not send the payment prompt." };
  keepQuote(tenantId, quote, reference);
  saveBilling(tenantId, product === "subscription" ? { months: Math.max(1, months), autoRenew: input.autoRenew, momoPhone: phone } : { momoPhone: phone });
  addAudit({ type: "billing", text: `MoMo payment prompt sent: ${quote.total} ${billingCurrency()}${product === "subscription" ? "" : ` for ${product === "siteblock" ? "Site blocking" : quote.lines[0]?.label}`}.`, tenantId });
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
