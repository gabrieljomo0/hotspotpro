// Agents' commission: what they earned from their sales, what you have paid them, and what you
// still owe. Also when payday is (you choose every day, week, month or year).
//
// Earned = their commission rate × the price of vouchers they sold that you gave them or that they
// made. Vouchers they bought from their wallet are left out: they already paid you less for those.

import type { AgentPayment } from "./agentLedger";
import type { AgentSale } from "../../agent-portal/salesData";
import { saleTimeMs } from "./agentLedger";

export type PayEvery = "off" | "day" | "week" | "month" | "year";
export type PayoutSchedule = { every: PayEvery; lastRunMs: number };
export const DEFAULT_PAYOUT_SCHEDULE: PayoutSchedule = { every: "off", lastRunMs: 0 };
export const PAY_EVERY: Array<[PayEvery, string]> = [
  ["off", "When I choose"],
  ["day", "Every day"],
  ["week", "Every week (Monday)"],
  ["month", "Every month (1st)"],
  ["year", "Every year (1 Jan)"],
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** This agent's commission on one sale: none on a colleague's sale, or on a voucher they bought from their wallet. */
export const saleCommission = (s: AgentSale, agentId: string, rate: number) =>
  s.seller === agentId && s.source !== "bought" ? (s.amount * rate) / 100 : 0;

export function commissionFor(agentId: string, rate: number, sales: AgentSale[], payments: AgentPayment[], sinceMs = 0) {
  const counted = sales.filter((s) => s.seller === agentId && s.source !== "bought");
  const earned = round2(counted.reduce((sum, s) => sum + (s.amount * rate) / 100, 0));
  const earnedSince = round2(counted.filter((s) => saleTimeMs(s.voucher) >= sinceMs).reduce((sum, s) => sum + (s.amount * rate) / 100, 0));
  const payouts = payments.filter((p) => p.agentId === agentId && p.kind === "payout");
  const paid = round2(payouts.reduce((sum, p) => sum + p.amount, 0));
  const lastPaid = payouts.reduce((max, p) => Math.max(max, p.atMs), 0);
  return { sold: counted.length, earned, earnedSince, paid, owed: Math.max(0, round2(earned - paid)), lastPaid };
}

/** The first payday after `fromMs` (midnight local time). */
export function nextPayday(every: PayEvery, fromMs: number): number | null {
  if (every === "off") return null;
  const d = new Date(fromMs || Date.now());
  d.setHours(0, 0, 0, 0);
  if (every === "day") d.setDate(d.getDate() + 1);
  else if (every === "week") d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
  else if (every === "month") d.setMonth(d.getMonth() + 1, 1);
  else d.setFullYear(d.getFullYear() + 1, 0, 1);
  return d.getTime();
}

/** The payday that has come (or null): the schedule's next payday after the last pay run, if it is past. */
export function paydayDue(schedule: PayoutSchedule, now: number): number | null {
  const next = nextPayday(schedule.every, schedule.lastRunMs || now);
  if (!next || !schedule.lastRunMs) return null; // a new schedule waits for its first payday
  return next <= now ? next : null;
}
