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

import { region } from "./region";
import crypto from "node:crypto";
import { getState, secretFor } from "./store";
import { routerPlace } from "./senderName";

export type PaymentSettings = {
  gateway?: string; sandboxMode?: boolean; consumerKey?: string; consumerSecret?: string; collectionAccountNumber?: string;
  /** Hubtel prepaid (disbursement) account that agent payouts are sent from, and the switch for it. */
  payoutAccountNumber?: string; payoutsOn?: boolean;
  /** Paystack: the business's own secret key (sk_live_… or sk_test_…). */
  paystackSecretKey?: string;
  /** Paystack: the matching public key (pk_live_… or pk_test_…). Kept with the secret key; payments here only need the secret key. */
  paystackPublicKey?: string;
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

/**
 * How customers pay in each country Paystack serves (Paystack docs, Payment channels). Ghana keeps its own
 * number check (the network is worked out from the number); elsewhere the customer picks the method.
 * Everything here stays on the WiFi login page: a prompt on the phone or bank app, or an account to pay into.
 */
export type PayFlow = "momo" | "transfer" | "capitec";
export type PayMethod = { id: string; name: string; shortName: string };
export type PayCountry = { country: string; dialCode: string; currency: string; flow: PayFlow; methods: PayMethod[] };
const PAYSTACK_COUNTRIES: Record<string, { flow: PayFlow; methods: PayMethod[] }> = {
  Kenya: { flow: "momo", methods: [{ id: "mpesa", name: "M-PESA", shortName: "MP" }, { id: "atl", name: "Airtel Money", shortName: "AM" }] },
  "Côte d'Ivoire": {
    flow: "momo",
    methods: [{ id: "mtn", name: "MTN MoMo", shortName: "MTN" }, { id: "orange", name: "Orange Money", shortName: "OM" }, { id: "wave", name: "Wave", shortName: "W" }],
  },
  Nigeria: { flow: "transfer", methods: [{ id: "bank-transfer", name: "Bank transfer", shortName: "Bank" }] },
  "South Africa": { flow: "capitec", methods: [{ id: "capitec", name: "Capitec Pay", shortName: "CP" }] },
};
/** Test mode in a country Paystack does not serve: a pretend Mobile Money method. */
const SANDBOX_ANYWHERE = { flow: "momo" as PayFlow, methods: [{ id: "mobile-money", name: "Mobile Money", shortName: "MoMo" }] };

/** The business's country when it is not Ghana and its payments can work there; null means Ghana's way. */
export function payCountry(mode: Mode): PayCountry | null {
  const place = region();
  if (place.country === "Ghana" || mode === "off" || mode === "hubtel") return null;
  const known = PAYSTACK_COUNTRIES[place.country] ?? (mode === "sandbox" ? SANDBOX_ANYWHERE : null);
  return known ? { country: place.country, dialCode: place.dialCode, currency: place.currency, ...known } : null;
}

/** A number as dialled at home (leading 0), from local or international input. */
export function nationalPhone(value: string, dialCode: string) {
  let digits = value.replace(/[^0-9]/g, "");
  if (digits.startsWith(dialCode) && digits.length > dialCode.length + 7) digits = digits.slice(dialCode.length);
  return digits.startsWith("0") ? digits : "0" + digits;
}
export const validNationalPhone = (value: string, dialCode: string) => /^0\d{8,10}$/.test(nationalPhone(value, dialCode));

export function paymentMode(routerIp?: string | null): Mode {
  const s = accountFor(routerIp).settings;
  if (process.env.HOTSPOTPRO_PAYMENTS_SANDBOX === "1") return "sandbox";
  const production = process.env.NODE_ENV === "production";
  // On the live server the Sandbox switch only stops payments: a test payment there would issue real vouchers.
  if (production && s.sandboxMode) return "off";
  if (hubtelReady(s) && !s.sandboxMode) return "hubtel";
  // Paystack only where it takes payments (Ghana and the countries above); Hubtel is Ghana only.
  if (paystackReady(s) && !s.sandboxMode) return region().country === "Ghana" || PAYSTACK_COUNTRIES[region().country] ? "paystack" : "off";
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

const PAYSTACK = (process.env.PAYSTACK_API_URL || "https://api.paystack.co").replace(/\/+$/, "");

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

/**
 * Settings -> Payments -> Check keys: asks Paystack for the account's balance with this secret key. A right key
 * answers with the account's currencies (GHS, KES, NGN...), so we can say whether it matches the business's country.
 */
export async function checkPaystackKey(key: string) {
  const k = key.trim();
  if (!/^sk_(live|test)_\w{10,}$/.test(k)) return { ok: false, live: false, currencies: [] as string[], message: "That is not a Paystack secret key. It starts with sk_live_ or sk_test_." };
  const r = await paystackCall(k, "/balance");
  const rows = Array.isArray(r.data) ? (r.data as unknown as { currency?: string }[]) : [];
  const currencies = [...new Set(rows.map((x) => String(x.currency ?? "")).filter(Boolean))];
  if (!r.ok) {
    const wrong = /invalid key|unauthori/i.test(r.message ?? "");
    return { ok: false, live: k.startsWith("sk_live_"), currencies, message: wrong ? "Paystack did not accept this secret key. Copy it again from Paystack." : r.message || "Paystack did not answer." };
  }
  return { ok: true, live: k.startsWith("sk_live_"), currencies, message: "" };
}

export type TransferDetails = { bank: string; accountNumber: string; accountName: string; amount: number; expiresAt: string | null; narration?: string };
type Outcome = { accepted: boolean; otp?: boolean; paid?: boolean; amount?: number; reason?: string; transfer?: TransferDetails; providerTxId?: string };

/** What Paystack says after a charge step: paid, waiting for the phone, needs the customer's code, or failed. */
function paystackOutcome(r: { ok: boolean; message?: string; data: Record<string, unknown> }): Outcome {
  const status = String(r.data.status ?? "");
  if (status === "success") return { accepted: true, paid: true, amount: Number(r.data.amount) / 100 };
  if (status === "send_otp") return { accepted: true, otp: true };
  if (status === "pending_bank_transfer") {
    const bank = (r.data.bank ?? {}) as { name?: string };
    return {
      accepted: true,
      transfer: {
        bank: String(bank.name ?? ""),
        accountNumber: String(r.data.account_number ?? ""),
        accountName: String(r.data.account_name ?? ""),
        amount: Number(r.data.amount ?? 0) / 100,
        expiresAt: r.data.account_expires_at ? String(r.data.account_expires_at) : null,
        narration: r.data.transaction_reference ? String(r.data.transaction_reference) : undefined,
      },
    };
  }
  if (status === "pay_offline" || status === "pending" || status === "ongoing") return { accepted: true };
  const reason = String(r.data.gateway_response ?? r.data.message ?? r.message ?? "Paystack did not accept the payment.");
  return { accepted: false, reason };
}

/**
 * Start a payment through the business's Paystack account: a Mobile Money prompt (Ghana, Kenya, Côte d'Ivoire),
 * a one-time bank account to pay into (Nigeria) or a Capitec Pay prompt (South Africa).
 */
export async function paystackCharge(charge: Omit<Charge, "callbackUrl">, s: PaymentSettings = settings(), place: PayCountry | null = null): Promise<Outcome> {
  const key = s.paystackSecretKey!.trim();
  const base = {
    amount: Math.round(charge.amount * 100),
    currency: place?.currency ?? "GHS",
    reference: charge.reference,
    metadata: { kind: "hotspotpro-wifi", description: charge.description.slice(0, 100) },
  };
  if (!place) {
    const provider = PAYSTACK_PROVIDER[charge.network];
    if (!provider) return { accepted: false, reason: "That mobile-money network isn't supported." };
    const phone = normalizeGhanaPhone(charge.phone);
    return paystackOutcome(await paystackCall(key, "/charge", { ...base, email: `${phone}@customers.hotspotpro.app`, mobile_money: { phone, provider } }));
  }
  const local = nationalPhone(charge.phone, place.dialCode);
  const email = `${place.dialCode}${local.slice(1)}@customers.hotspotpro.app`;
  if (place.flow === "transfer") {
    const expires = new Date(Date.now() + 30 * 60_000).toISOString();
    return paystackOutcome(await paystackCall(key, "/charge", { ...base, email, bank_transfer: { account_expires_at: expires } }));
  }
  if (place.flow === "capitec") {
    const r = await paystackCall(key, "/charge", { ...base, email, capitec_pay: { identifier_key: "CELLPHONE", identifier_value: local } });
    // Capitec answers "success" when the request reached the customer's banking app, not when it is paid.
    if (!r.ok) return { accepted: false, reason: String(r.data.message ?? r.message ?? "Capitec Pay did not accept the request.") };
    const tx = (r.data.transaction ?? {}) as { reference?: string };
    return { accepted: true, providerTxId: tx.reference ? String(tx.reference) : undefined };
  }
  if (!place.methods.some((m) => m.id === charge.network)) return { accepted: false, reason: "Choose how you will pay." };
  // M-PESA wants the number with the country code; the others take it as dialled at home.
  const phone = charge.network === "mpesa" ? `+${place.dialCode}${local.slice(1)}` : local;
  return paystackOutcome(await paystackCall(key, "/charge", { ...base, email, mobile_money: { phone, provider: charge.network } }));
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
  // "abandoned" only means not finished yet: the customer may still be typing their PIN.
  if (status === "failed" || status === "reversed") return { status: "failed" };
  return { status: "pending" };
}
