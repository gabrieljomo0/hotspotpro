// How well each package is doing: its share of the sales, whether it is growing, how much of its voucher stock
// sold, and how much of the data customers paid for they really used. Plain logic (no React), so it can be tested.

import type { Package, Voucher } from "@/components/dashboard/shared/types";
import type { AgentSale } from "@/components/agent-portal/salesData";
import { inPeriod, periodWindow, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { voucherDataCap } from "@/components/dashboard/vouchers/voucherLeft";
import { isFreeVoucher, isPaidSale, saleTimeMs } from "./sales";

export type PackageResult = {
  name: string;
  /** Inside the chosen dates. */
  sold: number;
  revenue: number;
  online: number;
  /** Of all the money in the chosen dates, 0 to 100. */
  share: number;
  /** Sales compared with the same length of time just before, in %; null when it cannot be said. "new": none before. */
  change: number | "new" | null;
  /** Vouchers made to be sold by hand (all dates), and how many of them sold. Online ones are made when bought, so they are left out. */
  made: number;
  madeSold: number;
  soldPct: number | null;
  /** Finished vouchers sold in the chosen dates with a data limit: how much of that data was used. */
  dataPct: number | null;
  /** Packages without a data limit: data used on each finished voucher, in bytes. */
  dataEach: number | null;
  /** How many finished vouchers the data figure comes from. */
  finished: number;
};

/** The same length of time just before the chosen dates; dates still running count only up to now. null when there is none. */
export function windowBefore(period: RevenuePeriod, now = new Date()): { from: number; to: number } | null {
  const win = periodWindow(period, now);
  if (!win || win.startMs === null || win.endMs === null) return null;
  const length = Math.min(win.endMs, now.getTime()) - win.startMs;
  return length > 0 ? { from: win.startMs - length, to: win.startMs } : null;
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function packagePerformance({
  packages,
  vouchers,
  sales,
  period,
  filtered = false,
  now = new Date(),
}: {
  packages: Package[];
  /** Every voucher in the picked site, router or agent, past sales included (all dates). */
  vouchers: Voucher[];
  /** The paid sales among them (all dates). */
  sales: AgentSale[];
  period: RevenuePeriod;
  /** A site, router or agent is picked: packages that have nothing there are left out. */
  filtered?: boolean;
  now?: Date;
}): PackageResult[] {
  const before = windowBefore(period, now);
  // Only some hours of each day are picked: there is no like-for-like time before.
  const comparable = before && !period.timeFrom && !period.timeTo;
  const pkgByName = new Map(packages.map((p) => [p.name, p]));
  type Row = PackageResult & { earlier: number; used: number; cap: number; loose: number; looseCount: number };
  const rows = new Map<string, Row>();
  const rowOf = (name: string) => {
    let row = rows.get(name);
    if (!row) rows.set(name, (row = { name, sold: 0, revenue: 0, online: 0, share: 0, change: null, made: 0, madeSold: 0, soldPct: null, dataPct: null, dataEach: null, finished: 0, earlier: 0, used: 0, cap: 0, loose: 0, looseCount: 0 }));
    return row;
  };

  if (!filtered) for (const p of packages) if (p.status === "Active" && !p.freeTrial) rowOf(p.name);

  for (const v of vouchers) {
    if (isFreeVoucher(v) || v.saleType === "Online" || v.addedTo || v.last?.addedTo) continue;
    // A deleted package shows only for what it sold in the chosen dates (below), not for its old stock.
    if (!pkgByName.has(v.packageName) || pkgByName.get(v.packageName)!.freeTrial) continue;
    const row = rowOf(v.packageName);
    row.made += 1;
    if (isPaidSale(v)) row.madeSold += 1;
  }

  let total = 0;
  for (const { voucher: v, amount } of sales) {
    const at = saleTimeMs(v);
    if (comparable && at >= before.from && at < before.to) rowOf(v.packageName || "Unknown").earlier += 1;
    if (!inPeriod(at, period, now)) continue;
    const row = rowOf(v.packageName || "Unknown");
    row.sold += 1;
    row.revenue += amount;
    if (v.saleType === "Online") row.online += amount;
    total += amount;
    // Data: only vouchers that are over, as one still running may use the rest. A top-up's data is on the voucher it went to.
    const full = { ...v, ...v.last };
    const over = v.status === "Expired" || (!!full.expiresAtMs && full.expiresAtMs <= now.getTime());
    if (!over || full.addedTo || full.bytesUsed === undefined) continue;
    const pkg = pkgByName.get(v.packageName);
    if (!pkg) continue;
    const cap = voucherDataCap(full, pkg);
    row.finished += 1;
    if (cap) {
      row.cap += cap;
      row.used += Math.min(cap, full.bytesUsed);
    } else {
      row.loose += full.bytesUsed;
      row.looseCount += 1;
    }
  }

  return [...rows.values()]
    // A deleted package that only sold before the chosen dates has nothing to show here.
    .filter((r) => pkgByName.has(r.name) || r.sold > 0)
    .map(({ earlier, used, cap, loose, looseCount, ...r }) => ({
      ...r,
      share: pct(r.revenue, total),
      change: !comparable || (!earlier && !r.sold) ? null : earlier ? Math.round(((r.sold - earlier) / earlier) * 100) : ("new" as const),
      soldPct: r.made ? pct(r.madeSold, r.made) : null,
      dataPct: cap ? pct(used, cap) : null,
      dataEach: !cap && looseCount ? loose / looseCount : null,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.sold - a.sold || a.name.localeCompare(b.name));
}
