"use client";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";

import { sym } from "@/components/dashboard/shared/currency";
import { use, useState } from "react";
import { Download, Search } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { getAgentSales } from "@/components/agent-portal/salesData";
import { RevenueTrend } from "@/components/dashboard/revenue/RevenueTrend";
import { BatchesChart, PackagesChart, SalesChannelChart, SharedRevenuePeriod, VouchersChart } from "@/components/dashboard/revenue/PeriodCharts";
import { RevenueInsights } from "@/components/dashboard/revenue/RevenueInsights";
import { Fold } from "@/components/dashboard/revenue/Fold";
import { revenueDate } from "@/components/dashboard/shared/revenueDay";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import {
  defaultPeriod,
  inPeriod,
  periodError,
  periodLabel,
  type RevenuePeriod,
} from "@/components/dashboard/agents/directory/revenuePeriod";

function money(value: number) {
  return value.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function formatWhen(ms: number) {
  return new Date(ms).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AgentSalesPage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = use(params);
  const { vouchers, voucherBatches, packages, agents, routers } = useDashboard();
  const showCodes = useShowVoucherCodes();
  const [period, setPeriod] = useState<RevenuePeriod>({ ...defaultPeriod(), kind: "month" });
  const [query, setQuery] = useState("");
  const [packageFilter, setPackageFilter] = useState("All");
  const [saleTypeFilter, setSaleTypeFilter] = useState("All");
  // Like the business Revenue Overview: figures and charts first, the list of sales on its own tab.
  const [tab, setTab] = useState<"overview" | "breakdowns" | "list">("overview");

  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="sales.viewOwn"
      featureLabel="Sales"
      render={(agent) => {
        // Everything on this page is driven by what the admin has allowed.
        const canViewTeam = agent.permissions["sales.viewTeam"] === "Allowed";
        const canExport = agent.permissions["sales.export"] === "Allowed";
        const canSeePayment = agent.permissions["transactions.viewStatus"] === "Allowed";
        const canSeeHistory = agent.permissions["transactions.viewHistory"] === "Allowed";
        const showCommission = settingsOf(agent).allowViewSalesCommission;
        const rate = agent.commissionRatePercent ?? 0;

        const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? "—";
        const allSales = getAgentSales(agent, agents, vouchers, voucherBatches, packages)
          .map((sale) => ({ ...sale, when: saleTimeMs(sale.voucher) }))
          .sort((x, y) => y.when - x.when);

        const error = periodError(period);
        const q = query.trim().toLowerCase();
        // Online = bought on the portal; walk-in = every sale made in person (cash, mobile money, counter).
        const typeMatches = (saleType: string) =>
          saleTypeFilter === "All" || (saleTypeFilter === "Online" ? saleType === "Online" : saleType !== "Online");
        // Package and sale type narrow everything; the charts pick their own bars from the dates.
        const chartSales = allSales.filter(({ voucher: v }) => (packageFilter === "All" || v.packageName === packageFilter) && typeMatches(v.saleType));
        const sales = chartSales.filter(({ voucher: v, when }) => {
          if (!inPeriod(when, period)) return false;
          if (!q) return true;
          return (
            v.code.toLowerCase().includes(q) ||
            v.packageName.toLowerCase().includes(q) ||
            (v.redeemerPhone ?? "").toLowerCase().includes(q)
          );
        });

        const packageNames = Array.from(new Set(allSales.map((s) => s.voucher.packageName)));
        const myBatches = voucherBatches.filter((b) => b.agentId === agent.id || b.assignedAgentIds.includes(agent.id));
        const soldCodes = new Set(allSales.map((s) => s.voucher.code));
        const myVouchers = vouchers.filter((v) => v.agentId === agent.id || soldCodes.has(v.code));
        const myRouters = routers.filter((rt) => rt.ip === agent.routerIp);
        const totalRevenue = sales.reduce((sum, s) => sum + s.amount, 0);
        const walkIn = sales.filter((x) => x.voucher.saleType !== "Online");
        const online = sales.filter((x) => x.voucher.saleType === "Online");
        const allTime = allSales.reduce((sum, x) => sum + x.amount, 0);
        // Revenue by day (newest first), counted by the business's revenue day like the admin page.
        const byDay = new Map<number, { day: Date; count: number; amount: number }>();
        for (const x of sales) {
          const day = revenueDate(x.when);
          const row = byDay.get(day.getTime()) ?? { day, count: 0, amount: 0 };
          row.count += 1;
          row.amount += x.amount;
          byDay.set(day.getTime(), row);
        }
        const days = [...byDay.values()].sort((a, b) => b.day.getTime() - a.day.getTime());
        const commission = (totalRevenue * rate) / 100;

        // Which columns exist depends on the permissions above.
        const columns: string[] = ["Voucher Code", "Package"];
        if (canSeeHistory) columns.push("Sold To");
        if (canViewTeam) columns.push("Sold By");
        columns.push("Sale Type", "Amount");
        if (showCommission) columns.push("Commission");
        if (canSeePayment) columns.push("Payment");
        columns.push("Date");

        function handleExport() {
          downloadCsv(`sales-${agent.id}.csv`, [
            columns.map((c) => (c === "Amount" ? `Amount (${sym()})` : c === "Commission" ? `Commission (${sym()})` : c)),
            ...sales.map(({ voucher: v, seller, when, amount }) =>
              columns.map((c) => {
                switch (c) {
                  case "Voucher Code":
                    return v.code;
                  case "Package":
                    return v.packageName;
                  case "Sold To":
                    return v.redeemerPhone ?? "";
                  case "Sold By":
                    return agentName(seller);
                  case "Sale Type":
                    return v.saleType;
                  case "Amount":
                    return String(amount);
                  case "Commission":
                    return String(Math.round(((amount * rate) / 100) * 100) / 100);
                  case "Payment":
                    return "Paid";
                  default:
                    return formatWhen(when);
                }
              }),
            ),
          ]);
        }

        return (
          <section>
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
                  Sales &amp; Revenue
                </h1>
                <p className="mt-2 text-sm text-muted md:text-base">
                  {canViewTeam ? "Every voucher your team sold." : "Every voucher you sold."} Pick the dates once at the top.
                </p>
              </div>
              {canExport && (
                <button
                  type="button"
                  data-testid="sales-export"
                  onClick={handleExport}
                  disabled={sales.length === 0}
                  className="inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold text-ink hover:bg-line disabled:opacity-50"
                >
                  <Download size={16} />
                  Export CSV
                </button>
              )}
            </div>

            {/* One bar at the top, like the business Revenue page: every figure, chart and row below follows it. */}
            <div data-testid="sales-filters" className="mb-5 rounded-2xl border border-line bg-surface p-4 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
              {/* The dates sit in the top right corner; packages, online / walk-in and search line up on the left, under the label. */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Review sales for</p>
                <div className="flex flex-wrap items-center gap-2">
                <select
                  data-testid="sales-package"
                  value={packageFilter}
                  onChange={(event) => setPackageFilter(event.target.value)}
                  className="h-9 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                >
                  <option value="All">All packages</option>
                  {packageNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <select
                  data-testid="sales-saletype"
                  value={saleTypeFilter}
                  onChange={(event) => setSaleTypeFilter(event.target.value)}
                  className="h-9 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                >
                  <option value="All">Online and walk-in</option>
                  <option value="Online">Online only</option>
                  <option value="Walk-in">Walk-in only</option>
                </select>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                  <input
                    data-testid="sales-search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={canSeeHistory ? "Search code, package or phone" : "Search code or package"}
                    className="h-9 w-56 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
                  />
                </div>
                {(packageFilter !== "All" || saleTypeFilter !== "All" || query) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPackageFilter("All");
                      setSaleTypeFilter("All");
                      setQuery("");
                    }}
                    className="h-9 rounded-lg border border-line px-3 text-xs font-semibold text-muted hover:bg-soft"
                  >
                    Clear
                  </button>
                )}
                </div>
                </div>
                <div className="lg:ml-auto">
                  <RevenuePeriodPicker period={period} onChange={(next) => setPeriod({ ...next, timeFrom: "", timeTo: "" })} testId="sales-period" />
                </div>
              </div>
            </div>

            <nav role="tablist" aria-label="Sales" className="mb-5 flex gap-1 border-b border-line" data-testid="sales-tabs">
              {([
                ["overview", "Overview"],
                ["breakdowns", "Breakdowns"],
                ["list", `Transactions (${error ? 0 : sales.length})`],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  data-testid={`sales-tab-${id}`}
                  onClick={() => setTab(id)}
                  className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition ${tab === id ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"}`}
                >
                  {label}
                </button>
              ))}
            </nav>

            {tab === "overview" && (
              <>
                <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: `Revenue · ${periodLabel(period)}`, value: `${sym()} ${money(error ? 0 : totalRevenue)}`, testId: "sales-total" },
                    { label: `Vouchers sold · ${periodLabel(period)}`, value: String(error ? 0 : sales.length), testId: "sales-count" },
                    { label: "Average sale", value: `${sym()} ${money(error || !sales.length ? 0 : totalRevenue / sales.length)}`, testId: "sales-average" },
                    ...(showCommission ? [{ label: `Commission (${rate}%)`, value: `${sym()} ${money(error ? 0 : commission)}`, testId: "sales-commission" }] : []),
                  ].map((c) => (
                    <div key={c.testId} className="rounded-2xl border border-line bg-surface p-5">
                      <p className="text-xs font-medium text-muted">{c.label}</p>
                      <p data-testid={c.testId} className="mt-1 text-2xl font-bold text-ink">
                        {c.value}
                      </p>
                    </div>
                  ))}
                </div>
                {error ? (
                  <p className="rounded-2xl border border-line bg-surface px-5 py-10 text-center text-sm text-faint">{error}</p>
                ) : (
                  <SharedRevenuePeriod.Provider value={period}>
                    <RevenueInsights
                      part="charts"
                      sales={chartSales}
                      pppoe={[]}
                      vouchers={myVouchers}
                      batches={myBatches}
                      routers={myRouters}
                      agents={[agent]}
                      period={period}
                      moreCharts={[
                        { id: "trend", label: "Trend", node: <RevenueTrend sales={chartSales} period={period} agentName={agentName} /> },
                        { id: "channel", label: "Online vs walk-in", node: <SalesChannelChart sales={chartSales} /> },
                        { id: "packages", label: "Packages", node: <PackagesChart sales={chartSales} /> },
                        { id: "batches", label: "Batches", node: <BatchesChart sales={chartSales} batches={myBatches} /> },
                        { id: "vouchers", label: "Vouchers", node: <VouchersChart vouchers={myVouchers} /> },
                      ]}
                    />
                  </SharedRevenuePeriod.Provider>
                )}
              </>
            )}

            {/* As on the admin Revenue Overview: revenue day by day and by package, batch and router. */}
            {tab === "breakdowns" &&
              (error ? (
                <p className="rounded-2xl border border-line bg-surface px-5 py-10 text-center text-sm text-faint">{error}</p>
              ) : (
                <div className="space-y-3" data-testid="sales-breakdowns">
                  <SharedRevenuePeriod.Provider value={period}>
                    <RevenueInsights
                      part="breakdowns"
                      sales={chartSales}
                      pppoe={[]}
                      vouchers={myVouchers}
                      batches={myBatches}
                      routers={myRouters}
                      agents={[agent]}
                      period={period}
                    />
                  </SharedRevenuePeriod.Provider>
                  <Fold testId="sales-by-day" title="Revenue by day" subtitle={`Each day's revenue · total ${sym()} ${money(totalRevenue)}`} count={days.length}>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="text-xs text-muted">
                          <tr>
                            <th className="px-5 py-3 font-semibold">Day</th>
                            <th className="px-5 py-3 font-semibold">Vouchers sold</th>
                            <th className="px-5 py-3 font-semibold">Revenue</th>
                            {showCommission && <th className="px-5 py-3 font-semibold">Commission</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {days.map((d) => (
                            <tr key={d.day.getTime()} className="border-t border-line-soft">
                              <td className="px-5 py-3 text-ink">{d.day.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}</td>
                              <td className="px-5 py-3 text-ink-2">{d.count}</td>
                              <td className="px-5 py-3 font-semibold text-ink">{sym()} {money(d.amount)}</td>
                              {showCommission && <td className="px-5 py-3 text-ink-2">{sym()} {money((d.amount * rate) / 100)}</td>}
                            </tr>
                          ))}
                          {days.length === 0 && (
                            <tr>
                              <td colSpan={4} className="px-5 py-8 text-center text-faint">No sales in this period.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </Fold>
                  <Fold testId="sales-by-source" title="Revenue by source" subtitle="Walk-in sales against online (Mobile Money) sales.">
                    <div className="space-y-4 px-5 py-4">
                      {[
                        { label: "Walk-in", list: walkIn },
                        { label: "Online (Mobile Money)", list: online },
                      ].map(({ label, list }) => {
                        const amount = list.reduce((t, x) => t + x.amount, 0);
                        const share = totalRevenue ? Math.round((amount / totalRevenue) * 100) : 0;
                        return (
                          <div key={label}>
                            <div className="mb-1 flex items-center justify-between text-sm">
                              <span className="font-semibold text-ink">{label}</span>
                              <span className="text-ink-2">
                                {sym()} {money(amount)} · {list.length} sale{list.length === 1 ? "" : "s"} · {share}%
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-soft">
                              <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Fold>
                </div>
              ))}

            {/* Like the admin Transactions page: totals by channel, then every paid sale, newest first. */}
            {tab === "list" && (
            <>
            <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" data-testid="sales-transaction-figures">
              {[
                { label: `Total · ${periodLabel(period)}`, value: totalRevenue, count: sales.length },
                { label: "Average sale", value: sales.length ? totalRevenue / sales.length : 0, count: null },
                { label: "Walk-in", value: walkIn.reduce((t, x) => t + x.amount, 0), count: walkIn.length },
                { label: "Online (Mobile Money)", value: online.reduce((t, x) => t + x.amount, 0), count: online.length },
                { label: "All time", value: allTime, count: allSales.length },
              ].map((f) => (
                <div key={f.label} className="rounded-2xl border border-line bg-surface px-4 py-3">
                  <p className="truncate text-xs text-muted">{f.label}</p>
                  <p className="mt-1 text-xl font-bold text-ink">
                    {sym()} {money(error ? 0 : f.value)}
                  </p>
                  {f.count !== null && (
                    <p className="text-[11px] text-faint">
                      {(error ? 0 : f.count).toLocaleString()} sale{f.count === 1 ? "" : "s"}
                    </p>
                  )}
                </div>
              ))}
            </div>
            <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-soft-2 text-xs text-muted">
                    <tr>
                      {columns.map((c) => (
                        <th key={c} className="px-4 py-3">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody data-testid="sales-rows" className="divide-y divide-line-soft">
                    {(error ? [] : sales).map(({ voucher: v, seller, when, amount }) => (
                      <tr key={v.code} className="hover:bg-soft-2">
                        <td className="px-4 py-3 font-mono text-xs text-ink">{showCodes ? v.code : maskCode(v.code)}</td>
                        <td className="px-4 py-3">{v.packageName}</td>
                        {canSeeHistory && <td className="px-4 py-3">{v.redeemerPhone ?? "—"}</td>}
                        {canViewTeam && <td className="px-4 py-3">{agentName(seller)}</td>}
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            {v.saleType}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-ink">
                          {sym()} {money(amount)}
                        </td>
                        {showCommission && (
                          <td className="px-4 py-3 text-ink-2">
                            {sym()} {money((amount * rate) / 100)}
                          </td>
                        )}
                        {canSeePayment && (
                          <td className="px-4 py-3">
                            <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-semibold text-ink">
                              Paid
                            </span>
                          </td>
                        )}
                        <td className="px-4 py-3 text-muted">{formatWhen(when)}</td>
                      </tr>
                    ))}
                    {(error || sales.length === 0) && (
                      <tr>
                        <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-faint">
                          {error
                            ? error
                            : allSales.length === 0
                              ? "No sales recorded yet."
                              : "No sales match these filters."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>
            </>
            )}
          </section>
        );
      }}
    />
  );
}
