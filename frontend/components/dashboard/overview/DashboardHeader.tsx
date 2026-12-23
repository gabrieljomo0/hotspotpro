"use client";

import { RevenuePeriodPicker } from "../agents/directory/RevenueFilter";

import { useDashboard } from "../context/DashboardContext";
import { shownNameOf, useMe } from "../shared/useMe";

export function DashboardHeader() {
  const { dashboardPeriod: period, setDashboardPeriod: setPeriod, currentAgent } = useDashboard();
  const me = useMe();
  const first = shownNameOf(me, currentAgent.name).trim().split(/\s+/)[0];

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

      <RevenuePeriodPicker period={period} onChange={setPeriod} align="end" testId="dashboard-period" />
    </div>
  );
}

