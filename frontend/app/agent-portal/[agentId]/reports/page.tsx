"use client";

import { sym } from "@/components/dashboard/shared/currency";
import { use, useState } from "react";
import Link from "next/link";
import { Download, Printer } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { getScopedUsers } from "@/components/agent-portal/realData";
import { getAgentSales, type VoucherSource } from "@/components/agent-portal/salesData";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { defaultPeriod, inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { RevenueTrend } from "@/components/dashboard/revenue/RevenueTrend";
import { BatchesChart, PackagesChart, SalesChannelChart, SharedRevenuePeriod, VouchersChart } from "@/components/dashboard/revenue/PeriodCharts";
import { RevenueInsights } from "@/components/dashboard/revenue/RevenueInsights";

const FROM: Record<VoucherSource, string> = { made: "Made by you", bought: "Bought from your wallet", sent: "Sent to you by the admin" };
const money = (v: number) => `${sym()} ${(Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const whenText = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const LIST_LIMIT = 20;

function parsePrice(price: string): number {
  const match = String(price ?? "").match(/[\d,.]+/);
  return match ? parseFloat(match[0].replace(/,/g, "")) : 0;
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

export default function AgentReportsPage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = use(params);
  const { vouchers, voucherBatches, packages, users, routers, agents } = useDashboard();
  const showCodes = useShowVoucherCodes();
  const [period, setPeriod] = useState<RevenuePeriod>({ ...defaultPeriod(), kind: "month" });

  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="reports.view"
      featureLabel="Reports"
      render={(agent) => {
        const priceByPackage = Object.fromEntries(packages.map((p) => [p.name, parsePrice(p.price)]));
        const myVouchers = vouchers.filter((v) => v.agentId === agent.id);
        const available = myVouchers.filter((v) => v.status === "Available").length;
        const used = myVouchers.filter((v) => v.status === "Used").length;
        const expired = myVouchers.filter((v) => v.status === "Expired").length;
        const revenue = myVouchers
          .filter((v) => v.status === "Used")
          .reduce((sum, v) => sum + (priceByPackage[v.packageName] ?? 0), 0);
        const canViewFinancial = agent.permissions["reports.viewFinancial"] === "Allowed";
        const canExport = agent.permissions["reports.export"] === "Allowed";

        const packageCounts = new Map<string, number>();
        myVouchers.forEach((v) => packageCounts.set(v.packageName, (packageCounts.get(v.packageName) ?? 0) + 1));
        const topPackage = Array.from(packageCounts.entries()).sort((a, b) => b[1] - a[1])[0];

        const scopedUsers = getScopedUsers(users, routers, agent.routerIp);

        // This agent's own sales (also vouchers the admin sent them), inside the chosen period.
        const canSeeSales = agent.permissions["sales.viewOwn"] === "Allowed";
        const rate = agent.commissionRatePercent ?? 0;
        const showCommission = canViewFinancial && settingsOf(agent).allowViewSalesCommission;
        // Every sale of the agent's own (the charts pick their bars from the dates themselves).
        const allMySales = getAgentSales(agent, agents, vouchers, voucherBatches, packages)
          .filter((s) => s.seller === agent.id)
          .map((s) => ({ ...s, when: saleTimeMs(s.voucher) }))
          .sort((a, b) => b.when - a.when);
        const mySales = allMySales.filter((s) => inPeriod(s.when, period));
        const myBatches = voucherBatches.filter((b) => b.agentId === agent.id || b.assignedAgentIds.includes(agent.id));
        const myRouters = routers.filter((rt) => rt.ip === agent.routerIp);
        const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? "—";
        const salesTotal = mySales.reduce((t, s) => t + s.amount, 0);
        const earned = mySales.filter((s) => s.source !== "bought").reduce((t, s) => t + (s.amount * rate) / 100, 0);
        const bySource = (["made", "bought", "sent"] as VoucherSource[])
          .map((src) => {
            const list = mySales.filter((s) => s.source === src);
            return { src, sold: list.length, amount: list.reduce((t, s) => t + s.amount, 0) };
          })
          .filter((r) => r.sold > 0);
        const pkgRows = new Map<string, { name: string; sold: number; amount: number }>();
        for (const s of mySales) {
          const row = pkgRows.get(s.voucher.packageName) ?? { name: s.voucher.packageName, sold: 0, amount: 0 };
          row.sold += 1;
          row.amount += s.amount;
          pkgRows.set(row.name, row);
        }
        const byPackage = [...pkgRows.values()].sort((a, b) => b.amount - a.amount || b.sold - a.sold);
        const pLabel = periodLabel(period);

        function handleExport() {
          downloadCsv(
            `report-${agent.id}.csv`,
            [
              ["Metric", "Value"],
              ["Available Vouchers", String(available)],
              ["Used Vouchers", String(used)],
              ["Expired Vouchers", String(expired)],
              ...(canViewFinancial ? [[`Total Revenue (${sym()})`, String(revenue)]] : []),
              ["Best-Selling Package", topPackage ? `${topPackage[0]} (${topPackage[1]})` : "—"],
              ["Customers on Router", String(scopedUsers.length)],
              [],
              [`Sales (${pLabel})`, ""],
              ["Vouchers sold", String(mySales.length)],
              ...(canViewFinancial ? [[`Sales value (${sym()})`, String(salesTotal)]] : []),
              ...(showCommission ? [[`Commission earned (${sym()})`, String(Math.round(earned * 100) / 100)]] : []),
              ...(canSeeSales
                ? [
                    [],
                    ["Date", "Voucher", "Package", "Where it came from", ...(canViewFinancial ? [`Amount (${sym()})`] : [])],
                    ...mySales.map((s) => [whenText(s.when), showCodes ? s.voucher.code : maskCode(s.voucher.code), s.voucher.packageName, FROM[s.source], ...(canViewFinancial ? [String(s.amount)] : [])]),
                  ]
                : []),
            ],
          );
        }

        const stat = (label: string, value: string, testId?: string, note?: string) => (
          <div key={label} className="rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)] px-4 py-3">
            <p className="truncate text-xs text-muted">{label}</p>
            <p data-testid={testId} className="mt-1 truncate text-xl font-bold text-ink">{value}</p>
            {note && <p className="mt-0.5 truncate text-[11px] text-faint">{note}</p>}
          </div>
        );

        return (
          <section>
            {/* Laid out like the business Sales report: dates at the top, small figures, then the tables. */}
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl">Reports</h1>
                <p className="mt-1 text-sm text-muted">Your own sales and vouchers. {pLabel}.</p>
              </div>
              <div className="flex flex-wrap gap-2 print:hidden">
                {canExport && (
                  <button
                    type="button"
                    onClick={handleExport}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-soft"
                  >
                    <Download size={15} />
                    Download CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-soft"
                >
                  <Printer size={15} />
                  Print
                </button>
              </div>
            </div>

            <div className="mb-5 print:hidden">
              <RevenuePeriodPicker period={period} onChange={setPeriod} testId="agent-report-period" />
            </div>

            <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="agent-report-sales">
              {stat("Vouchers sold", mySales.length.toLocaleString(), "agent-report-sold", pLabel)}
              {canViewFinancial && stat("Sales value", money(salesTotal), "agent-report-value", pLabel)}
              {showCommission && stat(`Commission earned (${rate}%)`, money(earned), "agent-report-commission")}
              {canViewFinancial && stat("Average sale", money(mySales.length ? salesTotal / mySales.length : 0))}
            </div>
            <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stat("Available vouchers", available.toLocaleString(), undefined, "Right now")}
              {stat("Used vouchers", used.toLocaleString(), undefined, "All time")}
              {stat("Expired vouchers", expired.toLocaleString(), undefined, "All time")}
              {stat("Customers on your router", scopedUsers.length.toLocaleString(), undefined, "Right now")}
            </div>

            {/* The chart section, as on the business Revenue Overview. Amounts, so only with financial reports allowed. */}
            {canViewFinancial && (
              <div className="mb-5" data-testid="agent-report-charts">
                <SharedRevenuePeriod.Provider value={period}>
                  <RevenueInsights
                    part="charts"
                    sales={allMySales}
                    pppoe={[]}
                    vouchers={myVouchers}
                    batches={myBatches}
                    routers={myRouters}
                    agents={[agent]}
                    period={period}
                    moreCharts={[
                      { id: "trend", label: "Trend", node: <RevenueTrend sales={allMySales} period={period} agentName={agentName} /> },
                      { id: "channel", label: "Online vs walk-in", node: <SalesChannelChart sales={allMySales} /> },
                      { id: "packages", label: "Packages", node: <PackagesChart sales={allMySales} /> },
                      { id: "batches", label: "Batches", node: <BatchesChart sales={allMySales} batches={myBatches} /> },
                      { id: "vouchers", label: "Vouchers", node: <VouchersChart vouchers={myVouchers} /> },
                    ]}
                  />
                </SharedRevenuePeriod.Provider>
              </div>
            )}

            {mySales.length === 0 ? (
              <div className="rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)] px-5 py-10 text-center text-sm text-faint">No sales in this period.</div>
            ) : (
              <div className="mb-5 grid gap-5 lg:grid-cols-2">
                <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
                  <h3 className="border-b border-line px-5 py-3 font-bold text-ink">By package</h3>
                  <table className="w-full text-left text-sm">
                    <tbody className="divide-y divide-line-soft">
                      {byPackage.map((r) => (
                        <tr key={r.name}>
                          <td className="px-5 py-2.5 font-semibold text-ink">{r.name}</td>
                          <td className="px-3 py-2.5 text-right text-ink-2">{r.sold.toLocaleString()} sold</td>
                          {canViewFinancial && <td className="px-5 py-2.5 text-right font-bold text-ink">{money(r.amount)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </article>
                <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
                  <h3 className="border-b border-line px-5 py-3 font-bold text-ink">Where the vouchers came from</h3>
                  <table className="w-full text-left text-sm">
                    <tbody className="divide-y divide-line-soft">
                      {bySource.map((r) => (
                        <tr key={r.src}>
                          <td className="px-5 py-2.5 font-semibold text-ink">{FROM[r.src]}</td>
                          <td className="px-3 py-2.5 text-right text-ink-2">{r.sold.toLocaleString()} sold</td>
                          {canViewFinancial && <td className="px-5 py-2.5 text-right font-bold text-ink">{money(r.amount)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </article>
              </div>
            )}

            {canSeeSales && mySales.length > 0 && (
              <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
                <div className="flex items-center justify-between border-b border-line px-5 py-3">
                  <h3 className="font-bold text-ink">
                    Latest sales{mySales.length > LIST_LIMIT ? ` (${LIST_LIMIT} of ${mySales.length})` : ""}
                  </h3>
                  <Link href={`/agent-portal/${agentId}/sales`} className="text-xs font-bold text-ink underline-offset-2 hover:underline print:hidden">
                    All sales
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm" data-testid="agent-report-sales-list">
                    <thead className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-5 py-2.5">Date</th>
                        <th className="px-3 py-2.5">Voucher</th>
                        <th className="px-3 py-2.5">Package</th>
                        <th className="px-3 py-2.5">Where it came from</th>
                        {canViewFinancial && <th className="px-5 py-2.5 text-right">Amount</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {mySales.slice(0, LIST_LIMIT).map((s) => (
                        <tr key={s.voucher.code}>
                          <td className="whitespace-nowrap px-5 py-2.5 text-ink-2">{whenText(s.when)}</td>
                          <td className="px-3 py-2.5 font-mono text-xs text-ink">{showCodes ? s.voucher.code : maskCode(s.voucher.code)}</td>
                          <td className="px-3 py-2.5 text-ink-2">{s.voucher.packageName}</td>
                          <td className="px-3 py-2.5 text-ink-2">{FROM[s.source]}</td>
                          {canViewFinancial && <td className="px-5 py-2.5 text-right font-bold text-ink">{money(s.amount)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            )}
          </section>
        );
      }}
    />
  );
}
