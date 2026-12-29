// Sales summaries texted to agents (Agents -> Agent Settings -> "Sales summary").
//
// Each agent who has it switched on gets, after each week (Monday morning), month (the 1st), year (1 January)
// or on one date you pick (covering the sales since their last summary, or the 30 days before), what they
// sold in it, their commission on it, and, for vouchers you gave them to sell, what they still owe you.
// The figures follow the dashboard: a sale is dated by when the voucher was used; "still to pay" is
// everything sold from stock you gave them minus everything collected from them.
// SMS goes through Settings -> SMS. WhatsApp sending is not connected, so WhatsApp summaries are kept
// in "agentSummaries" for the dashboard to send with one click.

import { ownerId } from "./voucherSide";
import crypto from "node:crypto";
import { list, priceOf, type Pkg } from "./packages";
import { isSale, saleValue, withPastSales } from "./saleRecords";
import { region } from "./region";
import { sendSms, toInternational } from "./sms";
import { getState, setState } from "./store";
import { senderNames } from "./senderName";

type Voucher = { agentId?: string; batchId?: string; status?: string; packageName: string; usedAtMs?: number; generatedAtMs?: number; soldBatch?: Batch };
type Batch = { id: string; assignedAgentIds?: string[]; walletCharged?: number };
type Collection = { agentId: string; amount: number };
type Agent = {
  id: string; name: string; isDefault?: boolean; phone?: string | null; whatsapp?: string | null; status?: string;
  commissionRatePercent?: number;
  settings?: { salesSummary?: string; summaryDate?: string; summaryChannel?: string; notifyPhoneOverride?: string; summarySms?: string; summaryWhatsapp?: string };
};
export type Summary = { id: string; agentId: string; agentName: string; phone: string; channel: "sms" | "whatsapp"; period: string; text: string; status: "sent" | "failed" | "ready"; at: string };

const DAY = 86_400_000;
const money = (n: number) => `${region().currency} ${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export type SummaryKind = "weekly" | "monthly" | "yearly";
export const SUMMARY_KINDS = ["weekly", "monthly", "yearly", "date"] as const;

/** The last finished week (Monday to Monday), month or year before `now`, with a key to send it once. */
export function lastPeriod(kind: SummaryKind, now = new Date()) {
  if (kind === "yearly") {
    const to = new Date(now.getFullYear(), 0, 1).getTime();
    const from = new Date(now.getFullYear() - 1, 0, 1).getTime();
    return { from, to, key: `y-${now.getFullYear() - 1}`, label: String(now.getFullYear() - 1) };
  }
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
  const price = (v: Voucher) => saleValue(v, prices);
  const vouchers = withPastSales(list<Voucher>("vouchers"), getState("salesHistory")?.value);
  const batches = new Map(list<Batch>("voucherBatches").map((b) => [b.id, b]));
  // Batches deleted since: what the past sales kept of them.
  for (const v of vouchers) if (v.soldBatch && !batches.has(v.soldBatch.id)) batches.set(v.soldBatch.id, v.soldBatch);
  // Given to them alone to sell (they pay you later) vs made by them (already paid for).
  const batchOf = (v: Voucher) => batches.get(v.batchId ?? v.soldBatch?.id ?? "");
  const given = vouchers.filter((v) => v.agentId !== agent.id && batchOf(v)?.assignedAgentIds?.length === 1 && batchOf(v)!.assignedAgentIds![0] === agent.id);
  const own = vouchers.filter((v) => v.agentId === agent.id && (agent.id !== ownerId() || (v as { agentSide?: boolean }).agentSide));
  const soldIn = (vs: Voucher[]) => vs.filter((v) => isSale(v) && (v.usedAtMs ?? v.generatedAtMs ?? 0) >= period.from && (v.usedAtMs ?? v.generatedAtMs ?? 0) < period.to);
  const sold = [...soldIn(given), ...soldIn(own)];
  const value = sold.reduce((s, v) => s + price(v), 0);
  const rate = Number(agent.commissionRatePercent) || 0;
  // None on vouchers they bought from their wallet: they already paid less for those.
  const bought = (v: Voucher) => v.agentId === agent.id && ((v.batchId ? batches.get(v.batchId)?.walletCharged : 0) ?? 0) > 0;
  const commission = Math.round(sold.filter((v) => !bought(v)).reduce((s, v) => s + price(v), 0) * rate) / 100;
  const owedGross = given.filter(isSale).reduce((s, v) => s + price(v), 0);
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
    rows.push({ id: crypto.randomUUID(), agentId: agent.id, agentName: agent.name, phone: toInternational(whatsapp), channel: "whatsapp", period: label, text, status: "ready", at });
  }
  remember(rows);
  return rows;
}

/** When this agent was last sent a sales summary (not a plain message). */
function lastSummaryMs(agentId: string): number | null {
  const rows = (getState("agentSummaries")?.value as Summary[] | undefined) ?? [];
  const hit = rows.find((r) => r.agentId === agentId && r.period !== "Message");
  return hit ? new Date(hit.at).getTime() : null;
}

/** A summary on a date you picked ("YYYY-MM-DD"): the sales since their last summary (or the 30 days
 *  before) up to the start of that date. Null when the date is not valid. */
export function datePeriod(agentId: string, date: string | undefined, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
  if (!m) return null;
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const to = Math.min(day, now.getTime());
  const last = lastSummaryMs(agentId);
  const from = last && last < to ? last : to - 30 * DAY;
  return { from, to, day, key: `d-${date}`, label: `${fmt(from)} to ${fmt(to - 1)}` };
}

/** The period to send for an agent's chosen kind (for "Send now" and the hourly run). */
export function periodFor(agent: Agent, kind: string | undefined, now = new Date()) {
  if (kind === "date") {
    // Sent now: everything since their last summary up to now.
    const p = datePeriod(agent.id, new Date(now.getTime() + DAY).toISOString().slice(0, 10), now);
    return p ? { from: p.from, to: now.getTime(), key: p.key, label: `${fmt(p.from)} to ${fmt(now.getTime())}` } : null;
  }
  return lastPeriod(kind === "monthly" ? "monthly" : kind === "yearly" ? "yearly" : "weekly", now);
}

/** Send one agent's summary now (by their chosen channel). */
export async function sendSummary(agent: Agent, period: { from: number; to: number; label: string; key: string }): Promise<Summary[]> {
  return deliverToAgent(agent, summaryText(agent, period), period.label, agent.settings?.summaryChannel ?? "sms");
}

/** Hourly, for the business in context: send every summary that is due and not sent yet. */
export async function runAgentSummaries(now = new Date()): Promise<number> {
  if (now.getHours() < 7) return 0; // in the morning, not at midnight
  const agents = list<Agent>("agents").filter((a) => !a.isDefault && a.status !== "Deactivated" && (SUMMARY_KINDS as readonly string[]).includes(a.settings?.salesSummary ?? ""));
  if (!agents.length) return 0;
  const sent = { ...((getState("agentSummarySent")?.value as Record<string, string> | undefined) ?? {}) };
  let count = 0;
  for (const agent of agents) {
    const kind = agent.settings!.salesSummary!;
    let period: { from: number; to: number; key: string; label: string };
    if (kind === "date") {
      // Once, on the morning of the date picked (up to 3 days late if the server was down).
      const p = datePeriod(agent.id, agent.settings?.summaryDate, now);
      if (!p || now.getTime() < p.day || now.getTime() - p.day > 3 * DAY) continue;
      period = p;
    } else {
      period = lastPeriod(kind as SummaryKind, now);
      // Only the period that has just ended (no back-filling when switched on mid-month).
      if (now.getTime() - period.to > 3 * DAY) continue;
    }
    if (sent[agent.id] === period.key) continue;
    sent[agent.id] = period.key;
    setState("agentSummarySent", sent, "system");
    count += (await sendSummary(agent, period)).length;
  }
  return count;
}
