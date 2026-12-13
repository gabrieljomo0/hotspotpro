"use client";

import { useState } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { ActiveUsersCard } from "@/components/dashboard/active-users/ActiveUsersCard";
import { UsersNavTabs } from "@/components/dashboard/active-users/UsersNavTabs";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export default function UsersPage() {
  const { users } = useDashboard();
  const [routerFilter, setRouterFilter] = useState("All");


  return (
    <section className="w-full">
      <BackLink />
      <h1 className="mb-4 flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
        Active Users
        <InfoTip label="How active users work">
          Live hotspot sessions: everyone signed in on your network right now ({users.length}). This is the same live list as
          Active Sessions. A customer only shows here while connected; once their session is disconnected or runs out it
          leaves this list (see Inactive and Expired).
        </InfoTip>
      </h1>

      <UsersNavTabs />

      <ActiveUsersCard
        expanded
        routerFilter={routerFilter}
        onRouterFilterChange={setRouterFilter}
      />
    </section>
  );
}
