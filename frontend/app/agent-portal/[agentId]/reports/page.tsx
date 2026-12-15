"use client";

import { sym } from "@/components/dashboard/shared/currency";
import { use, useState } from "react";
import Link from "next/link";
import { FileBarChart, CheckCircle2, Clock, XCircle, TrendingUp, Download } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { getScopedUsers } from "@/components/agent-portal/realData";
import { getAgentSales, type VoucherSource } from "@/components/agent-portal/salesData";
import { maskCode, useShowVoucherCodes } from "@/components/agent-portal/codeVisibility";
import { saleTimeMs } from "@/components/dashboard/agents/agentLedger";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { defaultPeriod, inPeriod, periodLabel, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";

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
        const mySales = getAgentSales(agent, agents, vouchers, voucherBatches, packages)
          .filter((s) => s.seller === agent.id)
          .map((s) => ({ ...s, when: saleTimeMs(s.voucher) }))
          .filter((s) => inPeriod(s.when, period))
          .sort((a, b) => b.when - a.when);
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

        return (
          <section>
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="flex items-center gap-2 text-2xl font-black md:text-3xl">
                  <FileBarChart size={26} className="text-ink" />
                  Reports
                </h1>
                <p className="mt-1 text-sm text-muted">Your own performance, built from real voucher and customer records.</p>
              </div>
              {canExport && (
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center gap-2 rounded-xl border-2 border-focus px-4 py-2.5 text-sm font-bold text-ink hover:bg-line"
                >
                  <Download size={16} />
                  Export CSV
                </button>
              )}
            </div>

            <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {canViewFinancial && (
                <div className="rounded-2xl bg-surface p-5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <TrendingUp size={13} />
                    Total Revenue
                  </p>
                  <p className="mt-1 text-2xl font-black text-ink">{sym()} {revenue.toLocaleString()}</p>
                </div>
              )}
              <div className="rounded-2xl bg-surface p-5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <CheckCircle2 size={13} className="text-ink" />
                  Available Vouchers
                </p>
                <p className="mt-1 text-2xl font-black text-ink">{available}</p>
              </div>
              <div className="rounded-2xl bg-surface p-5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <Clock size={13} className="text-slate-500" />
                  Used Vouchers
                </p>
                <p className="mt-1 text-2xl font-black text-ink">{used}</p>
              </div>
              <div className="rounded-2xl bg-surface p-5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <XCircle size={13} className="text-red-500" />
                  Expired Vouchers
                </p>
                <p className="mt-1 text-2xl font-black text-ink">{expired}</p>
              </div>
            </div>

            <article className="mb-5 rounded-2xl bg-surface p-5" data-testid="agent-report-sales">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-bold text-ink">Your sales · {pLabel}</h3>
                <RevenuePeriodPicker period={period} onChange={setPeriod} align="end" testId="agent-report-period" />
              </div>

              <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-soft-2 px-4 py-3">
                  <p className="text-xs font-semibold text-muted">Vouchers sold</p>
                  <p className="text-xl font-black text-ink" data-testid="agent-report-sold">{mySales.length.toLocaleString()}</p>
                </div>
                {canViewFinancial && (
                  <div className="rounded-xl bg-soft-2 px-4 py-3">
                    <p className="text-xs font-semibold text-muted">Sales value</p>
                    <p className="text-xl font-black text-ink" data-testid="agent-report-value">{money(salesTotal)}</p>
                  </div>
                )}
                {showCommission && (
                  <div className="rounded-xl bg-soft-2 px-4 py-3">
                    <p className="text-xs font-semibold text-muted">Commission earned ({rate}%)</p>
                    <p className="text-xl font-black text-ink" data-testid="agent-report-commission">{money(earned)}</p>
                  </div>
                )}
                {canViewFinancial && (
                  <div className="rounded-xl bg-soft-2 px-4 py-3">
                    <p className="text-xs font-semibold text-muted">Average sale</p>
                    <p className="text-xl font-black text-ink">{money(mySales.length ? salesTotal / mySales.length : 0)}</p>
                  </div>
                )}
              </div>

              {mySales.length === 0 ? (
                <p className="py-6 text-center text-sm text-faint">No sales in this period.</p>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="overflow-hidden rounded-xl border border-line">
                    <p className="bg-soft-2 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted">By package</p>
                    <table className="w-full text-left text-sm">
                      <tbody className="divide-y divide-line">
                        {byPackage.map((r) => (
                          <tr key={r.name}>
                            <td className="px-4 py-2 font-semibold text-ink">{r.name}</td>
                            <td className="px-3 py-2 text-right text-ink-2">{r.sold.toLocaleString()} sold</td>
                            {canViewFinancial && <td className="px-4 py-2 text-right font-bold text-ink">{money(r.amount)}</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="overflow-hidden rounded-xl border border-line">
                    <p className="bg-soft-2 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Where the vouchers came from</p>
                    <table className="w-full text-left text-sm">
                      <tbody className="divide-y divide-line">
                        {bySource.map((r) => (
                          <tr key={r.src}>
                            <td className="px-4 py-2 font-semibold text-ink">{FROM[r.src]}</td>
                            <td className="px-3 py-2 text-right text-ink-2">{r.sold.toLocaleString()} sold</td>
                            {canViewFinancial && <td className="px-4 py-2 text-right font-bold text-ink">{money(r.amount)}</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {canSeeSales && mySales.length > 0 && (
                <div className="mt-4 overflow-hidden rounded-xl border border-line">
                  <div className="flex items-center justify-between bg-soft-2 px-4 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Latest sales{mySales.length > LIST_LIMIT ? ` (${LIST_LIMIT} of ${mySales.length})` : ""}
                    </p>
                    <Link href={`/agent-portal/${agentId}/sales`} className="text-xs font-bold text-ink underline-offset-2 hover:underline">
                      All sales
                    </Link>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-sm" data-testid="agent-report-sales-list">
                      <thead className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-4 py-2">Date</th>
                          <th className="px-3 py-2">Voucher</th>
                          <th className="px-3 py-2">Package</th>
                          <th className="px-3 py-2">Where it came from</th>
                          {canViewFinancial && <th className="px-4 py-2 text-right">Amount</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {mySales.slice(0, LIST_LIMIT).map((s) => (
                          <tr key={s.voucher.code}>
                            <td className="whitespace-nowrap px-4 py-2 text-ink-2">{whenText(s.when)}</td>
                            <td className="px-3 py-2 font-mono text-xs text-ink">{showCodes ? s.voucher.code : maskCode(s.voucher.code)}</td>
                            <td className="px-3 py-2 text-ink-2">{s.voucher.packageName}</td>
                            <td className="px-3 py-2 text-ink-2">{FROM[s.source]}</td>
                            {canViewFinancial && <td className="px-4 py-2 text-right font-bold text-ink">{money(s.amount)}</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </article>

            <div className="grid gap-5 lg:grid-cols-2">
              <article className="rounded-2xl bg-surface p-6">
                <h3 className="mb-3 font-bold text-ink">Best-Selling Package</h3>
                {topPackage ? (
                  <div className="flex items-center justify-between rounded-xl bg-soft-2 px-4 py-3">
                    <span className="font-semibold text-ink">{topPackage[0]}</span>
                    <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">
                      {topPackage[1]} voucher{topPackage[1] === 1 ? "" : "s"}
                    </span>
                  </div>
                ) : (
                  <p className="text-sm text-faint">No vouchers generated yet.</p>
                )}
              </article>

              <article className="rounded-2xl bg-surface p-6">
                <h3 className="mb-3 font-bold text-ink">Customers on Your Router</h3>
                <div className="flex items-center justify-between rounded-xl bg-soft-2 px-4 py-3">
                  <span className="text-sm text-muted">Total customers</span>
                  <span className="text-lg font-black text-ink">{scopedUsers.length}</span>
                </div>
              </article>
            </div>
          </section>
        );
      }}
    />
  );
}
