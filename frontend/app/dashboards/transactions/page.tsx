"use client";

// Transactions: every paid sale, one per line, for the dates picked. Totals by day, agent, router and package
// are on Revenue → Reports. Longer explanations sit behind the (i) buttons.

import { saleAmount } from "@/components/dashboard/shared/sale";
import { sym } from "@/components/dashboard/shared/currency";
import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { dayStartMinutes } from "@/components/dashboard/shared/revenueDay";
import { defaultPeriod, inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { fromPick, toPick } from "@/components/dashboard/agents/directory/RevenueFilter";
import { PeriodPicker } from "@/components/dashboard/routers/detail/PeriodPicker";
import { channelOf, isPaidSale, parsePrice, saleTimeMs, sellerOf } from "@/components/dashboard/revenue/sales";

type ChannelFilter = "All" | "Walk-in" | "Online";

const money = (v: number) => `${sym()} ${(Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const whenText = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-xl font-black text-ink">{value}</p>
      {note && <p className="text-[11px] text-muted">{note}</p>}
    </div>
  );
}

export default function TransactionsPage() {
  const { salesVouchers: vouchers, voucherBatches, packages, agents } = useDashboard();

  const [query, setQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("All");
  const [period, setPeriod] = useState<RevenuePeriod>(defaultPeriod);
  // "Now" moved back by the revenue day start (Revenue Settings), so 3:00 AM with a 6:00 AM start is still yesterday.
  const [today] = useState(() => Date.now() - dayStartMinutes() * 60000);
  const timeframe = periodLabel(period);

  const priceByPackage = Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)]));
  const agentById = new Map(agents.map((a) => [a.id, a]));
  const batchById = new Map(voucherBatches.map((b) => [b.id, b]));
  const amountOf = (v: (typeof vouchers)[number]) => saleAmount(v, priceByPackage);

  // Paid sales (walk-in or online; giveaways and free trials left out), dated by when the voucher was used.
  const allSales = vouchers
    .filter(isPaidSale)
    .map((v) => ({ v, when: saleTimeMs(v), amount: amountOf(v), channel: channelOf(v), seller: sellerOf(v, batchById) }))
    .sort((a, b) => b.when - a.when);
  const allTimeTotal = allSales.reduce((t, s) => t + s.amount, 0);

  const inDates = allSales.filter((s) => inPeriod(s.when, period));
  const sum = (list: typeof allSales) => list.reduce((t, s) => t + s.amount, 0);
  const total = sum(inDates);
  const walkin = inDates.filter((s) => s.channel === "Walk-in");
  const online = inDates.filter((s) => s.channel === "Online");

  const q = query.trim().toLowerCase();
  const rows = inDates.filter((s) => {
    if (channelFilter !== "All" && s.channel !== channelFilter) return false;
    if (!q) return true;
    return [s.v.code, s.v.redeemerPhone ?? "", agentById.get(s.seller)?.name ?? "", s.v.packageName].some((x) => x.toLowerCase().includes(q));
  });

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
          Transactions
          <InfoTip label="About transactions">
            Every paid sale, newest first: walk-in (sold by you or an agent, or used straight on the router) and online (Mobile Money). Giveaways
            and free trials are left out. A sale is dated by when the voucher was used. Totals by day, agent, router and package are on Revenue →
            Reports.
          </InfoTip>
        </h2>
        <div className="ml-auto flex flex-col items-end gap-2">
          <Link href="/dashboards/revenue/reports" className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">
            Sales report
          </Link>
          <PeriodPicker value={toPick(period, today)} onChange={(sel) => setPeriod(fromPick(sel, period, today))} nowMs={today} allowAll align="end" testId="transactions-period" />
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" data-testid="transactions-figures">
        <Figure label={`Total · ${timeframe}`} value={money(total)} note={`${inDates.length.toLocaleString()} sale${inDates.length === 1 ? "" : "s"}`} />
        <Figure label="Average sale" value={money(inDates.length ? total / inDates.length : 0)} />
        <Figure label="Walk-in" value={money(sum(walkin))} note={`${walkin.length.toLocaleString()} sale${walkin.length === 1 ? "" : "s"}`} />
        <Figure label="Online (Mobile Money)" value={money(sum(online))} note={`${online.length.toLocaleString()} sale${online.length === 1 ? "" : "s"}`} />
        <Figure label="All time" value={money(allTimeTotal)} note={`${allSales.length.toLocaleString()} sale${allSales.length === 1 ? "" : "s"}`} />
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
          {(["All", "Walk-in", "Online"] as ChannelFilter[]).map((channel) => (
            <button
              type="button"
              key={channel}
              onClick={() => setChannelFilter(channel)}
              className={`px-3 py-2.5 font-semibold transition ${channelFilter === channel ? "bg-soft text-ink" : "bg-surface text-muted hover:bg-soft"}`}
            >
              {channel}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-muted">
          {rows.length.toLocaleString()} of {inDates.length.toLocaleString()} · {timeframe}
        </span>
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm" data-testid="transactions-rows">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Date</th>
                <th className="px-5 py-3 font-semibold">Code</th>
                <th className="px-5 py-3 font-semibold">Customer</th>
                <th className="px-5 py-3 font-semibold">Package</th>
                <th className="px-5 py-3 font-semibold">Sold by</th>
                <th className="px-5 py-3 font-semibold">Channel</th>
                <th className="px-5 py-3 font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-faint">
                    {inDates.length === 0 ? "No sales in this period." : "No sales match this search."}
                  </td>
                </tr>
              )}
              {rows.map((s) => (
                <tr key={s.v.code} className="border-t border-line-soft">
                  <td className="whitespace-nowrap px-5 py-3 text-muted">{whenText(s.when)}</td>
                  <td className="px-5 py-3 font-mono font-semibold text-ink">{s.v.code}</td>
                  <td className="px-5 py-3 text-ink">{s.v.redeemerPhone ?? (s.channel === "Online" ? <span className="text-muted">Online buyer</span> : "—")}</td>
                  <td className="px-5 py-3 text-ink-2">{s.v.packageName}</td>
                  <td className="px-5 py-3 text-ink-2">{agentById.get(s.seller)?.name ?? "—"}</td>
                  <td className="px-5 py-3">
                    <span className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-ink-2">{s.channel}</span>
                  </td>
                  <td className="px-5 py-3 font-semibold text-ink">{money(s.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
