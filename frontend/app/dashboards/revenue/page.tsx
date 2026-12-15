"use client";

import { sym } from "@/components/dashboard/shared/currency";
import { useState } from "react";
import Link from "next/link";
import { Router as RouterIcon, Globe, Store, Settings2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { defaultPeriod, inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { isPaidSale, parsePrice, routerIpOf, saleTimeMs, sellerOf, sourceOfSale } from "@/components/dashboard/revenue/sales";
import { type AgentSale } from "@/components/agent-portal/salesData";
import { RevenueTrend } from "@/components/dashboard/revenue/RevenueTrend";
import { BatchesChart, PackagesChart, SalesChannelChart, SharedRevenuePeriod, VouchersChart } from "@/components/dashboard/revenue/PeriodCharts";
import { RevenueInsights } from "@/components/dashboard/revenue/RevenueInsights";
import { RevenueSettingsModal } from "@/components/dashboard/revenue/RevenueSettingsModal";


// Two tabs. Overview: the figures and one chart box. Breakdowns: by package, batch and router (PPPoE included).
// Day by day, by agent and agent commission are on Revenue → Reports; every single sale is on Transactions.
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "breakdowns", label: "Breakdowns" },
] as const;
type TabId = (typeof TABS)[number]["id"];


export default function RevenueOverviewPage() {
  const { vouchers, voucherBatches, packages, agents, routers, businessLocations, pppoeCustomers } = useDashboard();
  // Which dates the Revenue Trend covers: today, a day, a month, a date range, …
  // The one date picker at the top: every chart, table and figure on this page follows it.
  const [period, setPeriod] = useState<RevenuePeriod>({ ...defaultPeriod(), kind: "month" });
  const [siteFilter, setSiteFilter] = useState("All");
  const [routerFilter, setRouterFilter] = useState("All");
  const [agentFilter, setAgentFilter] = useState("All");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tab, setTab] = useState<TabId>("overview");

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
  // Transactions and Reports all show the same totals. A voucher is in the filter by the router it belongs to
  // and the agent who sold it.
  const routerIpsInFilter = new Set((routerFilter !== "All" ? scopedRouters.filter((r) => r.ip === routerFilter) : scopedRouters).map((r) => r.ip));
  const inFilter = (v: (typeof vouchers)[number]) => {
    if (agentFilter !== "All" && sellerOf(v, batchById) !== agentFilter) return false;
    if (siteFilter === "All" && routerFilter === "All") return true;
    const ip = routerIpOf(v, batchById, agentById);
    return !!ip && routerIpsInFilter.has(ip);
  };
  const scopedVouchers = hasRevenueFilter ? vouchers.filter(inFilter) : vouchers;
  const scopedBatches = hasRevenueFilter
    ? voucherBatches.filter((b) => scopedVouchers.some((v) => v.batchId === b.id) || (agentFilter !== "All" ? b.agentId === agentFilter : b.routerIps.some((ip) => routerIpsInFilter.has(ip))))
    : voucherBatches;

  // Paid sales (giveaways and free trials left out). The charts get every date and pick their own bars.
  const paidSales: AgentSale[] = scopedVouchers
    .filter(isPaidSale)
    .map((voucher) => ({ voucher, seller: sellerOf(voucher, batchById), amount: priceByPackage[voucher.packageName] ?? 0, source: sourceOfSale(voucher, batchById) }));
  const salesInPeriod = paidSales.filter((sale) => inPeriod(saleTimeMs(sale.voucher), period));
  const periodRevenue = salesInPeriod.reduce((sum, sale) => sum + sale.amount, 0);
  const fieldAgents = scopedAgents.filter((a) => !a.isDefault);
  const agentsWithSales = fieldAgents.filter((a) => salesInPeriod.some((s) => s.seller === a.id)).length;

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

  return (
    <section className="w-full">
      <div className="mb-1 flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
          Revenue Overview
        </h2>
        <button
          type="button"
          data-testid="open-revenue-settings"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink-2 shadow-sm hover:bg-surface print:hidden"
        >
          <Settings2 size={15} />
          Revenue Settings
        </button>
      </div>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        Pick the dates, site, router or agent once at the top: every chart, table and figure below follows it.
      </p>

      {/* Revenue scope filter — site, router, agent */}
      <div className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-4 shadow-[0_8px_24px_rgba(26,26,26,0.06)] print:hidden">
        <span className="w-full text-xs font-bold uppercase tracking-wide text-faint">Review revenue for</span>

        <div data-testid="revenue-period">
          <RevenuePeriodPicker period={period} onChange={setPeriod} testId="revenue-page-period" compact />
        </div>

        <div className="flex items-center gap-1.5">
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
        </div>

        <div className="flex items-center gap-1.5">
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
        </div>

        <div className="flex items-center gap-1.5">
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
        </div>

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

      <nav role="tablist" aria-label="Revenue" className="mb-6 flex gap-1 border-b border-line print:hidden" data-testid="revenue-tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            data-testid={`revenue-tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition ${tab === t.id ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
      <>

      <div id="overview" className="mb-5 grid scroll-mt-20 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-blue-200 bg-surface p-5">
          <p className="text-xs font-medium text-muted">Revenue · {periodLabel(period)}</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {sym()} {periodRevenue.toLocaleString()}
          </p>
          {hasRevenueFilter && <p className="mt-0.5 text-xs text-muted">For the site, router or agent picked above</p>}
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-surface p-5">
          <p className="text-xs font-medium text-muted">
            Vouchers sold · {periodLabel(period)}
          </p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {salesInPeriod.length}
          </p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-surface p-5">
          <p className="text-xs font-medium text-muted">
            Agents with sales
          </p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {agentsWithSales} / {fieldAgents.length}
          </p>
        </div>
      </div>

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

      {tab === "breakdowns" && (
      <div className="space-y-3">
      <RevenueInsights part="breakdowns" {...insightProps} />
      <p className="text-xs text-muted">
        By agent, agent commission and day by day are on{" "}
        <Link href="/dashboards/revenue/reports" className="font-semibold text-ink underline-offset-2 hover:underline">
          Revenue → Reports
        </Link>
        ; every single sale is on{" "}
        <Link href="/dashboards/transactions" className="font-semibold text-ink underline-offset-2 hover:underline">
          Transactions
        </Link>
        .
      </p>
      </div>
      )}

      {settingsOpen && <RevenueSettingsModal onClose={() => setSettingsOpen(false)} />}
    </section>
  );
}
