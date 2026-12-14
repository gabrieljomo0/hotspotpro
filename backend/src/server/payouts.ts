// Agent payouts: HotspotPro sends an agent's commission to their Mobile Money wallet through Hubtel's
// Send Money API, from the business's own Hubtel prepaid (disbursement) account.
//
// Hubtel answers 0001 ("accepted, we'll tell you") and later calls us back; we never trust the callback
// alone and ask Hubtel's status API too. Pending payouts are checked again every few minutes.
// When a payout succeeds it is added to the agent's payments ("agentPayments") and the agent gets a message.
// On a computer without Hubtel set up (not the live server), payouts are pretend ones, marked as tests.

import crypto from "node:crypto";
import { addAgentMessage, newMessage } from "./chat";
import { basicAuth, detectNetwork, normalizeGhanaPhone, settings, timedFetch, webhookSecret } from "./payments";
import { getState, setState } from "./store";

export type Payout = {
  id: string; agentId: string; agentName: string; phone: string; network: string; amount: number; note: string;
  status: "pending" | "paid" | "failed"; reason?: string; hubtelTxId?: string; momoTxId?: string; charges?: number;
  test?: boolean; by: string; createdAt: number; checkedAt?: number; finishedAt?: number;
};

const CHANNEL: Record<string, string> = { mtn: "mtn-gh", telecel: "vodafone-gh", "at-money": "tigo-gh" };
const REASONS: Record<string, string> = {
  "2001": "Hubtel or the network turned it down. Try again later.",
  "3050": "That number is not registered for Mobile Money.",
  "4000": "Hubtel said some details were wrong. Check the number and amount.",
  "4075": "Your Hubtel payout balance is too low. Top it up and try again.",
  "4101": "Hubtel did not accept your API ID / key.",
  "4030": "Hubtel has not allow-listed our server's address yet.",
  "5000": "Hubtel had a problem. Try again in a few minutes.",
};

export function payouts(): Payout[] {
  return (getState("agentPayouts")?.value as Payout[] | undefined) ?? [];
}
function save(list: Payout[]) {
  setState("agentPayouts", list.slice(0, 1000), "payouts");
}
function update(id: string, change: Partial<Payout>): Payout | null {
  let out: Payout | null = null;
  save(payouts().map((p) => (p.id === id ? (out = { ...p, ...change }) : p)));
  return out;
}

const live = () => process.env.NODE_ENV === "production";

/** Can this business send payouts? (reason says what is missing) */
export function payoutReadiness(): { ready: boolean; test: boolean; reason?: string } {
  const s = settings();
  const keys = !!s.consumerKey?.trim() && !!s.consumerSecret?.trim();
  if (s.payoutsOn && keys && s.payoutAccountNumber?.trim()) return { ready: true, test: false };
  if (!live()) return { ready: true, test: true, reason: "Test copy: payouts are pretend (no real money)." };
  if (!s.payoutsOn) return { ready: false, test: false, reason: "Switch on agent payouts in Settings → Payments." };
  if (!keys) return { ready: false, test: false, reason: "Add your Hubtel API ID and key in Settings → Payments." };
  return { ready: false, test: false, reason: "Add your Hubtel payout (prepaid) account number in Settings → Payments." };
}

type Agent = { id: string; name: string };

/** When a payout is done: add it to the agent's payments and tell them. */
function finishPaid(p: Payout) {
  const payments = (getState("agentPayments")?.value as Array<Record<string, unknown>> | undefined) ?? [];
  if (!payments.some((x) => x.payoutId === p.id)) {
    const entry = {
      id: `pay-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`, payoutId: p.id, agentId: p.agentId, kind: "payout",
      amount: p.amount, method: p.test ? "Mobile Money (test)" : "Mobile Money (sent by HotspotPro)",
      reference: p.momoTxId || p.hubtelTxId || p.id, note: `${p.note || "Commission"} to ${p.phone}`, atMs: Date.now(), recordedBy: p.by,
    };
    setState("agentPayments", [entry, ...payments], "payouts");
  }
  const message = newMessage("admin", { text: `You've been paid GH₵ ${p.amount.toFixed(2)} (${p.note || "commission"}) to your MoMo ${p.phone}${p.momoTxId ? `, transaction ${p.momoTxId}` : ""}.${p.test ? " (Test, no real money.)" : ""}`, by: "payouts" });
  if (message) addAgentMessage(p.agentId, message, "payouts");
}

export async function sendPayout(agent: Agent, input: { amount: number; phone: string; note: string }, by: string, origin: string): Promise<Payout | string> {
  const ready = payoutReadiness();
  if (!ready.ready) return ready.reason ?? "Payouts are not set up.";
  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!(amount > 0)) return "Enter an amount greater than 0.";
  if (amount > 10000) return "That is more than GH₵ 10,000. Pay large amounts another way.";
  const phone = normalizeGhanaPhone(input.phone);
  const network = detectNetwork(phone);
  if (network === "unknown") return "Enter a Ghana MoMo number (e.g. 024 123 4567).";
  // Stop a double payment: the same agent and amount sent in the last 2 minutes and not failed.
  if (payouts().some((p) => p.agentId === agent.id && p.amount === amount && p.status !== "failed" && Date.now() - p.createdAt < 120_000)) {
    return "You just sent this payout. Wait a moment before sending it again.";
  }
  const p: Payout = {
    id: crypto.randomBytes(12).toString("hex"), agentId: agent.id, agentName: agent.name, phone, network, amount,
    note: String(input.note ?? "").slice(0, 80), status: "pending", test: ready.test, by, createdAt: Date.now(),
  };
  save([p, ...payouts()]);

  if (ready.test) {
    const done = update(p.id, { status: "paid", finishedAt: Date.now(), momoTxId: `TEST-${p.id.slice(0, 8)}` })!;
    finishPaid(done);
    return done;
  }

  const s = settings();
  try {
    const response = await timedFetch(`https://smp.hubtel.com/api/merchants/${encodeURIComponent(s.payoutAccountNumber!.trim())}/send/mobilemoney`, {
      method: "POST",
      headers: { Authorization: basicAuth(s), "Content-Type": "application/json" },
      body: JSON.stringify({
        RecipientName: agent.name, RecipientMsisdn: `233${phone.slice(1)}`, CustomerEmail: "", Channel: CHANNEL[network],
        Amount: amount, PrimaryCallbackURL: `${origin}/api/webhooks/hubtel-payout?secret=${webhookSecret()}`,
        Description: (p.note || "Agent commission").slice(0, 60), ClientReference: p.id,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { ResponseCode?: string; Message?: string; code?: string; Data?: { TransactionId?: string; ExternalTransactionId?: string; Charges?: number } };
    const code = body.ResponseCode ?? (body.code === "ip_not_allowlisted" ? "4030" : String(response.status));
    if (code === "0001") return update(p.id, { hubtelTxId: body.Data?.TransactionId })!;
    if (code === "0000") {
      const done = update(p.id, { status: "paid", finishedAt: Date.now(), hubtelTxId: body.Data?.TransactionId, momoTxId: body.Data?.ExternalTransactionId, charges: body.Data?.Charges })!;
      finishPaid(done);
      return done;
    }
    return update(p.id, { status: "failed", finishedAt: Date.now(), reason: REASONS[code] ?? body.Message ?? `Hubtel answered ${code}.` })!;
  } catch (error) {
    // We don't know if Hubtel got it: keep it pending and ask its status API later.
    return update(p.id, { reason: `No answer from Hubtel yet (${(error as Error).message}). Checking again shortly.` })!;
  }
}

/** Ask Hubtel what happened to a payout, and settle it. */
export async function checkPayout(id: string): Promise<Payout | null> {
  const p = payouts().find((x) => x.id === id);
  if (!p || p.status !== "pending" || p.test) return p ?? null;
  const s = settings();
  if (!s.payoutAccountNumber?.trim()) return p;
  try {
    const response = await timedFetch(`https://smrsc.hubtel.com/api/merchants/${encodeURIComponent(s.payoutAccountNumber.trim())}/transactions/status?clientReference=${encodeURIComponent(p.id)}`, { headers: { Authorization: basicAuth(s) } });
    const body = (await response.json().catch(() => ({}))) as { Data?: { transactionStatus?: string; networkTransactionId?: string; Fees?: number } };
    const status = String(body.Data?.transactionStatus ?? "").toLowerCase();
    if (["success", "successful", "paid", "completed"].includes(status)) {
      const done = update(p.id, { status: "paid", finishedAt: Date.now(), momoTxId: body.Data?.networkTransactionId, charges: body.Data?.Fees, reason: undefined })!;
      finishPaid(done);
      return done;
    }
    if (["failed", "fail", "declined", "rejected", "reversed", "cancelled"].includes(status)) {
      return update(p.id, { status: "failed", finishedAt: Date.now(), reason: "The network did not complete it. No money left your payout account for it." });
    }
    // Hubtel never heard of it, an hour on: it did not go through.
    if (response.status === 404 && Date.now() - p.createdAt > 3600_000) return update(p.id, { status: "failed", finishedAt: Date.now(), reason: "Hubtel has no record of it." });
    return update(p.id, { checkedAt: Date.now() });
  } catch {
    return update(p.id, { checkedAt: Date.now() });
  }
}

/** Every few minutes: check payouts still waiting for more than 2 minutes. */
export async function checkPendingPayouts() {
  const waiting = payouts().filter((p) => p.status === "pending" && !p.test && Date.now() - p.createdAt > 120_000 && Date.now() - (p.checkedAt ?? 0) > 120_000);
  for (const p of waiting.slice(0, 20)) await checkPayout(p.id);
}

/** A callback from Hubtel: only a hint; the status API decides. */
export async function payoutCallback(reference: string) {
  if (payouts().some((p) => p.id === reference)) {
    update(reference, { checkedAt: 0 });
    await checkPayout(reference);
  }
}
