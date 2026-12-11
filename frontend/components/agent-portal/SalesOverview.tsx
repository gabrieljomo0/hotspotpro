"use client";

// ONE compact card for the agent's sales: total, vouchers sold and commission
// together, with a small filter (daily, a date, days, week or month).
// It sits in the row of summary cards. Only shown when the agent may see sales.

import { sym } from "@/components/dashboard/shared/currency";
import { useMemo } from "react";
import { Banknote } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import {
  periodError,
  periodLabel,
  type RevenuePeriod,
} from "@/components/dashboard/agents/directory/revenuePeriod";
import type { AgentProfile } from "@/components/dashboard/shared/types";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";

import { getAgentSales, salesInPeriodList } from "./salesData";

function money(value: number) {
  return value.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// The numbers for the chosen period.
export function useAgentPeriodSales(agent: AgentProfile, period: RevenuePeriod) {
  const { agents, vouchers, voucherBatches, packages } = useDashboard();
  const all = useMemo(
    () => getAgentSales(agent, agents, vouchers, voucherBatches, packages),
    [agent, agents, vouchers, voucherBatches, packages],
  );
  return useMemo(() => {
    const error = periodError(period);
    const inside = error ? [] : salesInPeriodList(all, period);
    const total = inside.reduce((sum, s) => sum + s.amount, 0);
    const rate = agent.commissionRatePercent ?? 0;
    return { all, inside, error, total, count: inside.length, rate, commission: (total * rate) / 100 };
  }, [all, period, agent.commissionRatePercent]);
}

export function SalesOverview({
  agent,
  period,
  onPeriodChange,
}: {
  agent: AgentProfile;
  period: RevenuePeriod;
  onPeriodChange: (next: RevenuePeriod) => void;
}) {
  const canViewTeam = agent.permissions["sales.viewTeam"] === "Allowed";
  const showCommission = settingsOf(agent).allowViewSalesCommission;
  const { error, total, count, rate, commission } = useAgentPeriodSales(agent, period);

  return (
    <article
      data-testid="sales-overview"
      className="rounded-xl bg-surface p-3 shadow-sm col-span-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-soft text-ink">
            <Banknote size={15} />
          </span>
          {canViewTeam ? "Team sales" : "Sales"}
        </p>

        <RevenuePeriodPicker period={period} onChange={(next) => onPeriodChange({ ...next, timeFrom: "", timeTo: "" })} align="end" testId="sales-period" />
      </div>

      <p data-testid="period-summary" className="mt-1 text-[11px] text-faint">
        {error ?? periodLabel(period)}
      </p>

      <div className={`mt-2 grid gap-2 ${showCommission ? "grid-cols-3" : "grid-cols-2"}`}>
        <div>
          <p className="text-xs text-muted">Total sales</p>
          <p data-testid="period-total" className="mt-0.5 truncate text-base font-black text-ink">
            {sym()} {money(error ? 0 : total)}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Vouchers sold</p>
          <p data-testid="period-count" className="mt-0.5 truncate text-base font-black text-ink">
            {error ? 0 : count}
          </p>
        </div>
        {showCommission && (
          <div>
            <p className="text-xs text-muted">Commission ({rate}%)</p>
            <p data-testid="period-commission" className="mt-0.5 truncate text-base font-black text-ink">
              {sym()} {money(error ? 0 : commission)}
            </p>
          </div>
        )}
      </div>
    </article>
  );
}
