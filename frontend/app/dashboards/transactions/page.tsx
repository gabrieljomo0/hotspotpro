"use client";

// Transactions: the one page for money-in. Grand total, totals for the dates picked, and every sale.
// Longer explanations sit behind the (i) buttons.

import { sym } from "@/components/dashboard/shared/currency";
import { useState } from "react";
import { Search, ReceiptText, Banknote, Store, Globe, Calendar, TrendingUp } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { dayStartMinutes } from "@/components/dashboard/shared/revenueDay";
import { defaultPeriod, periodLabel, periodWindow, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { fromPick, toPick } from "@/components/dashboard/agents/directory/RevenueFilter";
import { PeriodPicker } from "@/components/dashboard/routers/detail/PeriodPicker";

type ChannelFilter = "All" | "Counter Sale" | "Online";

function parsePrice(price: string): number {
  const match = String(price ?? "").match(/[\d,.]+/);
  return match ? parseFloat(match[0].replace(/,/g, "")) : 0;
}


export default function TransactionsPage() {
  const { vouchers, packages, agents } = useDashboard();

  const [query, setQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("All");
  const [period, setPeriod] = useState<RevenuePeriod>(defaultPeriod);
  // "Now" moved back by the revenue day start (Revenue Settings), so 3:00 AM with a 6:00 AM start is still yesterday.
  const [today] = useState(() => Date.now() - dayStartMinutes() * 60000);
  const timeframe = periodLabel(period);

  const priceByPackage = Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)]));
  const agentById = new Map<string, (typeof agents)[number]>(agents.map((a) => [a.id, a]));

  // A real transaction: a voucher that was actually paid for and
  // redeemed — Free Trial and Giveaway vouchers never had money change
  // hands, so they don't belong in a payments ledger.
  const paidVouchers = vouchers
    .filter((v) => v.status === "Used" && (v.saleType === "Counter Sale" || v.saleType === "Online"))
    .sort((a, b) => b.generatedAtMs - a.generatedAtMs);

  const grandTotal = paidVouchers.reduce((sum, v) => sum + (priceByPackage[v.packageName] ?? 0), 0);
  const counterSaleCount = paidVouchers.filter((v) => v.saleType === "Counter Sale").length;
  const onlineCount = paidVouchers.filter((v) => v.saleType === "Online").length;

  // --- Time-period drill-down ---
  const window = periodWindow(period);
  const periodStart = window?.startMs ?? 0;
  const periodEnd = window?.endMs != null ? window.endMs - 1 : Infinity;
  const periodVouchers = paidVouchers.filter((v) => v.generatedAtMs >= periodStart && v.generatedAtMs <= periodEnd);
  const periodTotal = periodVouchers.reduce((sum, v) => sum + (priceByPackage[v.packageName] ?? 0), 0);
  const periodCount = periodVouchers.length;
  const periodAverage = periodCount > 0 ? periodTotal / periodCount : 0;

  const byDay = new Map<string, number>();
  for (const v of periodVouchers) {
    const key = new Date(v.generatedAtMs).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    byDay.set(key, (byDay.get(key) ?? 0) + (priceByPackage[v.packageName] ?? 0));
  }
  const dailyBreakdown = [...byDay.entries()].sort((a, b) => new Date(b[0]).getTime() - new Date(a[0]).getTime());

  // --- Searchable ledger ---
  const filtered = paidVouchers.filter((v) => {
    const seller = agentById.get(v.agentId);
    const matchesQuery =
      !query ||
      v.code.toLowerCase().includes(query.toLowerCase()) ||
      (v.redeemerPhone ?? "").toLowerCase().includes(query.toLowerCase()) ||
      (seller?.name ?? "").toLowerCase().includes(query.toLowerCase()) ||
      v.packageName.toLowerCase().includes(query.toLowerCase());
    const matchesChannel = channelFilter === "All" || v.saleType === channelFilter;
    return matchesQuery && matchesChannel;
  });

  return (
    <section className="w-full">
      <BackLink />
      <h2 className="mb-6 flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
        Transactions
        <InfoTip label="About transactions">
          Every payment that has come in: the grand total, how much by day, week or month, and a searchable list of each
          sale. Only paid sales count; giveaways and free trials are left out.
        </InfoTip>
      </h2>

      <div className="mb-6 rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
          <Banknote size={13} />
          Grand Total — All Time
        </p>
        <p className="mt-1 text-4xl font-black text-ink">{sym()} {grandTotal.toLocaleString()}</p>
        <p className="mt-1 text-xs text-muted">
          From {paidVouchers.length} paid sale{paidVouchers.length === 1 ? "" : "s"}.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PeriodPicker value={toPick(period, today)} onChange={(sel) => setPeriod(fromPick(sel, period, today))} nowMs={today} allowAll align="start" testId="transactions-period" />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <TrendingUp size={12} />
            {timeframe} Total
          </p>
          <p className="mt-1 text-xl font-black text-ink">{sym()} {periodTotal.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ReceiptText size={12} />
            Payments
          </p>
          <p className="mt-1 text-xl font-black text-ink">{periodCount}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Calendar size={12} />
            Average Payment
          </p>
          <p className="mt-1 text-xl font-black text-ink">{sym()} {periodAverage.toFixed(2)}</p>
        </div>
      </div>

      <article className="mb-8 overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="border-b border-line px-5 py-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            Daily Breakdown · {timeframe}
            <InfoTip label="About the daily breakdown">Each day&apos;s total within the dates picked above.</InfoTip>
          </h3>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-surface text-xs text-muted">
            <tr>
              <th className="px-5 py-3 font-semibold">Date</th>
              <th className="px-5 py-3 font-semibold">Payments</th>
              <th className="px-5 py-3 font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {dailyBreakdown.length === 0 && (
              <tr>
                <td colSpan={3} className="px-5 py-8 text-center text-faint">
                  No payments in this period.
                </td>
              </tr>
            )}
            {dailyBreakdown.map(([date, total]) => {
              const count = periodVouchers.filter(
                (v) =>
                  new Date(v.generatedAtMs).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) === date,
              ).length;
              return (
                <tr key={date} className="border-t border-line-soft">
                  <td className="px-5 py-3 text-ink">{date}</td>
                  <td className="px-5 py-3 text-ink-2">{count}</td>
                  <td className="px-5 py-3 font-bold text-ink">{sym()} {total.toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </article>

      <h3 className="mb-3 flex items-center gap-2 text-lg font-bold text-ink">
        Every Individual Sale
        <InfoTip label="About every sale">
          All paid sales, newest first. Search by code, customer phone, agent or package, or show only counter or online sales.
        </InfoTip>
      </h3>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ReceiptText size={12} />
            Total Transactions
          </p>
          <p className="mt-1 text-lg font-bold text-ink">{paidVouchers.length}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Banknote size={12} />
            Total Revenue
          </p>
          <p className="mt-1 text-lg font-bold text-ink">{sym()} {grandTotal.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Store size={12} />
            Counter Sale
          </p>
          <p className="mt-1 text-lg font-bold text-ink">{counterSaleCount}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Globe size={12} />
            Online
          </p>
          <p className="mt-1 text-lg font-bold text-ink">{onlineCount}</p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search code, customer, agent or package..."
            className="h-10 w-72 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
          />
        </div>
        <div className="flex overflow-hidden rounded-lg border border-line text-xs">
          {(["All", "Counter Sale", "Online"] as ChannelFilter[]).map((channel) => (
            <button
              type="button"
              key={channel}
              onClick={() => setChannelFilter(channel)}
              className={`px-3 py-2.5 font-semibold transition ${
                channelFilter === channel ? "bg-soft text-ink" : "bg-surface text-muted hover:bg-soft"
              }`}
            >
              {channel}
            </button>
          ))}
        </div>
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface text-xs text-muted">
            <tr>
              <th className="px-5 py-3 font-semibold">Date</th>
              <th className="px-5 py-3 font-semibold">Code</th>
              <th className="px-5 py-3 font-semibold">Customer</th>
              <th className="px-5 py-3 font-semibold">Package</th>
              <th className="px-5 py-3 font-semibold">Sold By</th>
              <th className="px-5 py-3 font-semibold">Channel</th>
              <th className="px-5 py-3 font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-faint">
                  No transactions match this filter.
                </td>
              </tr>
            )}
            {filtered.map((v) => {
              const seller = agentById.get(v.agentId);
              return (
                <tr key={v.code} className="border-t border-line-soft">
                  <td className="px-5 py-3 text-muted">{v.generatedAt}</td>
                  <td className="px-5 py-3 font-mono font-semibold text-ink">{v.code}</td>
                  <td className="px-5 py-3 text-ink">{v.redeemerPhone ?? "—"}</td>
                  <td className="px-5 py-3 text-ink-2">{v.packageName}</td>
                  <td className="px-5 py-3 text-ink-2">{seller?.name ?? "—"}</td>
                  <td className="px-5 py-3">
                    <span className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-ink-2">
                      {v.saleType}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-semibold text-ink">
                    {sym()} {(priceByPackage[v.packageName] ?? 0).toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </article>
    </section>
  );
}
