"use client";

// (Exact hex colours: the theme turns Tailwind greens and reds black.)
// Revenue by voucher batch and by package, each with a bar that shows how much
// of it has been used: green = used (sold), red = not used yet (still unsold,
// or expired/lost without ever being used).

import { useState } from "react";

import { sym } from "@/components/dashboard/shared/currency";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import type { Package, Voucher, VoucherBatch } from "@/components/dashboard/shared/types";

export function parseMoney(price: string | undefined) {
  const n = Number(String(price ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/** A voucher counts as used once it was sold or someone signed in with it. */
export function voucherWasUsed(v: Voucher) {
  return v.status === "Used" || v.activatedAtMs != null || v.usedAtMs != null;
}

function money(value: number) {
  return value.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function UsageBar({ used, total, testId }: { used: number; total: number; testId?: string }) {
  const usedPct = total > 0 ? (used / total) * 100 : 0;
  return (
    <div className="min-w-[140px]" data-testid={testId}>
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-[#f4f4f4]"
        title={`${used} used, ${total - used} not used`}
        role="img"
        aria-label={`${used} of ${total} used`}
      >
        {total > 0 && <div className="h-full bg-[#16a34a]" style={{ width: `${usedPct}%` }} />}
        {total > 0 && <div className="h-full bg-[#dc2626]" style={{ width: `${100 - usedPct}%` }} />}
      </div>
      <p className="mt-1 text-[11px] text-[#737373]">
        <span className="font-semibold text-[#15803d]">{used} used</span> ·{" "}
        <span className="font-semibold text-[#b91c1c]">{total - used} not used</span>
        {total > 0 && <span> · {Math.round(usedPct)}%</span>}
      </p>
    </div>
  );
}

type Row = { key: string; used: number; total: number; revenue: number; periodRevenue: number };

function tally(list: Voucher[], price: (v: Voucher) => number, period: RevenuePeriod) {
  let used = 0;
  let revenue = 0;
  let periodRevenue = 0;
  for (const v of list) {
    if (!voucherWasUsed(v)) continue;
    used += 1;
    if (v.saleType === "Giveaway") continue;
    const amount = price(v);
    revenue += amount;
    if (inPeriod(saleTimeMs(v), period)) periodRevenue += amount;
  }
  return { used, total: list.length, revenue, periodRevenue };
}

const cell = "px-4 py-3";

export function RevenueByBatch({
  batches,
  vouchers,
  packages,
  period,
}: {
  batches: VoucherBatch[];
  vouchers: Voucher[];
  packages: Package[];
  period: RevenuePeriod;
}) {
  const [showAll, setShowAll] = useState(false);
  const [packageFilter, setPackageFilter] = useState("All");
  const pkgPrice = Object.fromEntries(packages.map((p) => [p.name, parseMoney(p.price)]));
  const byBatch = new Map<string, Voucher[]>();
  for (const v of vouchers) if (v.batchId) byBatch.set(v.batchId, [...(byBatch.get(v.batchId) ?? []), v]);

  const rows = [...batches]
    .filter((b) => packageFilter === "All" || b.packageName === packageFilter)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map((b) => {
      const price = b.isGiveaway ? 0 : parseMoney(b.price) || (pkgPrice[b.packageName] ?? 0);
      return { batch: b, ...tally(byBatch.get(b.id) ?? [], () => price, period) };
    });
  const shown = showAll ? rows : rows.slice(0, 10);
  const batchPackages = Array.from(new Set(batches.map((b) => b.packageName)));

  return (
    <article id="revenue-by-batch" className="mb-5 scroll-mt-20 overflow-hidden rounded-2xl border border-blue-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 px-5 py-4">
        <div>
          <h3 className="text-base font-bold">Revenue by Voucher Batch</h3>
          <p className="text-xs text-[#737373]">
            Green is used, red is not used yet (unsold, or expired or lost without being used).
          </p>
        </div>
        <select
          value={packageFilter}
          onChange={(e) => setPackageFilter(e.target.value)}
          className="h-9 rounded-lg border border-[#e6e6e6] bg-white px-2.5 text-xs font-semibold text-[#525252] outline-none"
        >
          <option value="All">All packages</option>
          {batchPackages.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="revenue-by-batch">
          <thead className="text-xs text-[#737373]">
            <tr>
              <th className={cell}>Batch</th>
              <th className={cell}>Package</th>
              <th className={cell}>Created</th>
              <th className={cell}>Used / not used</th>
              <th className={cell}>Revenue · {periodLabel(period)}</th>
              <th className={cell}>Revenue · all time</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#a3a3a3]">
                  No voucher batches yet.
                </td>
              </tr>
            )}
            {shown.map((r) => (
              <tr key={r.batch.id} className="border-t border-[#f4f4f4]">
                <td className={`${cell} font-semibold text-[#1a1a1a]`}>
                  {r.batch.reference}
                  {r.batch.isGiveaway && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">Giveaway</span>}
                </td>
                <td className={`${cell} text-[#525252]`}>{r.batch.packageName}</td>
                <td className={`${cell} whitespace-nowrap text-xs text-[#737373]`}>
                  {new Date(r.batch.createdAtMs).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                </td>
                <td className={cell}>
                  <UsageBar used={r.used} total={r.total} testId="batch-usage-bar" />
                </td>
                <td className={`${cell} font-semibold text-[#1a1a1a]`}>
                  {sym()} {money(r.periodRevenue)}
                </td>
                <td className={`${cell} text-[#525252]`}>
                  {sym()} {money(r.revenue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 10 && (
        <button
          type="button"
          onClick={() => setShowAll((s) => !s)}
          className="w-full border-t border-[#f4f4f4] py-2.5 text-xs font-semibold text-[#1a1a1a] hover:bg-[#fafafa]"
        >
          {showAll ? "Show fewer" : `Show all ${rows.length} batches`}
        </button>
      )}
    </article>
  );
}

export function RevenueByPackage({
  vouchers,
  packages,
  period,
}: {
  vouchers: Voucher[];
  packages: Package[];
  period: RevenuePeriod;
}) {
  const pkgPrice = Object.fromEntries(packages.map((p) => [p.name, parseMoney(p.price)]));
  const byPackage = new Map<string, Voucher[]>();
  for (const v of vouchers) byPackage.set(v.packageName, [...(byPackage.get(v.packageName) ?? []), v]);
  const rows: Row[] = [...byPackage.entries()]
    .map(([name, list]) => ({ key: name, ...tally(list, (v) => pkgPrice[v.packageName] ?? 0, period) }))
    .sort((a, b) => b.periodRevenue - a.periodRevenue || b.revenue - a.revenue);

  return (
    <article id="revenue-by-package" className="mb-5 scroll-mt-20 overflow-hidden rounded-2xl border border-blue-200 bg-white">
      <div className="border-b border-blue-200 px-5 py-4">
        <h3 className="text-base font-bold">Revenue by Package</h3>
        <p className="text-xs text-[#737373]">Every voucher made from each package: green is used, red is not used yet.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="revenue-by-package">
          <thead className="text-xs text-[#737373]">
            <tr>
              <th className={cell}>Package</th>
              <th className={cell}>Vouchers</th>
              <th className={cell}>Used / not used</th>
              <th className={cell}>Revenue · {periodLabel(period)}</th>
              <th className={cell}>Revenue · all time</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-[#a3a3a3]">
                  No vouchers yet.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-[#f4f4f4]">
                <td className={`${cell} font-semibold text-[#1a1a1a]`}>{r.key}</td>
                <td className={`${cell} text-[#525252]`}>{r.total}</td>
                <td className={cell}>
                  <UsageBar used={r.used} total={r.total} testId="package-usage-bar" />
                </td>
                <td className={`${cell} font-semibold text-[#1a1a1a]`}>
                  {sym()} {money(r.periodRevenue)}
                </td>
                <td className={`${cell} text-[#525252]`}>
                  {sym()} {money(r.revenue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
