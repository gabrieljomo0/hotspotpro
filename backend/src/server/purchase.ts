// A customer buying a package online: create the payment, and — once the
// money is confirmed — issue the voucher exactly once, record the sale, and
// text the code.

import { words } from "./ownerTexts";
import crypto from "node:crypto";
import {
  type PaymentRecord, allPayments, currentTenantId, getPayment, getState, listAccounts, platformSettings, savePayment, withTenant,
} from "./store";
import {
  type Pkg, addVoucher, findVoucher, list, normalizeMac, packageSeconds, priceOf, routerAllowsPackage, soldOnLoginPage, uniqueCode,
} from "./packages";
import { accountFor, detectNetwork, hubtelCharge, hubtelStatus, paymentMode, payCountry, paystackCharge, validNationalPhone, paystackStatus, paystackSubmitOtp, webhookSecret } from "./payments";
import { ownSmsReady, platformTenant, sendSms, toInternational } from "./sms";
import { sendWhatsApp, whatsappReady, whatsappSettings } from "./whatsappSend";
import { pourIn, toppedUp, topUpPackages } from "./runningOut";
import { senderNameFor } from "./senderName";
import { buyerSmsFor } from "./buyerSms";

const now = () => new Date().toISOString();
const note = (p: PaymentRecord, text: string) => p.log.push({ at: now(), text });

export function newReference() {
  return "HP" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(5).toString("hex").toUpperCase();
}

export type PurchaseInput = {
  packageId: string;
  phone: string;
  buyerType: "self" | "other" | "device";
  recipientPhone?: string;
  deviceMac?: string;
  routerIp?: string | null;
  origin: string;
  email?: string;
  /** "Send me offers" ticked at checkout. */
  marketingOptIn?: boolean;
  /** Outside Ghana: how the customer chose to pay (M-PESA, Orange Money, …). */
  method?: string;
  /** Add it to this voucher instead of making a new one. */
  topUpFor?: string;
  autoRenew?: boolean;
  /** Started by auto renew, not by the customer. */
  auto?: boolean;
};

export async function createPurchase(input: PurchaseInput): Promise<{ ok: true; payment: PaymentRecord } | { ok: false; status: number; message: string }> {
  const mode = paymentMode(input.routerIp);
  const account = accountFor(input.routerIp);
  if (mode === "off") return { ok: false, status: 503, message: "Online payments are not set up yet. Please buy a voucher from an agent." };

  const pkg = list<Pkg>("packages").find((p) => p.id === input.packageId);
  if (!pkg || !routerAllowsPackage(pkg, input.routerIp ?? null)) return { ok: false, status: 404, message: "That package isn't available." };
  const target = input.topUpFor ? findVoucher(input.topUpFor) : null;
  if (input.topUpFor && (!target || !topUpPackages(target, input.routerIp ?? null).some((p) => p.id === pkg.id))) return { ok: false, status: 400, message: "This package cannot be added to that voucher. Buy it as a new one." };
  if (!input.topUpFor && priceOf(pkg) > 0 && !soldOnLoginPage(pkg, input.routerIp ?? null)) return { ok: false, status: 404, message: "That package isn't available." };
  const amount = priceOf(pkg);
  if (amount <= 0) return { ok: false, status: 400, message: "That package has no price." };
  const place = payCountry(mode);
  let network: string;
  if (place) {
    if (!validNationalPhone(input.phone, place.dialCode)) return { ok: false, status: 400, message: "Enter a valid phone number." };
    if (input.buyerType === "other" && !validNationalPhone(input.recipientPhone ?? "", place.dialCode)) {
      return { ok: false, status: 400, message: "Enter a valid recipient phone number." };
    }
    network = place.methods.find((m) => m.id === input.method)?.id ?? (place.methods.length === 1 ? place.methods[0].id : "");
    if (!network) return { ok: false, status: 400, message: "Choose how you will pay." };
  } else {
    network = detectNetwork(input.phone);
    if (network === "unknown") return { ok: false, status: 400, message: "Enter a valid Ghanaian Mobile Money number." };
    if (input.buyerType === "other" && detectNetwork(input.recipientPhone ?? "") === "unknown") {
      return { ok: false, status: 400, message: "Enter a valid recipient phone number." };
    }
  }
  const currency = place?.currency ?? "GHS";

  const subscription = getState("subscription")?.value as { billingModel?: string; commissionRate?: number } | undefined;
  const rate = subscription?.billingModel === "Commission" ? subscription.commissionRate ?? 0 : 0;

  const payment: PaymentRecord = {
    id: newReference(),
    gateway: mode,
    status: "pending",
    amount,
    currency,
    phone: input.phone.trim(),
    network,
    packageId: pkg.id,
    packageName: pkg.name,
    routerIp: input.routerIp ?? null,
    buyerType: input.buyerType,
    recipientPhone: input.recipientPhone?.trim() || null,
    deviceMac: input.deviceMac?.trim() || null,
    commissionRate: rate,
    ...(input.email ? { email: input.email } : {}),
    marketingOptIn: input.marketingOptIn === true,
    paidTo: account.label,
    ...(target ? { topUpFor: target.code } : {}),
    ...(input.autoRenew && input.buyerType === "self" ? { autoRenew: true } : {}),
    ...(input.auto ? { auto: true } : {}),
    createdAt: now(),
    log: [],
  };
  note(payment, `Payment started for ${pkg.name} (${currency} ${amount.toFixed(2)}), into ${account.label}.`);

  // Written down before the money is asked for: a payment can then never arrive that we do not know.
  savePayment(payment);
  if (mode === "hubtel") {
    const callbackUrl = `${input.origin}/api/webhooks/hubtel?secret=${webhookSecret()}`;
    const result = await hubtelCharge({ reference: payment.id, amount, phone: input.phone, network, description: `${pkg.name} internet`, callbackUrl }, account.settings);
    if (!result.accepted) {
      payment.status = "failed";
      payment.failureReason = result.reason;
      note(payment, `Hubtel did not accept the request: ${result.reason}`);
      savePayment(payment);
      return { ok: false, status: 502, message: result.reason || "The payment could not be started." };
    }
    payment.providerTxId = result.providerTxId;
    note(payment, "Payment prompt sent to the customer's phone.");
  } else if (mode === "paystack") {
    const result = await paystackCharge({ reference: payment.id, amount, phone: input.phone, network, description: `${pkg.name} internet` }, account.settings, place);
    if (!result.accepted) {
      payment.status = "failed";
      payment.failureReason = result.reason;
      note(payment, `Paystack did not accept the request: ${result.reason}`);
      savePayment(payment);
      return { ok: false, status: 502, message: result.reason || "The payment could not be started." };
    }
    payment.needsOtp = result.otp || undefined;
    payment.providerTxId = result.providerTxId;
    // The amount to send is shown to the customer; Paystack's reply does not always carry it.
    payment.transfer = result.transfer ? { ...result.transfer, amount: result.transfer.amount > 0 ? result.transfer.amount : amount } : undefined;
    note(
      payment,
      result.otp
        ? "Paystack asked for the code sent to the customer's phone."
        : result.transfer
          ? `Customer asked to transfer to ${result.transfer.bank} ${result.transfer.accountNumber}.`
          : place?.flow === "capitec"
            ? "Capitec Pay request sent to the customer's banking app."
            : "Payment prompt sent to the customer's phone.",
    );
    if (result.paid) {
      savePayment(payment);
      return { ok: true, payment: markPaid(payment.id, { amount: result.amount }) ?? payment };
    }
  } else {
    note(payment, "Sandbox payment — waiting for approval.");
  }
  savePayment(payment);
  return { ok: true, payment };
}

/** Bought on the login page: the business sold it, no agent did. */
function businessId() {
  return list<{ id: string; isDefault?: boolean }>("agents").find((a) => a?.isDefault)?.id || "";
}

/**
 * The code to someone who just paid online. By the business's own SMS account; when it has none or it does not work, by the
 * platform's (WhatsApp too, when that is connected), so a buyer always gets the code. The super admin can switch the
 * platform's part off; then SMS the business bought are used. `mine`: the business's own words and approved sender name.
 * The buyer's number is not shown in the business's log.
 */
export async function textBuyer(to: string, text: string, whatsapp?: Record<string, string>, mine?: { text: string; sender?: string } | null): Promise<{ ok: boolean; detail: string; platform?: boolean }> {
  const hidden = { shownTo: "Online buyer" };
  const own = ownSmsReady() ? await sendSms(to, mine?.text ?? text, hidden) : null;
  if (own?.ok) return own;
  const platform = platformTenant();
  if (platform && platform !== currentTenantId() && !platformSettings().textBuyersOff) {
    const number = `+${toInternational(to)}`;
    const wa = whatsapp && whatsappReady("voucher") ? await sendWhatsApp("voucher", number, whatsapp) : null;
    const sms = (!wa?.ok || whatsappSettings().alsoSms) && withTenant(platform, ownSmsReady) ? await withTenant(platform, async () => {
      const named = mine?.sender ? await sendSms(number, mine.text, { sender: mine.sender }) : null;
      // A name the SMS company does not take (any more) must not cost the buyer their code.
      return named?.ok ? named : sendSms(number, text);
    }) : null;
    if (wa?.ok) return { ...wa, platform: true };
    if (sms) return { ...sms, platform: true };
  }
  if (own) return own;
  const named = mine?.sender ? await sendSms(to, mine.text, { ...hidden, sender: mine.sender }) : null;
  return named?.ok ? named : sendSms(to, text, hidden);
}

/** Money confirmed. Safe to call many times — the voucher is issued only once. */
export function markPaid(id: string, details: { providerTxId?: string; amount?: number } = {}): PaymentRecord | null {
  const payment = getPayment(id);
  if (!payment) return null;
  if (payment.status === "paid") return payment;

  if (details.amount !== undefined && details.amount + 0.01 < payment.amount) {
    payment.status = "failed";
    payment.underpaid = true;
    payment.failureReason = `Paid ${payment.currency} ${details.amount} but the package costs ${payment.currency} ${payment.amount}.`;
    note(payment, payment.failureReason);
    savePayment(payment);
    return payment;
  }

  const pkg = list<Pkg>("packages").find((p) => p.id === payment.packageId);
  const code = uniqueCode();
  const ms = Date.now();
  // Added to the voucher the customer already has. If that one is gone meanwhile, they get a new one as usual.
  const added = payment.topUpFor && pkg && pourIn(payment.topUpFor, pkg, ms, !!payment.auto, { from: code }) ? payment.topUpFor : "";
  const deviceMac = payment.buyerType === "device" ? normalizeMac(payment.deviceMac) : "";
  // TV / other-device buys lock the voucher to that MAC so only that box can go online.
  const seconds = pkg ? packageSeconds(pkg) : 86400;
  addVoucher({
    code,
    password: null,
    packageName: pkg?.name ?? payment.packageName,
    // The sale of a top-up is kept as a record of its own: it can never be used to sign in.
    status: added ? "Expired" : "Used",
    delivery: payment.buyerType === "other" ? "SMS" : "Online",
    saleType: "Online",
    usedByCustomerId: null,
    // The buyer's number stays on the payment (super admin only), not on the business's voucher.
    redeemerPhone: null,
    generatedAt: new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
    generatedAtMs: ms,
    usedAtMs: ms,
    agentId: businessId(),
    batchId: null,
    serverIssuedMs: ms,
    soldPrice: payment.amount,
    ...(added ? { addedTo: added, ...(payment.routerIp ? { firstRouterIp: payment.routerIp } : {}) } : payment.autoRenew ? { autoRenew: { ref: payment.id } } : {}),
    ...(deviceMac
      ? { boundMac: deviceMac, activatedAtMs: ms, expiresAtMs: ms + seconds * 1000 }
      : {}),
  });

  if (!added) payment.topUpFor = undefined;
  payment.status = "paid";
  payment.failureReason = undefined;
  payment.underpaid = undefined;
  payment.paidAt = now();
  payment.voucherCode = code;
  payment.voucherPassword = null;
  if (details.providerTxId) payment.providerTxId = details.providerTxId;
  payment.commission = Math.round(payment.amount * (payment.commissionRate ?? 0)) / 100;
  note(payment, added
    ? `Payment confirmed. Added to voucher ${added}.`
    : deviceMac
    ? `Payment confirmed. Voucher ${code} locked to device ${deviceMac}.`
    : `Payment confirmed. Voucher ${code} issued.`);
  savePayment(payment);
  if (added) toppedUp(payment, added, code, ms);

  const to = payment.buyerType === "other" ? payment.recipientPhone ?? payment.phone : payment.phone;
  const from = senderNameFor(payment.routerIp);
  const sms = added
    ? `${from}: ${payment.packageName} was added to your internet. You can keep browsing with the same voucher. Ref ${payment.id}.`
    : deviceMac
    ? `${from}: Your ${payment.packageName} is ready for device ${deviceMac}. Code ${code} (only that device). Ref ${payment.id}.`
    : words("buyer", { business: from, package: payment.packageName, code, ref: payment.id });
  // A top-up or another device keeps the usual words, which say what to do; the name is the business's either way.
  const mine = buyerSmsFor({ code, package: payment.packageName });
  const own = mine && (added || deviceMac) ? { ...mine, text: sms } : mine;
  // A trial payment (sandbox) is not a real buyer: the platform's SMS are not spent on it.
  const sending = payment.gateway === "sandbox" ? sendSms(to, ownSmsReady() && own ? own.text : sms, { shownTo: "Online buyer" })
    : textBuyer(to, sms, added || deviceMac ? undefined : { code, package: payment.packageName, from, ref: payment.id }, own);
  void sending.then((r: { ok: boolean; detail: string; platform?: boolean }) => {
    const p = getPayment(id);
    if (p) {
      p.sms = r.ok ? "sent" : "failed";
      note(p, r.ok ? `Voucher code sent by SMS${r.platform ? " from the platform's account" : ""}.` : `SMS not sent: ${r.detail}`);
      savePayment(p);
    }
  });
  return payment;
}

export function markFailed(id: string, reason: string) {
  const payment = getPayment(id);
  if (!payment || payment.status !== "pending") return payment;
  payment.status = "failed";
  payment.failureReason = reason;
  note(payment, `Payment failed: ${reason}`);
  savePayment(payment);
  return payment;
}

const lastCheck = new Map<string, number>();
const APPROVE_MS = 30 * 60 * 1000;
/** Money can still arrive for a payment we gave up on, for this long. */
const LATE_MS = 24 * 3600 * 1000;

const isLive = (p: PaymentRecord) => p.gateway === "hubtel" || p.gateway === "paystack";
/** Could this one still turn out to be paid? */
export const maySettle = (p: PaymentRecord) => p.status !== "paid" && !p.underpaid;

/** Ask the gateway what happened to a payment and settle it. The voucher is issued even if we had given up on it. */
export async function askGateway(payment: PaymentRecord): Promise<"paid" | "failed" | "pending" | "unknown"> {
  if (!maySettle(payment) || !isLive(payment)) return "unknown";
  const r: { status: "paid" | "failed" | "pending" | "unknown"; amount?: number } =
    payment.gateway === "hubtel" ? { status: await hubtelStatus(payment.id, payment.routerIp) } : await paystackStatus(payment.providerTxId || payment.id, payment.routerIp);
  if (r.status === "paid") markPaid(payment.id, r.amount === undefined ? {} : { amount: r.amount });
  else if (r.status === "failed") markFailed(payment.id, "The payment was declined or cancelled.");
  return r.status;
}

/** For a pending live payment, ask the gateway directly (every few seconds at most) — recovers payments whose callback never arrived. */
export async function refreshPending(payment: PaymentRecord): Promise<PaymentRecord> {
  if (payment.status !== "pending") return payment;
  const age = Date.now() - Date.parse(payment.createdAt);
  if (isLive(payment)) {
    const [wait, every] = payment.gateway === "hubtel" ? [20_000, 15_000] : [8000, 6000];
    if (age > wait && Date.now() - (lastCheck.get(payment.id) ?? 0) > every) {
      lastCheck.set(payment.id, Date.now());
      // Always asked before giving up: the customer may have paid and closed the page.
      const status = await askGateway(payment);
      if (age > APPROVE_MS && (status === "pending" || age > LATE_MS)) markFailed(payment.id, "Not approved in time.");
    }
  } else if (age > 15 * 60 * 1000) {
    return markFailed(payment.id, "Not approved in time.") ?? payment;
  }
  return getPayment(payment.id) ?? payment;
}

/**
 * Every minute, inside a business: customers who paid and closed the page still get their voucher (by text).
 * Payments we gave up on are asked about again every half hour, for a day.
 */
export async function recoverPayments(now = Date.now()) {
  const due = allPayments().filter((p) => {
    if (!isLive(p) || !maySettle(p)) return false;
    const age = now - Date.parse(p.createdAt);
    if (p.status === "pending") return age > 60_000 && now - (p.askedAt ?? 0) > 60_000;
    return age < LATE_MS && now - (p.askedAt ?? 0) > APPROVE_MS;
  });
  for (const p of due.slice(0, 20)) {
    p.askedAt = now;
    if (p.status === "pending") await refreshPending(p);
    else await askGateway(p);
    if (getPayment(p.id)?.status !== "pending") lastCheck.delete(p.id);
  }
}

export function salesReport(from: number, to: number, include: (p: PaymentRecord) => boolean = () => true) {
  const rows = allPayments().filter((p) => include(p) && p.status === "paid" && p.paidAt && Date.parse(p.paidAt) >= from && Date.parse(p.paidAt) < to);
  const byRouter = new Map<string, { routerIp: string; count: number; sales: number; commission: number }>();
  const byPackage = new Map<string, { packageName: string; count: number; sales: number }>();
  for (const p of rows) {
    const r = byRouter.get(p.routerIp ?? "unknown") ?? { routerIp: p.routerIp ?? "unknown", count: 0, sales: 0, commission: 0 };
    r.count += 1; r.sales += p.amount; r.commission += p.commission ?? 0;
    byRouter.set(r.routerIp, r);
    const k = byPackage.get(p.packageName) ?? { packageName: p.packageName, count: 0, sales: 0 };
    k.count += 1; k.sales += p.amount;
    byPackage.set(k.packageName, k);
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    count: rows.length,
    sales: round(rows.reduce((s, p) => s + p.amount, 0)),
    commission: round(rows.reduce((s, p) => s + (p.commission ?? 0), 0)),
    byRouter: [...byRouter.values()].map((r) => ({ ...r, sales: round(r.sales), commission: round(r.commission) })),
    byPackage: [...byPackage.values()].map((r) => ({ ...r, sales: round(r.sales) })),
  };
}

/** Telecel on Paystack: the customer types the code from their phone. */
export async function submitPurchaseOtp(payment: PaymentRecord, otp: string): Promise<{ ok: true; payment: PaymentRecord } | { ok: false; message: string }> {
  if (payment.status !== "pending" || payment.gateway !== "paystack") return { ok: false, message: "This payment is not waiting for a code." };
  if (!/^\d{4,8}$/.test(otp)) return { ok: false, message: "Enter the code from your phone." };
  const r = await paystackSubmitOtp(payment.id, otp, payment.routerIp);
  if (!r.accepted) return { ok: false, message: r.reason || "That code did not work." };
  const fresh = getPayment(payment.id) ?? payment;
  fresh.needsOtp = undefined;
  note(fresh, "Code accepted; waiting for the customer to approve.");
  savePayment(fresh);
  if (r.paid) return { ok: true, payment: markPaid(fresh.id, { amount: r.amount }) ?? fresh };
  return { ok: true, payment: fresh };
}
