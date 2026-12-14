// Weekly / monthly sales summaries texted to agents (Agents -> Agent Settings -> "Sales summary").
//
// Each agent who has it switched on gets, after each week (Monday morning) or month (the 1st), what they
// sold in it, their commission on it, and, for vouchers you gave them to sell, what they still owe you.
// The figures follow the dashboard: a sale is dated by when the voucher was used; "still to pay" is
// everything sold from stock you gave them minus everything collected from them.
// SMS goes through Settings -> SMS. WhatsApp sending is not connected, so WhatsApp summaries are kept
// in "agentSummaries" for the dashboard to send with one click.

import crypto from "node:crypto";
import { list, priceOf, type Pkg } from "./packages";
import { sendSms } from "./sms";
import { getState, setState } from "./store";
import { senderNames } from "./senderName";

type Voucher = { agentId?: string; batchId?: string; status?: string; packageName: string; usedAtMs?: number; generatedAtMs?: number };
type Batch = { id: string; assignedAgentIds?: string[] };
type Collection = { agentId: string; amount: number };
type Agent = {
  id: string; name: string; isDefault?: boolean; phone?: string | null; whatsapp?: string | null; status?: string;
  commissionRatePercent?: number;
  settings?: { salesSummary?: string; summaryChannel?: string; notifyPhoneOverride?: string; summarySms?: string; summaryWhatsapp?: string };
};
export type Summary = { id: string; agentId: string; agentName: string; phone: string; channel: "sms" | "whatsapp"; period: string; text: string; status: "sent" | "failed" | "ready"; at: string };

const DAY = 86_400_000;
const money = (n: number) => `GHS ${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** The last finished week (Monday to Monday) or month before `now`, with a key to send it once. */
export function lastPeriod(kind: "weekly" | "monthly", now = new Date()) {
  if (kind === "monthly") {
    const to = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const from = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const d = new Date(from);
    return { from, to, key: `m-${d.getFullYear()}-${d.getMonth() + 1}`, label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }) };
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sinceMonday = (new Date(today).getDay() + 6) % 7;
  const to = today - sinceMonday * DAY;
  const from = to - 7 * DAY;
  return { from, to, key: `w-${new Date(from).toISOString().slice(0, 10)}`, label: `${fmt(from)} to ${fmt(to - DAY)}` };
}

/** The summary text for one agent and period. */
export function summaryText(agent: Agent, period: { from: number; to: number; label: string }) {
  const prices = new Map(list<Pkg>("packages").map((p) => [p.name, priceOf(p)]));
  const price = (v: Voucher) => prices.get(v.packageName) ?? 0;
  const vouchers = list<Voucher>("vouchers");
  const batches = new Map(list<Batch>("voucherBatches").map((b) => [b.id, b]));
  // Given to them alone to sell (they pay you later) vs made by them (already paid for).
  const given = vouchers.filter((v) => v.agentId !== agent.id && v.batchId && batches.get(v.batchId)?.assignedAgentIds?.length === 1 && batches.get(v.batchId)!.assignedAgentIds![0] === agent.id);
  const own = vouchers.filter((v) => v.agentId === agent.id);
  const soldIn = (vs: Voucher[]) => vs.filter((v) => v.status === "Used" && (v.usedAtMs ?? v.generatedAtMs ?? 0) >= period.from && (v.usedAtMs ?? v.generatedAtMs ?? 0) < period.to);
  const sold = [...soldIn(given), ...soldIn(own)];
  const value = sold.reduce((s, v) => s + price(v), 0);
  const rate = Number(agent.commissionRatePercent) || 0;
  const commission = Math.round(value * rate) / 100;
  const owedGross = given.filter((v) => v.status === "Used").reduce((s, v) => s + price(v), 0);
  const collected = list<Collection>("agentCollections").filter((c) => c.agentId === agent.id).reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const stillToPay = Math.max(0, Math.round((owedGross - collected) * 100) / 100);
  const business = senderNames().business || "Your WiFi";
  const lines = [
    `${business}: Hi ${agent.name.split(" ")[0]}, your sales for ${period.label}.`,
    `Vouchers sold: ${sold.length}`,
    `Sales: ${money(value)}`,
    ...(rate > 0 ? [`Your commission (${rate}%): ${money(commission)}`] : []),
    ...(given.length > 0 ? [`To pay the owner: ${money(stillToPay)}`] : []),
    "Thank you.",
  ];
  return lines.join("\n");
}

function remember(rows: Summary[]) {
  const kept = (getState("agentSummaries")?.value as Summary[] | undefined) ?? [];
  setState("agentSummaries", [...rows, ...kept].slice(0, 300), "system");
}

/** The numbers you set for this agent's summaries and messages (else their own phone / WhatsApp). */
export function agentNumbers(agent: Agent) {
  const sms = String(agent.settings?.summarySms || agent.phone || agent.whatsapp || "").trim();
  const whatsapp = String(agent.settings?.summaryWhatsapp || agent.whatsapp || sms).trim();
  return { sms, whatsapp };
}

/** Send a text to an agent by SMS (sent now) and/or WhatsApp (kept ready for one-click sending). */
export async function deliverToAgent(agent: Agent, text: string, label: string, channel: string): Promise<Summary[]> {
  const { sms, whatsapp } = agentNumbers(agent);
  const at = new Date().toISOString();
  const rows: Summary[] = [];
  if ((channel === "sms" || channel === "both") && sms) {
    const r = await sendSms(sms, text);
    rows.push({ id: crypto.randomUUID(), agentId: agent.id, agentName: agent.name, phone: sms, channel: "sms", period: label, text, status: r.ok ? "sent" : "failed", at });
  }
  if ((channel === "whatsapp" || channel === "both") && whatsapp) {
    rows.push({ id: crypto.randomUUID(), agentId: agent.id, agentName: agent.name, phone: whatsapp, channel: "whatsapp", period: label, text, status: "ready", at });
  }
  remember(rows);
  return rows;
}

/** Send one agent's summary now (by their chosen channel). */
export async function sendSummary(agent: Agent, period: { from: number; to: number; label: string; key: string }): Promise<Summary[]> {
  return deliverToAgent(agent, summaryText(agent, period), period.label, agent.settings?.summaryChannel ?? "sms");
}

/** Hourly, for the business in context: send every summary that is due and not sent yet. */
export async function runAgentSummaries(now = new Date()): Promise<number> {
  if (now.getHours() < 7) return 0; // in the morning, not at midnight
  const agents = list<Agent>("agents").filter((a) => !a.isDefault && a.status !== "Deactivated" && (a.settings?.salesSummary === "weekly" || a.settings?.salesSummary === "monthly"));
  if (!agents.length) return 0;
  const sent = { ...((getState("agentSummarySent")?.value as Record<string, string> | undefined) ?? {}) };
  let count = 0;
  for (const agent of agents) {
    const period = lastPeriod(agent.settings!.salesSummary as "weekly" | "monthly", now);
    // Only the period that has just ended (no back-filling when switched on mid-month).
    if (sent[agent.id] === period.key || now.getTime() - period.to > 3 * DAY) continue;
    sent[agent.id] = period.key;
    setState("agentSummarySent", sent, "system");
    count += (await sendSummary(agent, period)).length;
  }
  return count;
}
