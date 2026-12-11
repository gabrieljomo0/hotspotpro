"use client";

import { RevenuePeriodPicker } from "../agents/directory/RevenueFilter";

import { useDashboard } from "../context/DashboardContext";

export function DashboardHeader() {
  const { dashboardPeriod: period, setDashboardPeriod: setPeriod } = useDashboard();

  return (
    <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-center">
      <div>
        <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
          Dashboard
        </h2>

        <p className="mt-2 text-sm text-muted  md:text-base">
          Welcome back, Admin! Here&apos;s what&apos;s happening with your
          hotspot.
        </p>
      </div>

      <RevenuePeriodPicker period={period} onChange={setPeriod} align="end" testId="dashboard-period" />
    </div>
  );
}

