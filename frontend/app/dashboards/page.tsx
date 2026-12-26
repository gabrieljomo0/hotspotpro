"use client";

import { DashboardScopeNotes } from "@/components/dashboard/overview/DashboardScopeFilter";
import { DashboardHeader } from "@/components/dashboard/overview/DashboardHeader";
import { CommunityJoinBanner } from "@/components/community/Community";
import { UnusedVouchersNotice } from "@/components/dashboard/overview/UnusedVouchersNotice";
import { QuickActionsGrid } from "@/components/dashboard/overview/QuickActionsGrid";
import { DashboardSections } from "@/components/dashboard/overview/DashboardSections";
import { StatisticsGrid } from "@/components/dashboard/overview/StatisticsGrid";

export default function DashboardPage() {
  return (
    <section className="w-full">
      <DashboardHeader />

      <UnusedVouchersNotice />

      <CommunityJoinBanner title="Join the HotspotPro business owners' WhatsApp group" text="for updates, tips and quick support." />

      <DashboardScopeNotes />

      <QuickActionsGrid />

      <StatisticsGrid />

      <DashboardSections />
    </section>
  );
}
