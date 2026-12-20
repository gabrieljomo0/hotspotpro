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

const FROM: Record<VoucherSource, string> = { made: "Made by you", bought: "Bought from your wallet", sent: "Sent to you by the admin" };
const money = (v: number) => `${sym()} ${(Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const whenText = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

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
        const salesTotal = mySales.reduce((t, s) => t + s.amount, 0);
        const earned = mySales.filter((s) => s.source !== "bought").reduce((t, s) => t + (s.amount * rate) / 100, 0);
        const bySource = (["made", "bought", "sent"] as VoucherSource[])
          .map((src) => {
            const list = mySales.filter((s) => s.source === src);
            return { src, sold: list.length, amount: list.reduce((t, s) => t + s.amount, 0) };
          })
          .filter((r) => r.sold > 0);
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

            {/* Sales figures, charts, the package breakdown and the sales list live on Sales & Revenue, and
                voucher stock on Vouchers; this page keeps what is only here, plus Download CSV and Print. */}
            {bySource.length === 0 ? (
              <div className="rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)] px-5 py-10 text-center text-sm text-faint">No sales in this period.</div>
            ) : (
              <article className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]" data-testid="agent-report-sources">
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
            )}
            <p className="text-xs text-muted print:hidden">
              Sales figures, charts and every sale are on{" "}
              <Link href={`/agent-portal/${agentId}/sales`} className="font-semibold text-ink underline-offset-2 hover:underline">
                Sales &amp; Revenue
              </Link>
              ; voucher stock is on{" "}
              <Link href={`/agent-portal/${agentId}/vouchers`} className="font-semibold text-ink underline-offset-2 hover:underline">
                Vouchers
              </Link>
              . Download CSV still includes all of it.
            </p>
          </section>
        );
      }}
    />
  );
}
