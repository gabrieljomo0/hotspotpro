"use client";

import { Database } from "lucide-react";

import { formatDataAmount, totalDataUsedMb } from "./dashboardScope";
import { StatCard } from "./StatCard";
import { useDashboardScope } from "./useDashboardScope";

// Total data used by the users inside the dashboard filter — added up from
// each user's real "data used", not a fixed number.
export function DataUsageStatCard() {
  const { users } = useDashboardScope();
  const totalMb = totalDataUsedMb(users);

  return (
    <StatCard href="/dashboards/analytics/data-usage" icon={Database} label="Data Usage" value={formatDataAmount(totalMb)} valueTestId="data-usage-value" tint="bg-soft" title="View usage breakdown">
      <span className="font-medium text-ink">Across {users.length} user{users.length === 1 ? "" : "s"}</span>
    </StatCard>
  );
}
