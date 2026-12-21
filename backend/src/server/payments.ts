// Mobile-money payments.
//
//  - "hubtel": real charges through Hubtel's Receive Money API. Needs the
//    Hubtel API ID + key and the Collection Account Number saved in
//    Settings → Payments, with "Sandbox mode" switched OFF.
//  - "paystack": real charges through Paystack (Mobile Money prompt on MTN, Telecel and AirtelTigo;
//    Telecel asks the customer for a code). Needs the business's own Paystack secret key in
//    Settings → Payments, with "Sandbox mode" switched OFF.
//  - "sandbox": pretend payments (a button approves them). On while developing
//    (npm run dev), or if Settings → Payments has Sandbox mode on, or
//    HOTSPOTPRO_PAYMENTS_SANDBOX=1. NEVER on in production unless asked for.
//  - "off": customers can't buy online.

import crypto from "node:crypto";
import { getState, secretFor } from "./store";
import { routerPlace } from "./senderName";

export type PaymentSettings = {
  gateway?: string; sandboxMode?: boolean; consumerKey?: string; consumerSecret?: string; collectionAccountNumber?: string;
  /** Hubtel prepaid (disbursement) account that agent payouts are sent from, and the switch for it. */
  payoutAccountNumber?: string; payoutsOn?: boolean;
  /** Paystack: the business's own secret key (sk_live_… or sk_test_…). */
  paystackSecretKey?: string;
};
export type Mode = "hubtel" | "paystack" | "sandbox" | "off";

export function settings(): PaymentSettings {
  return (getState("paymentSettings")?.value ?? {}) as PaymentSettings;
}

/**
 * Who gets the money (Settings -> Payments -> "Who gets paid"): one account for every router, or each site or
 * router with its own Hubtel account. A router's own account wins over its site's; anything without its own
 * account uses the main one above.
 */
type Account = { consumerKey?: string; consumerSecret?: string; collectionAccountNumber?: string };
type PaymentAccounts = { mode?: "one" | "each"; sites?: Record<string, Account>; routers?: Record<string, Account> };

const complete = (a: Account | undefined): a is Account => !!a?.consumerKey?.trim() && !!a?.consumerSecret?.trim() && !!a?.collectionAccountNumber?.trim();

/** The account a payment on this router goes into, and a short label for it. */
export function accountFor(routerIp?: string | null): { settings: PaymentSettings; label: string } {
  const base = settings();
  const saved = (getState("paymentAccounts")?.value ?? {}) as PaymentAccounts;
  if (saved.mode === "each" && routerIp) {
    const place = routerPlace(routerIp);
    const own = saved.routers?.[routerIp];
    if (complete(own)) return { settings: { ...base, gateway: "Hubtel", ...own }, label: `Router ${place?.name ?? routerIp}` };
    const site = place?.siteId ? saved.sites?.[place.siteId] : undefined;
    if (complete(site)) return { settings: { ...base, gateway: "Hubtel", ...site }, label: `Site ${place?.siteName || place?.siteId}` };
  }
  return { settings: base, label: "Main account" };
}

export function hubtelReady(s = settings()) {
  return s.gateway === "Hubtel" && !!s.consumerKey?.trim() && !!s.consumerSecret?.trim() && !!s.collectionAccountNumber?.trim();
}

export function paystackReady(s = settings()) {
  return s.gateway === "Paystack" && /^sk_(live|test)_\w{10,}$/.test(s.paystackSecretKey?.trim() ?? "");
}

export function paymentMode(routerIp?: string | null): Mode {
  const s = accountFor(routerIp).settings;
  if (process.env.HOTSPOTPRO_PAYMENTS_SANDBOX === "1") return "sandbox";
  const production = process.env.NODE_ENV === "production";
  // On the live server the Sandbox switch only stops payments: a test payment there would issue real vouchers.
  if (production && s.sandboxMode) return "off";
  if (hubtelReady(s) && !s.sandboxMode) return "hubtel";
  if (paystackReady(s) && !s.sandboxMode) return "paystack";
  if (s.sandboxMode || !production) return "sandbox";
  return "off";
}

export function webhookSecret() {
  return process.env.HOTSPOTPRO_HUBTEL_WEBHOOK_SECRET || secretFor("webhook", () => crypto.randomBytes(16).toString("hex"));
}

const CHANNELS: Record<string, string> = { mtn: "mtn-gh", telecel: "vodafone-gh", "at-money": "tigo-gh" };

export function normalizeGhanaPhone(value: string) {
  const digits = value.replace(/[^0-9]/g, "");
  if (digits.startsWith("233")) return "0" + digits.slice(3);
  return digits;
}

export function detectNetwork(phone: string): "mtn" | "telecel" | "at-money" | "unknown" {
  const p = normalizeGhanaPhone(phone);
  if (p.length !== 10) return "unknown";
  const prefix = p.slice(0, 3);
  if (["024", "025", "053", "054", "055", "059"].includes(prefix)) return "mtn";
  if (["020", "050"].includes(prefix)) return "telecel";
  if (["026", "027", "056", "057"].includes(prefix)) return "at-money";
  return "unknown";
}

export function basicAuth(s: PaymentSettings) {
  return "Basic " + Buffer.from(`${s.consumerKey}:${s.consumerSecret}`).toString("base64");
}

export async function timedFetch(url: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export type Charge = { reference: string; amount: number; phone: string; network: string; description: string; callbackUrl: string };

/** Ask Hubtel to send a payment prompt to the customer's phone. */
export async function hubtelCharge(charge: Charge, s: PaymentSettings = settings()): Promise<{ accepted: boolean; providerTxId?: string; reason?: string }> {
  const channel = CHANNELS[charge.network];
  if (!channel) return { accepted: false, reason: "That mobile-money network isn't supported." };
  try {
    const response = await timedFetch(
      `https://rmp.hubtel.com/merchantaccount/merchants/${encodeURIComponent(s.collectionAccountNumber!.trim())}/receive/mobilemoney`,
      {
        method: "POST",
        headers: { Authorization: basicAuth(s), "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          CustomerName: "Hotspot customer",
          CustomerMsisdn: "233" + normalizeGhanaPhone(charge.phone).slice(1),
          CustomerEmail: "",
          Channel: channel,
          Amount: Number(charge.amount.toFixed(2)),
          PrimaryCallbackUrl: charge.callbackUrl,
          Description: charge.description.slice(0, 100),
          ClientReference: charge.reference,
        }),
      },
    );
    const body = (await response.json().catch(() => ({}))) as { ResponseCode?: string; Message?: string; Data?: { TransactionId?: string } };
    // 0001 = prompt sent, waiting for the customer to approve.
    if (body.ResponseCode === "0001" || body.ResponseCode === "0000") return { accepted: true, providerTxId: body.Data?.TransactionId };
    return { accepted: false, reason: body.Message || `Hubtel answered ${response.status}.` };
  } catch (error) {
    return { accepted: false, reason: `Could not reach Hubtel: ${(error as Error).message}` };
  }
}

/** Ask Hubtel what really happened to a payment (used to double-check callbacks and to recover lost ones). */
export async function hubtelStatus(reference: string, routerIp?: string | null): Promise<"paid" | "failed" | "pending" | "unknown"> {
  const s = accountFor(routerIp).settings;
  if (!hubtelReady(s)) return "unknown";
  try {
    const response = await timedFetch(
      `https://api-txnstatus.hubtel.com/transactions/${encodeURIComponent(s.collectionAccountNumber!.trim())}/status?clientReference=${encodeURIComponent(reference)}`,
      { headers: { Authorization: basicAuth(s), Accept: "application/json" } },
    );
    if (!response.ok) return "unknown";
    const body = (await response.json()) as { Data?: { status?: string; transactionStatus?: string } };
    const status = (body.Data?.status ?? body.Data?.transactionStatus ?? "").toLowerCase();
    if (status === "paid" || status === "success" || status === "successful") return "paid";
    // "Unpaid" just means not paid YET (the customer may still be approving) — only a clear failure counts.
    if (status === "failed" || status === "refunded" || status === "declined") return "failed";
    return "pending";
  } catch {
    return "unknown";
  }
}

// --- Paystack (the business's own account) ---

const PAYSTACK = "https://api.paystack.co";
const PAYSTACK_PROVIDER: Record<string, string> = { mtn: "mtn", telecel: "vod", "at-money": "atl" };

async function paystackCall(key: string, path: string, body?: unknown) {
  try {
    const response = await timedFetch(`${PAYSTACK}${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await response.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: Record<string, unknown> };
    return { ok: response.ok && json.status !== false, message: json.message, data: json.data ?? {} };
  } catch (error) {
    return { ok: false, message: `Could not reach Paystack: ${(error as Error).message}`, data: {} as Record<string, unknown> };
  }
}

/** What Paystack says after a charge step: paid, waiting for the phone, needs the customer's code, or failed. */
function paystackOutcome(r: { ok: boolean; message?: string; data: Record<string, unknown> }): { accepted: boolean; otp?: boolean; paid?: boolean; amount?: number; reason?: string } {
  const status = String(r.data.status ?? "");
  if (status === "success") return { accepted: true, paid: true, amount: Number(r.data.amount) / 100 };
  if (status === "send_otp") return { accepted: true, otp: true };
  if (status === "pay_offline" || status === "pending" || status === "ongoing") return { accepted: true };
  const reason = String(r.data.gateway_response ?? r.data.message ?? r.message ?? "Paystack did not accept the payment.");
  return { accepted: false, reason };
}

/** Send a Mobile Money prompt through the business's Paystack account. */
export async function paystackCharge(charge: Omit<Charge, "callbackUrl">, s: PaymentSettings = settings()) {
  const provider = PAYSTACK_PROVIDER[charge.network];
  if (!provider) return { accepted: false, reason: "That mobile-money network isn't supported." };
  const phone = normalizeGhanaPhone(charge.phone);
  const r = await paystackCall(s.paystackSecretKey!.trim(), "/charge", {
    email: `${phone}@customers.hotspotpro.app`,
    amount: Math.round(charge.amount * 100),
    currency: "GHS",
    reference: charge.reference,
    mobile_money: { phone, provider },
    metadata: { kind: "hotspotpro-wifi", description: charge.description.slice(0, 100) },
  });
  return paystackOutcome(r);
}

/** Telecel: the code the customer got on their phone. */
export async function paystackSubmitOtp(reference: string, otp: string, routerIp?: string | null) {
  const s = accountFor(routerIp).settings;
  if (!paystackReady(s)) return { accepted: false, reason: "Paystack is not set up." };
  return paystackOutcome(await paystackCall(s.paystackSecretKey!.trim(), "/charge/submit_otp", { otp, reference }));
}

/** Ask Paystack what happened to a payment. */
export async function paystackStatus(reference: string, routerIp?: string | null): Promise<{ status: "paid" | "failed" | "pending" | "unknown"; amount?: number }> {
  const s = accountFor(routerIp).settings;
  if (!paystackReady(s)) return { status: "unknown" };
  const r = await paystackCall(s.paystackSecretKey!.trim(), `/transaction/verify/${encodeURIComponent(reference)}`);
  if (!r.ok) return { status: r.message ? "pending" : "unknown" };
  const status = String(r.data.status ?? "");
  if (status === "success") return { status: "paid", amount: Number(r.data.amount) / 100 };
  if (status === "failed" || status === "reversed" || status === "abandoned") return { status: "failed" };
  return { status: "pending" };
}
