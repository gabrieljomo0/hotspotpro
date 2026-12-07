"use client";

import { sym } from "@/components/dashboard/shared/currency";
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Router as RouterIcon, Gift, Globe, Store } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { revenueData } from "@/components/dashboard/data/dashboard-data";
import { BackLink } from "@/components/dashboard/shared/BackLink";

const STATUS_COLORS: Record<string, string> = {
  Available: "var(--hp-chart)",
  Used: "var(--hp-faint)",
  Expired: "var(--hp-chart)",
};

type RevenueTimeframe = "Today" | "Daily" | "Monthly" | "Yearly";

const HOUR_LABELS = Array.from({ length: 24 }, (_, hour) => {
  const period = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}${period}`;
});
const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const YEAR_LABELS = ["2022", "2023", "2024", "2025", "2026"];

const NAV_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "revenue-trend", label: "Revenue Trend" },
  { id: "sales-by-agent", label: "Sales by Agent" },
  { id: "revenue-by-router", label: "Revenue by Router" },
  { id: "revenue-by-source", label: "Revenue by Source" },
  { id: "revenue-history", label: "Revenue History" },
];

function seededValue(seed: number, min: number, max: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  const frac = x - Math.floor(x);
  return Math.round(min + frac * (max - min));
}

function parsePrice(price: string) {
  const numeric = Number(price.replace(/[^0-9.]/g, ""));
  return Number.isFinite(numeric) ? numeric : 0;
}

export default function AnalyticsOverviewPage() {
  const { vouchers, packages, users, agents, routers, commissionSettings } =
    useDashboard();
  const [revenueTimeframe, setRevenueTimeframe] =
    useState<RevenueTimeframe>("Daily");

  const voucherStatusData = ["Available", "Used", "Expired"].map((status) => ({
    name: status,
    value: vouchers.filter((v) => v.status === status).length,
  }));

  const packagePopularity = packages.map((pkg) => ({
    name: pkg.name,
    customers: pkg.customers,
  }));

  const priceByPackage = Object.fromEntries(
    packages.map((pkg) => [pkg.name, parsePrice(pkg.price)]),
  );

  const agentSales: Array<{
    agent: (typeof agents)[number];
    totalGenerated: number;
    totalSold: number;
    revenue: number;
  }> = agents.map((agent) => {
    const agentVouchers = vouchers.filter((v) => v.agentId === agent.id);
    const soldVouchers = agentVouchers.filter((v) => v.status === "Used");
    const revenue = soldVouchers.reduce(
      (sum, voucher) => sum + (priceByPackage[voucher.packageName] ?? 0),
      0,
    );

    return {
      agent,
      totalGenerated: agentVouchers.length,
      totalSold: soldVouchers.length,
      revenue,
    };
  });

  // Roll up agent revenue by the router they're assigned to
  const revenueByRouter: Array<{
    router: (typeof routers)[number];
    agentCount: number;
    agentNames: string[];
    totalRevenue: number;
  }> = routers.map((router) => {
    const routerAgents = agentSales.filter(
      (entry) => entry.agent.routerIp === router.ip,
    );
    const totalRevenue = routerAgents.reduce(
      (sum, entry) => sum + entry.revenue,
      0,
    );

    return {
      router,
      agentCount: routerAgents.length,
      agentNames: routerAgents.map((entry) => entry.agent.name),
      totalRevenue,
    };
  });

  // Revenue by source: Direct Sale (voucher bought in person), Online
  // Purchase, or a recurring Package plan.
  const soldVouchers = vouchers.filter((v) => v.status === "Used");
  const revenueBySource = useMemo(() => {
    let directSale = 0;
    let onlinePurchase = 0;
    let packageSales = 0;

    for (const voucher of soldVouchers) {
      const amount = priceByPackage[voucher.packageName] ?? 0;
      const isPlan = voucher.packageName.toLowerCase().includes("plan");

      if (isPlan) {
        packageSales += amount;
      } else if (voucher.saleType === "Online") {
        onlinePurchase += amount;
      } else {
        directSale += amount;
      }
    }

    return { directSale, onlinePurchase, packageSales };
  }, [soldVouchers, priceByPackage]);

  const totalSourceRevenue =
    revenueBySource.directSale +
    revenueBySource.onlinePurchase +
    revenueBySource.packageSales || 1;

  const revenueChartData = useMemo(() => {
    if (revenueTimeframe === "Today") {
      return HOUR_LABELS.map((date, index) => ({
        date,
        revenue: seededValue(index + 1, 80, 900),
      }));
    }
    if (revenueTimeframe === "Daily") {
      return revenueData;
    }
    if (revenueTimeframe === "Monthly") {
      return MONTH_LABELS.map((date, index) => ({
        date,
        revenue: seededValue(index + 3, 3000, 18000),
      }));
    }
    return YEAR_LABELS.map((date, index) => ({
      date,
      revenue: seededValue(index + 8, 40000, 220000),
    }));
  }, [revenueTimeframe]);

  const totalRevenueAllTime = revenueData.reduce(
    (sum, day) => sum + day.revenue,
    0,
  );

  // revenueData dates look like "May 12" — parse them into real Date objects
  // (assuming the current year) so we can filter by an actual date & time
  // range, not just a dropdown of the 7 preset labels.
  function parseRevenueDate(label: string) {
    return new Date(`${label} 2026 00:00`);
  }

  const [historyFromDate, setHistoryFromDate] = useState("2026-05-12");
  const [historyFromTime, setHistoryFromTime] = useState("00:00");
  const [historyToDate, setHistoryToDate] = useState("2026-05-18");
  const [historyToTime, setHistoryToTime] = useState("23:59");
  const [historyMinAmount, setHistoryMinAmount] = useState(0);

  const rangeStart = new Date(`${historyFromDate}T${historyFromTime}`);
  const rangeEnd = new Date(`${historyToDate}T${historyToTime}`);

  const filteredRevenueHistory = revenueData
    .filter((day) => {
      const dayDate = parseRevenueDate(day.date);
      return dayDate >= rangeStart && dayDate <= rangeEnd;
    })
    .filter((day) => day.revenue >= historyMinAmount);

  function handleClearHistoryFilter() {
    setHistoryFromDate("2026-05-12");
    setHistoryFromTime("00:00");
    setHistoryToDate("2026-05-18");
    setHistoryToTime("23:59");
    setHistoryMinAmount(0);
  }

  function handlePrintHistory() {
    const rows = filteredRevenueHistory
      .slice()
      .reverse()
      .map(
        (day) =>
          `<tr><td>${day.date}</td><td>${sym()} ${day.revenue.toLocaleString()}</td><td>${((day.revenue / totalRevenueAllTime) * 100).toFixed(1)}%</td></tr>`,
      )
      .join("");

    const printWindow = window.open("", "_blank", "width=800,height=900");
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>Revenue History — ${historyFromDate} to ${historyToDate}</title>
          <style>
            body { font-family: system-ui, sans-serif; padding: 24px; color: #1a1a1a; }
            h1 { font-size: 18px; margin-bottom: 4px; }
            p { font-size: 12px; color: #737373; margin-top: 0; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; }
            th, td { text-align: left; padding: 8px 12px; border-bottom: 1px solid #f4f4f4; font-size: 13px; }
            th { background: #ffffff; color: #737373; }
          </style>
        </head>
        <body>
          <h1>Revenue History</h1>
          <p>
            Filtered: ${historyFromDate} ${historyFromTime} to ${historyToDate} ${historyToTime}
            ${historyMinAmount > 0 ? ` · Minimum ${sym()} ${historyMinAmount}` : ""}
            · ${filteredRevenueHistory.length} entr${filteredRevenueHistory.length === 1 ? "y" : "ies"}
          </p>
          <table>
            <thead><tr><th>Date</th><th>Revenue</th><th>Share of Total</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="3">No entries match this filter.</td></tr>'}</tbody>
          </table>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  return (
    <section className="w-full">
      <BackLink />
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">
        Analytics Overview
      </h2>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        A snapshot of revenue, voucher activity, and package performance.
      </p>

      {/* In-page nav */}
      <nav className="mb-6 flex flex-wrap gap-2 border-b border-line-soft pb-4 print:hidden">
        {NAV_SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-muted hover:bg-surface hover:text-ink"
          >
            {section.label}
          </a>
        ))}
      </nav>

      <div id="overview" className="mb-5 grid scroll-mt-20 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-blue-200 bg-surface p-5">
          <p className="text-xs font-medium text-muted">Total Vouchers</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {vouchers.length}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-surface p-5">
          <p className="text-xs font-medium text-muted">
            Active Packages
          </p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {packages.filter((p) => p.status === "Active").length}
          </p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-surface p-5">
          <p className="text-xs font-medium text-muted">
            Active Sessions
          </p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {users.length}
          </p>
        </div>
      </div>

      {/* Revenue Trend */}
      <article
        id="revenue-trend"
        className="mb-5 scroll-mt-20 rounded-2xl border border-blue-200 bg-surface p-5"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold">Revenue Trend</h3>
          <div className="flex overflow-hidden rounded-lg border border-line bg-surface text-xs">
            {(["Today", "Daily", "Monthly", "Yearly"] as RevenueTimeframe[]).map(
              (period) => (
                <button
                  type="button"
                  key={period}
                  onClick={() => setRevenueTimeframe(period)}
                  className={`px-3 py-1.5 font-semibold transition ${
                    revenueTimeframe === period
                      ? "bg-soft text-ink"
                      : "bg-surface text-muted hover:bg-surface"
                  }`}
                >
                  {period}
                </button>
              ),
            )}
          </div>
        </div>
        <div className="h-[280px] rounded-xl bg-surface p-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={revenueChartData}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11 }}
                interval={revenueTimeframe === "Today" ? 2 : 0}
              />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip
                formatter={(value) => [
                  `${sym()} ${Number(value).toLocaleString()}`,
                  "Revenue",
                ]}
              />
              <Line
                type="monotone"
                dataKey="revenue"
                stroke="var(--hp-chart)"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </article>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <h3 className="mb-4 text-base font-bold">Voucher Status Split</h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={voucherStatusData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={3}
                >
                  {voucherStatusData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={STATUS_COLORS[entry.name] ?? "var(--hp-faint)"}
                    />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <h3 className="mb-4 text-base font-bold">Customers per Package</h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={packagePopularity}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="customers"
                  stroke="var(--hp-chart)"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>

      {/* Sales by agent — comes before the router grand total */}
      <article
        id="sales-by-agent"
        className="mb-5 scroll-mt-20 overflow-hidden rounded-2xl border border-emerald-200 bg-surface"
      >
        <div className="border-b border-emerald-200 bg-surface px-5 py-4">
          <h3 className="text-base font-bold">Sales by Agent</h3>
          <p className="mt-1 text-xs text-muted">
            Vouchers generated, sold, revenue, and which router each agent
            works from — before rolling up to router totals below.
          </p>
        </div>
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
                    Expected Commission ({commissionSettings.ratePercent}%)
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {agentSales.map(({ agent, totalGenerated, totalSold, revenue }) => {
                const router = routers.find((r) => r.ip === agent.routerIp);
                const commission = revenue * (commissionSettings.ratePercent / 100);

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
      </article>

      {/* Revenue rolled up by router */}
      <article
        id="revenue-by-router"
        className="mb-5 scroll-mt-20 overflow-hidden rounded-2xl border border-blue-200 bg-surface"
      >
        <div className="border-b border-blue-200 bg-surface px-5 py-4">
          <h3 className="text-base font-bold">Revenue by Router</h3>
          <p className="mt-1 text-xs text-muted">
            Grand total revenue when several agents share the same router.
          </p>
        </div>
        <div className="overflow-x-auto bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Router</th>
                <th className="px-5 py-3 font-semibold">Agents on this Router</th>
                <th className="px-5 py-3 font-semibold">Total Revenue</th>
              </tr>
            </thead>
            <tbody>
              {revenueByRouter.map(
                ({ router, agentCount, agentNames, totalRevenue }) => (
                  <tr key={router.ip} className="border-t border-line-soft">
                    <td className="px-5 py-3 font-semibold text-ink">
                      <span className="inline-flex items-center gap-1.5">
                        <RouterIcon size={14} className="text-blue-600" />
                        {router.name.split(" (")[0]}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-ink-2">
                      {agentCount === 0 ? (
                        <span className="text-faint">No agents assigned</span>
                      ) : (
                        `${agentCount} — ${agentNames.join(", ")}`
                      )}
                    </td>
                    <td className="px-5 py-3 font-semibold text-ink">
                      {sym()} {totalRevenue.toLocaleString()}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </article>

      {/* Revenue by source */}
      <article
        id="revenue-by-source"
        className="mb-5 scroll-mt-20 rounded-2xl border border-amber-200 bg-surface p-5"
      >
        <h3 className="mb-1 text-base font-bold">Revenue by Source</h3>
        <p className="mb-4 text-xs text-muted">
          Where sold-voucher revenue came from.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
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
          <div className="rounded-xl bg-surface p-4">
            <div className="flex items-center gap-2 text-muted">
              <Gift size={15} />
              <p className="text-xs">Package Sales</p>
            </div>
            <p className="mt-2 text-xl font-black text-ink">
              {sym()} {revenueBySource.packageSales.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-faint">
              {Math.round(
                (revenueBySource.packageSales / totalSourceRevenue) * 100,
              )}
              % of sold revenue
            </p>
          </div>
        </div>
      </article>

      {/* Revenue history */}
      <article
        id="revenue-history"
        className="scroll-mt-20 overflow-hidden rounded-2xl border border-blue-200 bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-surface px-5 py-4">
          <h3 className="text-base font-bold">Revenue History</h3>
          <span className="text-xs text-muted">
            Total: {sym()} {totalRevenueAllTime.toLocaleString()}
          </span>
        </div>

        <div className="flex flex-wrap items-end gap-3 border-b border-blue-200 bg-surface px-5 py-4 print:hidden">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">From</span>
            <div className="flex gap-2">
              <input
                type="date"
                value={historyFromDate}
                onChange={(event) => setHistoryFromDate(event.target.value)}
                className="h-10 cursor-pointer rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
              <input
                type="time"
                value={historyFromTime}
                onChange={(event) => setHistoryFromTime(event.target.value)}
                className="h-10 w-28 cursor-pointer rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">To</span>
            <div className="flex gap-2">
              <input
                type="date"
                value={historyToDate}
                onChange={(event) => setHistoryToDate(event.target.value)}
                className="h-10 cursor-pointer rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
              <input
                type="time"
                value={historyToTime}
                onChange={(event) => setHistoryToTime(event.target.value)}
                className="h-10 w-28 cursor-pointer rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              />
            </div>
          </div>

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
            Clear Filter
          </button>

          <button
            type="button"
            onClick={handlePrintHistory}
            className="ml-auto h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            Print
          </button>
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
                      {day.date}
                    </td>
                    <td className="px-5 py-3 text-ink-2">
                      {sym()} {day.revenue.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-muted">
                      {((day.revenue / totalRevenueAllTime) * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
