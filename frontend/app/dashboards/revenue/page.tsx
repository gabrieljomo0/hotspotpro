"use client";

import { saleAmount } from "@/components/dashboard/shared/sale";
import { sym } from "@/components/dashboard/shared/currency";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Router as RouterIcon, Globe, Store, Settings2 } from "lucide-react";
import { saveTable } from "@/lib/pdf";

import { usePortal } from "@/components/shared/portalView";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { defaultPeriod, inPeriod, periodFromQuery, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { isPaidSale, parsePrice, routerIpOf, saleTimeMs, sellerOf, sourceOfSale } from "@/components/dashboard/revenue/sales";
import { type AgentSale } from "@/components/agent-portal/salesData";
import { RevenueTrend } from "@/components/dashboard/revenue/RevenueTrend";
import { BatchesChart, PackagesChart, SalesChannelChart, SharedRevenuePeriod, VouchersChart } from "@/components/dashboard/revenue/PeriodCharts";
import { Fold } from "@/components/dashboard/revenue/Fold";
import { RevenueInsights } from "@/components/dashboard/revenue/RevenueInsights";
import { SoldVouchers } from "@/components/dashboard/revenue/SoldVouchers";
import { RevenueSettingsModal } from "@/components/dashboard/revenue/RevenueSettingsModal";
import { PackagePerformance } from "@/components/dashboard/revenue/PackagePerformance";
import { packagePerformance } from "@/components/dashboard/revenue/packageResults";
import { revenueDate, revenueDayStart, revenueMonthStart } from "@/components/dashboard/shared/revenueDay";


// Four tabs. Overview: the figures in one row and one chart box. Vouchers bought: each voucher behind the
// revenue. Packages: how well each package is doing. Breakdowns: every table, each opens when wanted, revenue day by day included.
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "vouchers", label: "Vouchers bought" },
  { id: "packages", label: "Packages" },
  { id: "breakdowns", label: "Breakdowns" },
] as const;
type TabId = (typeof TABS)[number]["id"];


export default function RevenueOverviewPage() {
  return (
    <Suspense fallback={null}>
      <RevenueOverview />
    </Suspense>
  );
}

function RevenueOverview() {
  // The dashboard's revenue card opens this page on its own dates, site, router or agent, at the vouchers.
  const linked = useSearchParams();
  const { salesVouchers: vouchers, voucherBatches, packages, agents, routers, commissionSettings, businessLocations, pppoeCustomers, revenueSettings } =
    useDashboard();
  // Which dates the Revenue Trend covers: today, a day, a month, a date range, …
  // The one date picker at the top: every chart, table and figure on this page follows it.
  const [period, setPeriod] = useState<RevenuePeriod>(() => periodFromQuery(linked) ?? { ...defaultPeriod(), kind: "month" });
  const [siteFilter, setSiteFilter] = useState(linked.get("site") ?? "All");
  const [routerFilter, setRouterFilter] = useState(linked.get("router") ?? "All");
  const [agentFilter, setAgentFilter] = useState(linked.get("agent") ?? "All");
  // An agent: the same page about their own sales; choosers only where there is something to choose.
  const portal = usePortal();
  const pickPlace = !portal || routers.length > 1;
  const pickAgents = !portal || agents.length > 1;
  const mayExport = !portal || portal.can("sales.export");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tab, setTab] = useState<TabId>(() => TABS.find((t) => t.id === linked.get("tab"))?.id ?? "overview");

  // Linked dropdowns: choosing a router also selects the site it belongs to,
  // and choosing an agent also selects the router and site they work on.
  function pickRouter(ip: string) {
    setRouterFilter(ip);
    setAgentFilter("All");
    const router = routers.find((r) => r.ip === ip);
    if (router?.siteId) setSiteFilter(router.siteId);
  }
  function pickAgent(id: string) {
    setAgentFilter(id);
    const agent = agents.find((a) => a.id === id);
    const router = agent?.routerIp ? routers.find((r) => r.ip === agent.routerIp) : undefined;
    if (router) {
      setRouterFilter(router.ip);
      if (router.siteId) setSiteFilter(router.siteId);
    }
  }

  const routersForFilter = siteFilter === "All" ? routers : routers.filter((r) => r.siteId === siteFilter);
  const agentsForFilter =
    routerFilter === "All"
      ? siteFilter === "All"
        ? agents
        : agents.filter((a) => routersForFilter.some((r) => r.ip === a.routerIp))
      : agents.filter((a) => a.routerIp === routerFilter);

  // Every downstream computation below reads from this scoped agent list
  // instead of the raw `agents`/`routers` from context, so picking a site,
  // router, or specific agent narrows the whole page consistently.
  const scopedAgents =
    agentFilter === "All" ? agentsForFilter : agentsForFilter.filter((a) => a.id === agentFilter);
  const scopedRouters = siteFilter === "All" ? routers : routers.filter((r) => r.siteId === siteFilter);
  const hasRevenueFilter = siteFilter !== "All" || routerFilter !== "All" || agentFilter !== "All";

  const priceByPackage = Object.fromEntries(packages.map((pkg) => [pkg.name, parsePrice(pkg.price)]));
  const batchById = new Map(voucherBatches.map((b) => [b.id, b]));
  const agentById = new Map(agents.map((a) => [a.id, a]));

  // The shared sales rules (components/dashboard/revenue/sales.ts), so this page, Router & Agent Revenue,
  // Transactions and Reports show the same totals: a sale is a used voucher that is not a giveaway or free trial,
  // sold by the agent it was pushed to, on one router (its batch's, else the seller's).
  const routerIpsInFilter = new Set((routerFilter !== "All" ? scopedRouters.filter((r) => r.ip === routerFilter) : scopedRouters).map((r) => r.ip));
  const inFilter = (v: (typeof vouchers)[number]) => {
    if (agentFilter !== "All" && sellerOf(v, batchById) !== agentFilter) return false;
    if (siteFilter === "All" && routerFilter === "All") return true;
    const ip = routerIpOf(v, batchById, agentById);
    return !!ip && routerIpsInFilter.has(ip);
  };
  const scopedVouchers = hasRevenueFilter ? vouchers.filter(inFilter) : vouchers;
  const soldVouchers = scopedVouchers.filter(isPaidSale);
  // Sold inside the chosen dates (the charts get every sale and pick their own bars from the dates).
  const soldInPeriod = soldVouchers.filter((v) => inPeriod(saleTimeMs(v), period));

  const agentSales: Array<{
    agent: (typeof agents)[number];
    totalGenerated: number;
    totalSold: number;
    revenue: number;
    commission: number;
  }> = scopedAgents.map((agent) => {
    const mine = soldInPeriod.filter((v) => sellerOf(v, batchById) === agent.id);
    const revenue = mine.reduce((sum, v) => sum + saleAmount(v, priceByPackage), 0);
    // Each agent's own rate (else the business rate), not on vouchers they bought from their wallet.
    const rate = agent.commissionRatePercent ?? commissionSettings.ratePercent;
    const commission = mine
      .filter((v) => sourceOfSale(v, batchById) !== "bought")
      .reduce((sum, v) => sum + (saleAmount(v, priceByPackage) * rate) / 100, 0);
    return {
      agent,
      totalGenerated: vouchers.filter((v) => sellerOf(v, batchById) === agent.id).length,
      totalSold: mine.length,
      revenue,
      commission,
    };
  });

  // An agent's own part: nothing on vouchers they bought from their wallet.
  const showCommission = !!portal && !portal.agent.isDefault && settingsOf(portal.agent).allowViewSalesCommission;
  const myCommission = agentSales.find((a) => a.agent.id === portal?.agent.id)?.commission ?? 0;

  // Revenue by source: sold by hand (voucher) or bought online on the login page.
  const revenueBySource = (() => {
    let directSale = 0;
    let onlinePurchase = 0;

    for (const voucher of soldInPeriod) {
      const amount = saleAmount(voucher, priceByPackage);
      if (voucher.saleType === "Online") {
        onlinePurchase += amount;
      } else {
        directSale += amount;
      }
    }

    return { directSale, onlinePurchase };
  })();

  const totalSourceRevenue =
    revenueBySource.directSale +
    revenueBySource.onlinePurchase || 1;

  const paidSales: AgentSale[] = soldVouchers.map((voucher) => ({
    voucher,
    seller: sellerOf(voucher, batchById),
    amount: saleAmount(voucher, priceByPackage),
    source: sourceOfSale(voucher, batchById),
  }));
  const scopedBatches = hasRevenueFilter
    ? voucherBatches.filter((b) => scopedVouchers.some((v) => v.batchId === b.id) || (agentFilter !== "All" ? b.agentId === agentFilter : b.routerIps.some((ip) => routerIpsInFilter.has(ip))))
    : voucherBatches;

  const periodSales = paidSales.filter((sale) => inPeriod(saleTimeMs(sale.voucher), period));
  const periodRevenue = periodSales.reduce((sum, sale) => sum + sale.amount, 0);

  // Revenue Settings: the monthly goal and the low revenue alert are about the whole business, whatever is picked.
  const earnedFrom = (from: number, to = Infinity) =>
    vouchers.filter((v) => isPaidSale(v) && saleTimeMs(v) >= from && saleTimeMs(v) < to).reduce((sum, v) => sum + saleAmount(v, priceByPackage), 0);
  const goal = revenueSettings.monthlyRevenueGoal;
  const earnedThisMonth = earnedFrom(revenueMonthStart());
  const goalPercent = goal > 0 ? Math.round((earnedThisMonth / goal) * 100) : 0;
  const lowBelow = revenueSettings.lowRevenueAlertEnabled ? revenueSettings.lowRevenueAlertThreshold : 0;
  const yesterdayStart = revenueDayStart(undefined, 1);
  const yesterday = earnedFrom(yesterdayStart, revenueDayStart());
  // Not before the first sale: a new business has no "low" days yet.
  const yesterdayLow = lowBelow > 0 && yesterday < lowBelow && vouchers.some((v) => isPaidSale(v) && saleTimeMs(v) < yesterdayStart);
  const todayKey = revenueDate(revenueDayStart()).toDateString();

  const dayInput = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // Which days the Revenue History lists (Day / Week / Month / Year / Custom / All time; this month to start).
  const [historyMinAmount, setHistoryMinAmount] = useState(0);
  const historyLabel = periodLabel(period);

  // One row per day that had sales inside the chosen dates and times.
  const historyByDay = new Map<string, { ms: number; revenue: number }>();
  for (const sale of paidSales) {
    const when = saleTimeMs(sale.voucher);
    if (!inPeriod(when, period)) continue;
    // Grouped by revenue day (Revenue Settings; 12 AM to 12 AM by default).
    const d = revenueDate(when);
    const key = dayInput(d);
    const row = historyByDay.get(key) ?? { ms: d.getTime(), revenue: 0 };
    row.revenue += sale.amount;
    historyByDay.set(key, row);
  }
  const filteredRevenueHistory = [...historyByDay.values()]
    .sort((x, y) => x.ms - y.ms)
    .map((row) => ({
      day: dayInput(new Date(row.ms)),
      date: new Date(row.ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      revenue: Math.round(row.revenue * 100) / 100,
      low: row.revenue < lowBelow && new Date(row.ms).toDateString() !== todayKey,
    }))
    .filter((day) => day.revenue >= historyMinAmount);

  function handleClearHistoryFilter() {
    setHistoryMinAmount(0);
  }


  function handleHistoryPdf() {
    saveTable("revenue-history", "Revenue history", [
      ["Date", `Revenue (${sym()})`, "Share of total"],
      ...filteredRevenueHistory.slice().reverse().map((day) => [day.date, day.revenue.toFixed(2), `${((day.revenue / (periodRevenue || 1)) * 100).toFixed(1)}%`]),
    ], [historyLabel, historyMinAmount > 0 && `Minimum ${sym()} ${historyMinAmount}`].filter(Boolean).join(" · "));
  }

  // What both parts of the insights (the chart box and the breakdown tables) work from.
  const insightProps = {
    sales: paidSales,
    pppoe: pppoeCustomers
      .filter((c) => (routerFilter !== "All" ? c.routerIp === routerFilter : siteFilter === "All" || scopedRouters.some((r) => r.ip === c.routerIp)))
      .filter(() => agentFilter === "All")
      .flatMap((c) => (c.payments ?? []).map((p) => ({ ms: p.atMs, amount: Number(p.amount) || 0, routerIp: c.routerIp }))),
    vouchers: scopedVouchers,
    batches: scopedBatches,
    routers: routerFilter !== "All" ? scopedRouters.filter((r) => r.ip === routerFilter) : scopedRouters,
    agents,
    period,
  };

  // Revenue scope filter — site, router, agent. Sits under the figures (Overview) or on top (Breakdowns).
  const scopeFilter = (pickPlace || pickAgents) && (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-4 shadow-[0_8px_24px_rgba(26,26,26,0.06)] print:hidden">
      <span className="w-full text-xs font-bold uppercase tracking-wide text-faint">Review revenue for</span>

      {pickPlace && <div className="flex items-center gap-1.5">
        <Store size={14} className="text-blue-500" />
        <select
          value={siteFilter}
          onChange={(event) => {
            setSiteFilter(event.target.value);
            setRouterFilter("All");
            setAgentFilter("All");
          }}
          className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink-2 outline-none focus:border-blue-400"
        >
          <option value="All">All sites</option>
          {businessLocations.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
      </div>}

      {pickPlace && <div className="flex items-center gap-1.5">
        <RouterIcon size={14} className="text-blue-500" />
        <select
          value={routerFilter}
          onChange={(event) => pickRouter(event.target.value)}
          className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink-2 outline-none focus:border-blue-400"
        >
          <option value="All">All routers</option>
          {routersForFilter.map((r) => (
            <option key={r.ip} value={r.ip}>
              {r.name.split(" (")[0]}
            </option>
          ))}
        </select>
      </div>}

      {pickAgents && <div className="flex items-center gap-1.5">
        <Globe size={14} className="text-blue-500" />
        <select
          value={agentFilter}
          onChange={(event) => pickAgent(event.target.value)}
          className="h-9 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink-2 outline-none focus:border-blue-400"
        >
          <option value="All">All agents</option>
          {agentsForFilter.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>}

      {hasRevenueFilter && (
        <button
          type="button"
          onClick={() => {
            setSiteFilter("All");
            setRouterFilter("All");
            setAgentFilter("All");
          }}
          className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-surface"
        >
          Clear
        </button>
      )}
    </div>
  );

  return (
    <section className="w-full">
      <div className="mb-1 flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
          Revenue Overview
        </h2>
        {!portal && <button
          type="button"
          data-testid="open-revenue-settings"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink-2 shadow-sm hover:bg-surface print:hidden"
        >
          <Settings2 size={15} />
          Revenue Settings
        </button>}
      </div>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        {scopeFilter ? "Pick the dates at the top right and the site, router or agent under the figures: every chart, table and figure follows them." : "Pick the dates at the top right: every chart, table and figure follows them."}
      </p>

      {/* The page's one date picker: top right, just above the Overview / Breakdowns tabs. */}
      <div className="mb-2 flex justify-end print:hidden" data-testid="revenue-period">
        <RevenuePeriodPicker period={period} onChange={setPeriod} testId="revenue-page-period" align="end" compact />
      </div>

      <nav role="tablist" aria-label="Revenue" className="mb-6 flex gap-1 border-b border-line print:hidden" data-testid="revenue-tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            data-testid={`revenue-tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`-mb-px flex-1 border-b-2 px-1 py-2.5 text-[13px] font-semibold transition sm:flex-none sm:px-4 sm:text-sm ${tab === t.id ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
      <>

      <div id="overview" className="mb-5 grid scroll-mt-20 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="revenue-figures">
        <button type="button" onClick={() => setTab("vouchers")} data-testid="revenue-open-vouchers" title="See the vouchers bought" className="rounded-2xl border border-line bg-surface p-5 text-left transition hover:border-focus">
          <p className="text-xs font-medium text-muted">Revenue · {periodLabel(period)}</p>
          <p className="mt-1 text-2xl font-bold text-ink" data-testid="revenue-total">
            {sym()} {periodRevenue.toLocaleString()}
          </p>
          {hasRevenueFilter && <p className="mt-0.5 text-xs font-semibold text-amber-700">For the site, router or agent picked below</p>}
        </button>
        <button type="button" onClick={() => setTab("vouchers")} title="See the vouchers bought" className="rounded-2xl border border-line bg-surface p-5 text-left transition hover:border-focus">
          <p className="text-xs font-medium text-muted">Vouchers sold · {periodLabel(period)}</p>
          <p className="mt-1 text-2xl font-bold text-ink">{soldInPeriod.length}</p>
        </button>
        <div className="rounded-2xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-muted">Average sale</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {sym()} {(soldInPeriod.length ? Math.round((periodRevenue / soldInPeriod.length) * 100) / 100 : 0).toLocaleString()}
          </p>
        </div>
        {portal && showCommission && (
          <div className="rounded-2xl border border-line bg-surface p-5">
            <p className="text-xs font-medium text-muted">Your commission ({portal.agent.commissionRatePercent ?? 0}%)</p>
            <p className="mt-1 text-2xl font-bold text-ink" data-testid="sales-commission">{sym()} {(Math.round(myCommission * 100) / 100).toLocaleString()}</p>
          </div>
        )}
        {pickAgents && <div className="rounded-2xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-muted">Agents earning revenue</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {agentSales.filter((a) => a.revenue > 0).length} / {hasRevenueFilter ? scopedAgents.length : agents.length}
          </p>
        </div>}
      </div>

      {!portal && (goal > 0 || yesterdayLow) && (
        <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl border border-line bg-surface p-5 print:hidden" data-testid="revenue-goal">
          {goal > 0 && (
            <div className="min-w-[240px] flex-1">
              <p className="text-sm text-ink-2">
                Goal this month: <strong className="text-ink">{sym()} {earnedThisMonth.toLocaleString()}</strong> of {sym()} {goal.toLocaleString()} ({goalPercent}%)
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-soft" role="progressbar" aria-label="Goal this month" aria-valuenow={Math.min(100, goalPercent)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, goalPercent)}%` }} />
              </div>
            </div>
          )}
          {yesterdayLow && (
            <p className="text-sm font-semibold text-amber-800" data-testid="low-revenue-alert">
              Low revenue yesterday: {sym()} {yesterday.toLocaleString()}, below your {sym()} {lowBelow.toLocaleString()}.
            </p>
          )}
        </div>
      )}

      {scopeFilter}

      {/* At a glance: revenue and data usage charts, then breakdowns by package, batch and router */}
      <SharedRevenuePeriod.Provider value={period}>
      <RevenueInsights
        part="charts"
        moreCharts={[
          { id: "trend", label: "Trend", node: <RevenueTrend sales={paidSales} period={period} agentName={(id) => agents.find((a) => a.id === id)?.name ?? "Admin"} /> },
          { id: "channel", label: "Online vs walk-in", node: <SalesChannelChart sales={paidSales} /> },
          { id: "packages", label: "Packages", node: <PackagesChart sales={paidSales} /> },
          { id: "batches", label: "Batches", node: <BatchesChart sales={paidSales} batches={scopedBatches} /> },
          { id: "vouchers", label: "Vouchers", node: <VouchersChart vouchers={scopedVouchers} /> },
        ]}
        {...insightProps}
      />
      </SharedRevenuePeriod.Provider>
      </>
      )}

      {tab === "vouchers" && (
        <>
          {scopeFilter}
          <SoldVouchers key={JSON.stringify(period)} sales={periodSales} label={periodLabel(period)} />
        </>
      )}

      {tab === "packages" && (
        <>
          {scopeFilter}
          <PackagePerformance rows={packagePerformance({ packages, vouchers: scopedVouchers, sales: paidSales, period, filtered: hasRevenueFilter })} label={historyLabel} />
        </>
      )}

      {tab === "breakdowns" && (
      <div className="space-y-3">
      {scopeFilter}
      <RevenueInsights part="breakdowns" {...insightProps} />
            {pickAgents && <Fold testId="sales-by-agent" title="Sales by agent" subtitle="Vouchers generated, sold, revenue, and the router each agent works from." count={agentSales.length}>
        <div className="overflow-x-auto bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Agent</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold">Router</th>
                <th className="px-5 py-3 font-semibold">Generated</th>
                <th className="px-5 py-3 font-semibold">Sold</th>
                <th className="px-5 py-3 font-semibold">Revenue</th>
                {commissionSettings.enabled && (
                  <th className="px-5 py-3 font-semibold">
                    Expected Commission
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {agentSales.map(({ agent, totalGenerated, totalSold, revenue, commission }) => {
                const router = routers.find((r) => r.ip === agent.routerIp);

                return (
                  <tr key={agent.id} className="border-t border-line-soft">
                    <td className="px-5 py-3 font-semibold text-ink">
                      {agent.name}
                    </td>
                    <td className="px-5 py-3 text-muted">{agent.role}</td>
                    <td className="px-5 py-3 text-ink-2">
                      {router ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-700">
                          <RouterIcon size={12} />
                          {router.name.split(" (")[0]}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-5 py-3 text-ink-2">{totalGenerated}</td>
                    <td className="px-5 py-3 text-ink-2">{totalSold}</td>
                    <td className="px-5 py-3 font-semibold text-ink">
                      {sym()} {revenue.toLocaleString()}
                    </td>
                    {commissionSettings.enabled && (
                      <td className="px-5 py-3 font-semibold text-emerald-600">
                        {sym()} {commission.toLocaleString()}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Fold>}

      <Fold testId="revenue-history" title="Revenue by day" subtitle={`Each day's revenue · total ${sym()} ${periodRevenue.toLocaleString()}`} count={filteredRevenueHistory.length}>
        <div className="flex flex-wrap items-end gap-3 border-b border-blue-200 bg-surface px-5 py-4 print:hidden">

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted">
              Minimum revenue ({sym()})
            </span>
            <input
              type="number"
              min={0}
              value={historyMinAmount}
              onChange={(event) =>
                setHistoryMinAmount(Number(event.target.value) || 0)
              }
              className="h-10 w-36 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
            />
          </label>

          <button
            type="button"
            onClick={handleClearHistoryFilter}
            className="h-10 rounded-lg border border-line bg-surface px-4 text-sm font-semibold text-ink-2 hover:bg-surface"
          >
            Clear minimum
          </button>

          {mayExport && <button
            type="button"
            onClick={handleHistoryPdf}
            className="ml-auto h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            Download PDF
          </button>}
        </div>

        <div className="overflow-x-auto bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Date</th>
                <th className="px-5 py-3 font-semibold">Revenue</th>
                <th className="px-5 py-3 font-semibold">Share of Total</th>
              </tr>
            </thead>
            <tbody>
              {filteredRevenueHistory.length === 0 && (
                <tr>
                  <td
                    colSpan={3}
                    className="px-5 py-8 text-center text-sm text-faint"
                  >
                    No revenue entries match this filter.
                  </td>
                </tr>
              )}
              {filteredRevenueHistory
                .slice()
                .reverse()
                .map((day) => (
                  <tr key={day.date} className="border-t border-line-soft">
                    <td className="px-5 py-3 font-semibold text-ink">
                      <button type="button" title="See the vouchers bought on this day" onClick={() => { setPeriod({ ...defaultPeriod(), kind: "day", day: day.day }); setTab("vouchers"); }} className="font-semibold hover:underline">{day.date}</button>
                    </td>
                    <td className="px-5 py-3 text-ink-2">
                      {sym()} {day.revenue.toLocaleString()}
                      {!portal && day.low && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800" data-testid="low-day">Low</span>}
                    </td>
                    <td className="px-5 py-3 text-muted">
                      {((day.revenue / (periodRevenue || 1)) * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Fold>

      <Fold testId="revenue-by-source" title="Revenue by source" subtitle="Where sold-voucher revenue came from.">
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="rounded-xl bg-surface p-4">
            <div className="flex items-center gap-2 text-muted">
              <Store size={15} />
              <p className="text-xs">Direct Sale (Voucher)</p>
            </div>
            <p className="mt-2 text-xl font-black text-ink">
              {sym()} {revenueBySource.directSale.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-faint">
              {Math.round((revenueBySource.directSale / totalSourceRevenue) * 100)}
              % of sold revenue
            </p>
          </div>
          <div className="rounded-xl bg-surface p-4">
            <div className="flex items-center gap-2 text-muted">
              <Globe size={15} />
              <p className="text-xs">Online Purchase</p>
            </div>
            <p className="mt-2 text-xl font-black text-ink">
              {sym()} {revenueBySource.onlinePurchase.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-faint">
              {Math.round(
                (revenueBySource.onlinePurchase / totalSourceRevenue) * 100,
              )}
              % of sold revenue
            </p>
          </div>
        </div>
      </Fold>
      </div>
      )}

      {settingsOpen && <RevenueSettingsModal onClose={() => setSettingsOpen(false)} />}
    </section>
  );
}
