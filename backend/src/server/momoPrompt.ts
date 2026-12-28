// Mobile Money straight to the phone, for the shop and the courses: the buyer types their number, the network asks for
// their PIN on the phone, and the payment is done. No Paystack page. (Telecel may ask for a code first.)
// Businesses paying their bill use the same way in billing.ts, internet bills in ispSubscriptions.ts.

import crypto from "node:crypto";
import { billingCurrency, paystack, paystackEnabled, PROVIDERS } from "./billing";
import { takePayment, type MoneyKind } from "./payAccounts";
import { detectNetwork, normalizeGhanaPhone } from "./payments";

export type PromptState = { status: "prompt" | "otp" | "paid" | "failed"; message: string };
type Tx = { status?: string; reference?: string; amount?: number; currency?: string; channel?: string; metadata?: unknown; display_text?: string; gateway_response?: string; message?: string };
/** Whose payment it is, and what to do when it is paid. */
export type PromptOwner = { mine: (tx: Tx) => boolean; paid: (tx: Tx) => { message: string } };

/** Paystack sends PIN prompts to Ghana's networks. Elsewhere people pay on Paystack's page. */
export const promptReady = () => paystackEnabled() && billingCurrency() === "GHS";
/** An email Paystack accepts, for someone who gave only a phone number. The number itself is not in it: Paystack writes to it. */
export const standInEmail = (phone: string) => `buyer-${crypto.createHash("sha256").update(phone.replace(/\D/g, "").slice(-9)).digest("hex").slice(0, 12)}@billing.hotspotpro.app`;
export const REFERENCE = /^[A-Za-z0-9_-]{6,100}$/;

export function promptPhone(v: unknown): { phone: string; provider: string } | { error: string } {
  const phone = normalizeGhanaPhone(typeof v === "string" ? v : "");
  const provider = PROVIDERS[detectNetwork(phone)];
  return provider ? { phone, provider } : { error: "Enter an MTN, Telecel or AirtelTigo Mobile Money number, like 0241234567." };
}

function read(tx: Tx): PromptState {
  if (tx.status === "send_otp") return { status: "otp", message: tx.display_text || "Enter the code your network sent you." };
  if (tx.status === "failed" || tx.status === "abandoned" || tx.status === "reversed") return { status: "failed", message: tx.gateway_response || tx.message ? `The payment did not go through: ${tx.gateway_response || tx.message}` : "The payment was declined or cancelled." };
  // pay_offline, pending, ongoing...: waiting for the PIN on the phone.
  return { status: "prompt", message: tx.display_text || "Enter your Mobile Money PIN on your phone to pay." };
}

/** Sends the prompt. `started` is false when Paystack did not take the payment at all. */
export async function sendPrompt(kind: MoneyKind, to: { phone: string; provider: string }, pay: { email?: string; amount: number; currency: string; reference: string; metadata: Record<string, unknown> }, owner: PromptOwner): Promise<PromptState & { started: boolean }> {
  const r = await takePayment("/charge", kind, {
    email: pay.email || standInEmail(to.phone), amount: Math.round(pay.amount * 100), currency: pay.currency, reference: pay.reference, mobile_money: to, metadata: pay.metadata,
  });
  if (!r.ok && !r.data.status) return { status: "failed", message: r.message || "Could not send the payment prompt.", started: false };
  // "Paid" is only believed from Paystack's own record of the payment.
  if (r.data.status === "success") { const s = await promptState(pay.reference, owner); return { ...("error" in s ? { status: "prompt" as const, message: "Checking your payment." } : s), started: true }; }
  return { ...read({ ...(r.data as Tx), status: String(r.data.status ?? "pending") }), started: true };
}

/** Has it been approved on the phone yet? */
export async function promptState(reference: string, owner: PromptOwner): Promise<PromptState | { error: string }> {
  if (!paystackEnabled()) return { error: "Online payment is not set up." };
  if (!REFERENCE.test(reference)) return { error: "Unknown payment." };
  const r = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  // Paystack may not know a brand-new payment for a moment.
  if (!r.ok) return { status: "prompt", message: "Waiting for you to approve on your phone." };
  const tx = r.data as Tx;
  if (!owner.mine(tx)) return { error: "This payment belongs to someone else." };
  return tx.status === "success" ? { status: "paid", message: owner.paid(tx).message } : read(tx);
}

/** The code Telecel sent. */
export async function promptCode(reference: string, otp: unknown, owner: PromptOwner): Promise<PromptState | { error: string }> {
  const code = typeof otp === "string" ? otp.trim() : "";
  if (!/^[0-9A-Za-z]{3,12}$/.test(code)) return { error: "Enter the code you were sent." };
  const now = await promptState(reference, owner);
  if ("error" in now || now.status === "paid") return now;
  const r = await paystack("/charge/submit_otp", { method: "POST", body: { otp: code, reference } });
  if (!r.ok && !r.data.status) return { error: r.message || "That code was not accepted." };
  return r.data.status === "success" ? promptState(reference, owner) : read({ ...(r.data as Tx), status: String(r.data.status ?? "pending") });
}
