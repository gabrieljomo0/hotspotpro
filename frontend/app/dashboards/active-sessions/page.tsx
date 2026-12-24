"use client";

import { useState } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { connectionStatus } from "@/components/dashboard/active-users/sessionInsights";
import { getUserId } from "@/components/dashboard/active-users/userLinks";
import { ActiveUsersCard } from "@/components/dashboard/active-users/ActiveUsersCard";

export default function ActiveSessionsPage() {
  const { users, getConnectionState } = useDashboard();
  const [routerFilter, setRouterFilter] = useState("All");

  return (
    <section className="w-full">
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">
        Active Sessions
      </h2>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        Your customers now: {users.filter((user) => connectionStatus(getConnectionState(getUserId(user))) === "Online").length} online of {users.length}. Click Actions on any row to
        manage a session.
      </p>

      <ActiveUsersCard
        expanded
        routerFilter={routerFilter}
        onRouterFilterChange={setRouterFilter}
      />
    </section>
  );
}
