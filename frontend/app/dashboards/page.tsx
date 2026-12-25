"use client";

import { DashboardScopeNotes } from "@/components/dashboard/overview/DashboardScopeFilter";
import { DashboardHeader } from "@/components/dashboard/overview/DashboardHeader";
import { CommunityJoinBanner } from "@/components/community/Community";
import { QuickActionsGrid } from "@/components/dashboard/overview/QuickActionsGrid";
import { StatisticsGrid } from "@/components/dashboard/overview/StatisticsGrid";
import { RevenueChart } from "@/components/dashboard/overview/RevenueChart";
import { RecentActivityCard } from "@/components/dashboard/overview/RecentActivityCard";
import { ActiveUsersCard } from "@/components/dashboard/active-users/ActiveUsersCard";
import { NetworkStatusCard } from "@/components/dashboard/routers/NetworkStatusCard";

export default function DashboardPage() {
  return (
    <section className="w-full">
      <DashboardHeader />

      <CommunityJoinBanner title="Join the HotspotPro business owners' WhatsApp group" text="for updates, tips and quick support." />

      <DashboardScopeNotes />

      <QuickActionsGrid />

      <StatisticsGrid />

      <div className="mt-5">
        <ActiveUsersCard />
      </div>

      {/* Network Status takes the whole row while it is opened. */}
      <div className="mt-5 grid gap-5 xl:grid-cols-2 xl:has-[[data-open=true]]:grid-cols-1 [&>*]:min-w-0" data-testid="network-and-revenue">
        <NetworkStatusCard />
        <RevenueChart />
      </div>

      <div className="mt-5">
        <RecentActivityCard />
      </div>
    </section>
  );
}
