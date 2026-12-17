"use client";

// The agent's sales for a chosen period (total, vouchers sold, commission), used by the home page's figure cards.

import { useMemo } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import {
  periodError,
  type RevenuePeriod,
} from "@/components/dashboard/agents/directory/revenuePeriod";
import type { AgentProfile } from "@/components/dashboard/shared/types";

import { getAgentSales, salesInPeriodList } from "./salesData";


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
