"use client";

import { RevenuePeriodPicker } from "../agents/directory/RevenueFilter";

import type { ReactNode } from "react";
import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";
import { shownNameOf, useMe } from "../shared/useMe";

export function DashboardHeader({ extra }: { /** Beside the dates: an agent's wallet and commission. */ extra?: ReactNode } = {}) {
  const { dashboardPeriod: period, setDashboardPeriod: setPeriod, currentAgent } = useDashboard();
  const me = useMe();
  const portal = usePortal();
  const first = (portal ? currentAgent.name : shownNameOf(me, currentAgent.name)).trim().split(/\s+/)[0];

  return (
    <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-center">
      <div>
        <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
          Dashboard
        </h2>

        <p className="mt-2 text-sm text-muted  md:text-base">
          Welcome back{first ? `, ${first}` : ""}! Here&apos;s what&apos;s happening with your
          hotspot.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {extra}
        {(!portal || portal.can("sales.viewOwn")) && <RevenuePeriodPicker period={period} onChange={setPeriod} align="end" testId="dashboard-period" />}
      </div>
    </div>
  );
}

