"use client";

import Link from "next/link";
import { Users } from "lucide-react";

import { connectionStatus } from "../active-users/sessionInsights";
import { getUserId } from "../active-users/userLinks";
import { useDashboard } from "../context/DashboardContext";
import { useDashboardScope } from "./useDashboardScope";

export function ActiveUsersStatCard() {
  const { getConnectionState } = useDashboard();
  // Only the customers inside the dashboard filter (all of them, by default).
  const { users } = useDashboardScope();

  const onlineCount = users.filter((user) => connectionStatus(getConnectionState(getUserId(user))) === "Online").length;
  const offlineCount = users.length - onlineCount;

  return (
    <Link
      href="/dashboards/users"
      className="min-h-[150px] rounded-2xl border border-line bg-surface p-5 shadow-[0_8px_24px_rgba(26,26,26,0.06)] transition-all duration-300 hover:-translate-y-1 hover:shadow-lg  "
    >
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-tint text-ink ">
          <Users size={27} />
        </div>

        <div className="min-w-0">
          <p className="text-sm font-medium text-muted ">Active Users</p>

          <p className="mt-2 truncate text-2xl font-bold" data-testid="active-users-value">{onlineCount}</p>

          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold is-on">
              <span className="h-1.5 w-1.5 rounded-full is-on-dot" />
              {onlineCount} Online
            </span>
            <span className="inline-flex items-center gap-1 font-semibold is-off">
              <span className="h-1.5 w-1.5 rounded-full is-off-dot" />
              {offlineCount} Offline
            </span>
          </p>
        </div>
      </div>
    </Link>
  );
}
