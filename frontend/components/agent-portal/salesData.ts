// What an agent has sold, worked out from real voucher records. Shared by the
// Sales page and the main dashboard's sales overview so they always agree.
//
// A sale is a voucher that has been used (not a giveaway), counted for the
// agent who made it OR who admin pushed it to alone — and, if the agent may
// see team sales, for everyone else on the same router too.

import { batchOf, isPaidSale, saleAmount } from "@/components/dashboard/shared/sale";
import { agentStock } from "../dashboard/agents/agentLedger";
import { madeByAgent } from "../dashboard/agents/agentOwns";
import type { AgentProfile, Package, Voucher, VoucherBatch } from "../dashboard/shared/types";

export function parsePrice(price: string): number {
  const match = String(price ?? "").replace(/,/g, "").match(/[\d.]+/);
  return match ? parseFloat(match[0]) : 0;
}

/** source: where the seller got this voucher (see VoucherSource below). */
export type AgentSale = { voucher: Voucher; seller: string; amount: number; source: VoucherSource };

/** Where an agent got a voucher: made it (free), bought it (made it paying from their wallet), or sent by the admin. */
export function sourceOf(voucher: Voucher, agentId: string, batchById: Map<string, VoucherBatch>): VoucherSource {
  if (!madeByAgent(voucher, agentId)) return "sent";
  const batch = batchOf(voucher, batchById);
  return (batch?.walletCharged ?? 0) > 0 ? "bought" : "made";
}

export function getAgentSales(
  agent: AgentProfile,
  agents: AgentProfile[],
  vouchers: Voucher[],
  batches: VoucherBatch[],
  packages: Package[],
): AgentSale[] {
  const canViewTeam = agent.permissions["sales.viewTeam"] === "Allowed";
  const priceByPackage = Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)]));
  const teamIds = canViewTeam
    ? agents.filter((a) => !a.isDefault && a.routerIp !== null && a.routerIp === agent.routerIp).map((a) => a.id)
    : [];
  if (!teamIds.includes(agent.id)) teamIds.push(agent.id);

  const soldBy = new Map<string, string>();
  teamIds.forEach((id) => {
    agentStock(id, vouchers, batches).held.forEach((v) => {
      if (!soldBy.has(v.code)) soldBy.set(v.code, id);
    });
  });

  const batchById = new Map(batches.map((b) => [b.id, b]));
  return vouchers
    .filter((v) => soldBy.has(v.code) && isPaidSale(v))
    .map((voucher) => {
      const seller = soldBy.get(voucher.code) ?? voucher.agentId;
      return { voucher, seller, amount: saleAmount(voucher, priceByPackage), source: sourceOf(voucher, seller, batchById) };
    });
}

// --- Sales inside a chosen period (day, week, month, range, time of day) ---

import { saleTimeMs } from "../dashboard/agents/agentLedger";
import { inPeriod, periodWindow, type RevenuePeriod } from "../dashboard/agents/directory/revenuePeriod";
import { hourLabels, revenueDate, startOfRevenueDate } from "../dashboard/shared/revenueDay";

export function salesInPeriodList(sales: AgentSale[], period: RevenuePeriod, now: Date = new Date()): AgentSale[] {
  return sales.filter((s) => inPeriod(saleTimeMs(s.voucher), period, now));
}

/** One bar of the trend: its label, revenue, number of sales and the time it covers. */
export type TrendPoint = { label: string; value: number; count: number; startMs: number; endMs: number };
export type TrendUnit = "hour" | "day" | "month";

const DAY = 86400000;
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

// The revenue trend for the chosen period: by hour when it is a single day,
// by day for up to ~2 months, otherwise by month.
export function trendFor(sales: AgentSale[], period: RevenuePeriod, now: Date = new Date()): TrendPoint[] {
  return trendWithUnit(sales, period, now).points;
}

export function trendWithUnit(sales: AgentSale[], period: RevenuePeriod, now: Date = new Date()): { unit: TrendUnit; points: TrendPoint[] } {
  const window = periodWindow(period, now);
  if (!window) return { unit: "day", points: [] };
  const inside = salesInPeriodList(sales, period, now);
  const times = inside.map((s) => saleTimeMs(s.voucher));
  const start = window.startMs ?? (times.length ? Math.min(...times) : now.getTime());
  const end = window.endMs ?? now.getTime() + DAY;

  // Days are revenue days (Revenue Settings; 12 AM to 12 AM by default).
  if (end - start <= DAY + 3600000) {
    const dayStart = startOfRevenueDate(revenueDate(start));
    const buckets = hourLabels().map((label, i) => ({ label, value: 0, count: 0, startMs: dayStart + i * 3600000, endMs: dayStart + (i + 1) * 3600000 }));
    inside.forEach((s) => {
      const slot = Math.floor((saleTimeMs(s.voucher) - dayStart) / 3600000);
      if (slot >= 0 && slot < 24) {
        buckets[slot].value += s.amount;
        buckets[slot].count += 1;
      }
    });
    return { unit: "hour", points: buckets.map((b) => ({ ...b, value: round2(b.value) })) };
  }

  if (end - start <= 62 * DAY) {
    const first = revenueDate(start);
    const days = Math.max(1, Math.round((end - startOfRevenueDate(first)) / DAY));
    const buckets = Array.from({ length: days }, (_, i) => {
      const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
      const startMs = startOfRevenueDate(d);
      return { key: d.toDateString(), label: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }), value: 0, count: 0, startMs, endMs: startOfRevenueDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) };
    });
    inside.forEach((s) => {
      const b = buckets.find((x) => x.key === revenueDate(saleTimeMs(s.voucher)).toDateString());
      if (b) {
        b.value += s.amount;
        b.count += 1;
      }
    });
    return { unit: "day", points: buckets.map((b) => ({ label: b.label, value: round2(b.value), count: b.count, startMs: b.startMs, endMs: b.endMs })) };
  }

  const first = new Date(revenueDate(start).getFullYear(), revenueDate(start).getMonth(), 1);
  const months: Array<TrendPoint & { key: string }> = [];
  for (let d = new Date(first); d.getTime() < end && months.length < 36; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    months.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }),
      value: 0,
      count: 0,
      startMs: startOfRevenueDate(d),
      endMs: startOfRevenueDate(new Date(d.getFullYear(), d.getMonth() + 1, 1)),
    });
  }
  inside.forEach((s) => {
    const t = revenueDate(saleTimeMs(s.voucher));
    const b = months.find((x) => x.key === `${t.getFullYear()}-${t.getMonth()}`);
    if (b) {
      b.value += s.amount;
      b.count += 1;
    }
  });
  return { unit: "month", points: months.map((b) => ({ label: b.label, value: round2(b.value), count: b.count, startMs: b.startMs, endMs: b.endMs })) };
}

export function todayInputValue(now: Date = new Date()) {
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${m}-${d}`;
}

// --- Where an agent's vouchers came from, and what each source has sold ---

/** made: the agent made them (free); bought: the agent made them paying from their wallet; sent: the admin sent them. */
export type VoucherSource = "made" | "bought" | "sent";
export type SourceAccount = { source: VoucherSource; vouchers: number; sold: number; left: number; salesValue: number; paid: number };

export function voucherSourceAccounts(
  agentId: string,
  vouchers: Voucher[],
  batches: VoucherBatch[],
  packages: Package[],
): SourceAccount[] {
  const priceByPackage = Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)]));
  const batchById = new Map(batches.map((b) => [b.id, b]));
  const stock = agentStock(agentId, vouchers, batches);
  const empty = (source: VoucherSource): SourceAccount => ({ source, vouchers: 0, sold: 0, left: 0, salesValue: 0, paid: 0 });
  const rows: Record<VoucherSource, SourceAccount> = { made: empty("made"), bought: empty("bought"), sent: empty("sent") };

  const add = (row: SourceAccount, v: Voucher) => {
    row.vouchers += 1;
    if (isPaidSale(v)) {
      row.sold += 1;
      row.salesValue += saleAmount(v, priceByPackage);
    } else if (v.status === "Available") {
      row.left += 1;
    }
  };
  stock.generated.forEach((v) => {
    const batch = batchOf(v, batchById);
    add((batch?.walletCharged ?? 0) > 0 ? rows.bought : rows.made, v);
  });
  stock.given.forEach((v) => add(rows.sent, v));
  // What the agent paid from their wallet for the vouchers they bought.
  rows.bought.paid = batches
    .filter((b) => madeByAgent(b, agentId) && (b.walletCharged ?? 0) > 0)
    .reduce((sum, b) => sum + (b.walletCharged ?? 0), 0);

  return (["made", "bought", "sent"] as const).map((k) => ({
    ...rows[k],
    salesValue: Math.round(rows[k].salesValue * 100) / 100,
    paid: Math.round(rows[k].paid * 100) / 100,
  }));
}
