"use client";

import { getAgentSales } from "@/components/agent-portal/salesData";
import { commissionFor } from "@/components/dashboard/agents/commission";
import { sym } from "@/components/dashboard/shared/currency";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useMemo } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";

export default function AgentPerformancePage() {
  const { agents, salesVouchers: vouchers, voucherBatches, packages } = useDashboard();

  // Each agent's real sales: the price of every paid voucher of theirs that has been used.
  const chartData = useMemo(() => {
    return agents.map((agent) => {
      // Their own sales only (also of vouchers sent to them), the same as on each agent's page.
      const own = getAgentSales({ ...agent, permissions: { ...agent.permissions, "sales.viewTeam": "Denied" } }, agents, vouchers, voucherBatches, packages);
      const sales = own.reduce((sum, s) => sum + s.amount, 0);
      const commission = commissionFor(agent.id, agent.commissionRatePercent ?? 0, own, []).earned;
      return { name: agent.name.split(" ")[0], sales: Math.round(sales * 100) / 100, vouchers: own.length, commission };
    });
  }, [agents, vouchers, voucherBatches, packages]);

  return (
    <section className="w-full">
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">
        Agent Performance
      </h2>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        Compare sales, vouchers sold, and commission earned across your team.
      </p>


      <div className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <h3 className="mb-4 text-base font-bold">Sales by Agent</h3>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(value) => [`${sym()} ${value}`, "Sales"]} />
                <Bar dataKey="sales" fill="var(--hp-chart)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <h3 className="mb-4 text-base font-bold">Vouchers Sold by Agent</h3>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="vouchers" fill="var(--hp-chart)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] lg:col-span-2">
          <h3 className="mb-4 text-base font-bold">Commission Earned by Agent</h3>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(value) => [`${sym()} ${value}`, "Commission"]} />
                <Bar dataKey="commission" fill="var(--hp-chart)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>
    </section>
  );
}
