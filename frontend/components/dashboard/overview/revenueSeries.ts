// Real revenue figures for the dashboard chart, computed from vouchers.
//
// "Revenue" here means exactly what the Revenue card above the chart means:
// a voucher that has been used (redeemed), at its package's price. Using the
// same definition keeps the card and the chart agreeing with each other.
// (Sales are dated by when the voucher was generated, like the card.)

import { isPaidSale, saleAmount } from "@/components/dashboard/shared/sale";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import type { RouterInfo } from "../data/dashboard-data";
import type { Voucher, VoucherBatch } from "../shared/types";
import { shortRouterName } from "./dashboardScope";
import { hourLabels, revenueDate, revenueDayStart, revenueWeekStart, weekdayLabels } from "../shared/revenueDay";

export type ChartTimeframe = "Today" | "Daily" | "Weekly" | "Monthly" | "Yearly";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKS = ["Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5", "Wk 6"];

export function parsePrice(price: string): number {
  const match = String(price ?? "").match(/[\d,.]+/);
  return match ? parseFloat(match[0].replace(/,/g, "")) : 0;
}

// Rounds to 2 decimals the way people expect (1.005 → 1.01), not the way
// floating-point arithmetic happens to land.
function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function priceLookup(packages: Array<{ name: string; price: string }>) {
  return Object.fromEntries(packages.map((pkg) => [pkg.name, parsePrice(pkg.price)])) as Record<string, number>;
}

export function chartLabels(timeframe: ChartTimeframe, now: Date): string[] {
  // Hours and weekdays follow the revenue day (Revenue Settings; 12 AM and Monday by default).
  if (timeframe === "Today") return hourLabels();
  if (timeframe === "Daily") return weekdayLabels();
  if (timeframe === "Weekly") return WEEKS;
  if (timeframe === "Monthly") return MONTHS;
  const year = revenueDate(now.getTime()).getFullYear();
  return [year - 4, year - 3, year - 2, year - 1, year].map(String);
}

// Which slot of the chart a moment falls into, or -1 if it is outside the
// period the chart is showing right now. Days are revenue days.
function slotFor(timeframe: ChartTimeframe, moment: Date, now: Date): number {
  const ms = moment.getTime();
  if (timeframe === "Today") {
    const start = revenueDayStart(now);
    return ms >= start && ms < revenueDayStart(now, -1) ? Math.floor((ms - start) / 3600000) : -1;
  }

  if (timeframe === "Daily") {
    // The current revenue week (the same week the cards use).
    const start = revenueWeekStart(now);
    if (ms < start) return -1;
    const index = Math.floor((ms - start) / 86400000);
    return index < 7 ? index : -1;
  }

  const day = revenueDate(ms);
  const today = revenueDate(now.getTime());
  if (timeframe === "Weekly") {
    // The weeks of the current month: days 1–7, 8–14, and so on.
    if (day.getFullYear() !== today.getFullYear() || day.getMonth() !== today.getMonth()) return -1;
    return Math.floor((day.getDate() - 1) / 7);
  }

  if (timeframe === "Monthly") {
    return day.getFullYear() === today.getFullYear() ? day.getMonth() : -1;
  }

  const index = day.getFullYear() - (today.getFullYear() - 4);
  return index >= 0 && index <= 4 ? index : -1;
}

export function revenueSeries(
  vouchers: Voucher[],
  priceByPackage: Record<string, number>,
  timeframe: ChartTimeframe,
  now: Date = new Date(),
) {
  const labels = chartLabels(timeframe, now);
  const values = labels.map(() => 0);
  vouchers.filter(isPaidSale).forEach((voucher) => {
    const slot = slotFor(timeframe, new Date(saleTimeMs(voucher)), now);
    if (slot >= 0 && slot < values.length) values[slot] += saleAmount(voucher, priceByPackage);
  });
  return labels.map((label, index) => ({ label, value: round2(values[index]) }));
}

// Revenue per router, over the same period the chart is showing. A voucher
// counts toward every router its batch covers — the same rule the Router &
// Agent Revenue page uses — so the two never disagree about a router.
export function revenueByRouter(
  vouchers: Voucher[],
  batches: VoucherBatch[],
  routers: RouterInfo[],
  priceByPackage: Record<string, number>,
  timeframe: ChartTimeframe,
  now: Date = new Date(),
) {
  const routersOfBatch = new Map(batches.map((batch) => [batch.id, batch.routerIps]));
  const totals = new Map<string, number>(routers.map((router) => [router.ip, 0]));

  vouchers.filter(isPaidSale).forEach((voucher) => {
    if (slotFor(timeframe, new Date(saleTimeMs(voucher)), now) < 0) return;
    const amount = saleAmount(voucher, priceByPackage);
    (voucher.batchId ? (routersOfBatch.get(voucher.batchId) ?? voucher.soldBatch?.routerIps ?? []) : []).forEach((ip) => {
      if (totals.has(ip)) totals.set(ip, (totals.get(ip) ?? 0) + amount);
    });
  });

  return routers.map((router) => ({
    label: shortRouterName(router.name),
    value: round2(totals.get(router.ip) ?? 0),
  }));
}

// The same two series for any picked period: one point per bar (hour, day or month), or
// one total per router over the whole period. Revenue = used vouchers at their package price.
export function revenueInBars(vouchers: Voucher[], priceByPackage: Record<string, number>, bars: Array<{ label: string; start: number; end: number }>) {
  const values = bars.map(() => 0);
  vouchers.filter(isPaidSale).forEach((voucher) => {
    const t = saleTimeMs(voucher);
    const i = bars.findIndex((b) => t >= b.start && t < b.end);
    if (i >= 0) values[i] += saleAmount(voucher, priceByPackage);
  });
  return bars.map((b, i) => ({ label: b.label, value: round2(values[i]) }));
}

export function revenueByRouterBetween(
  vouchers: Voucher[],
  batches: VoucherBatch[],
  routers: RouterInfo[],
  priceByPackage: Record<string, number>,
  start: number,
  end: number,
) {
  const routersOfBatch = new Map(batches.map((batch) => [batch.id, batch.routerIps]));
  const totals = new Map<string, number>(routers.map((router) => [router.ip, 0]));
  vouchers.filter(isPaidSale).forEach((voucher) => {
    const at = saleTimeMs(voucher);
    if (at < start || at >= end) return;
    const amount = saleAmount(voucher, priceByPackage);
    (voucher.batchId ? (routersOfBatch.get(voucher.batchId) ?? voucher.soldBatch?.routerIps ?? []) : []).forEach((ip) => {
      if (totals.has(ip)) totals.set(ip, (totals.get(ip) ?? 0) + amount);
    });
  });
  return routers.map((router) => ({ label: shortRouterName(router.name), value: round2(totals.get(router.ip) ?? 0) }));
}
