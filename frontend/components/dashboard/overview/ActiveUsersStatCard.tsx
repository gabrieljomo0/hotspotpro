"use client";

import { Users } from "lucide-react";

import { connectionStatus } from "../active-users/sessionInsights";
import { getUserId } from "../active-users/userLinks";
import { useDashboard } from "../context/DashboardContext";
import { StatCard } from "./StatCard";
import { useDashboardScope } from "./useDashboardScope";

export function ActiveUsersStatCard() {
  const { getConnectionState } = useDashboard();
  // Only the customers inside the dashboard filter (all of them, by default).
  const { users } = useDashboardScope();

  const onlineCount = users.filter((user) => connectionStatus(getConnectionState(getUserId(user))) === "Online").length;
  const offlineCount = users.length - onlineCount;

  return (
    <StatCard href="/dashboards/users" icon={Users} label="Active Users" value={onlineCount} valueTestId="active-users-value">
      <span className="inline-flex items-center gap-1 font-semibold is-on">
        <span className="h-1.5 w-1.5 rounded-full is-on-dot" />
        {onlineCount} Online
      </span>
      <span className="inline-flex items-center gap-1 font-semibold is-off">
        <span className="h-1.5 w-1.5 rounded-full is-off-dot" />
        {offlineCount} Offline
      </span>
    </StatCard>
  );
}
