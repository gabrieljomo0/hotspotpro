"use client";

// The actual visual layout of the agent dashboard — sidebar, topbar,
// summary cards, tables and charts. Pulled out of app/agent-portal/[agentId]/
// so the exact same rendering can be reused for a real agent (looked up by
// ID) and for a static, no-agent-required preview an installer/admin can
// open before anyone's actually been dispatched.

import { useState } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { AgentProfile } from "@/components/dashboard/shared/types";

import { Sidebar } from "@/components/agent-portal/Sidebar";
import { useAgentPeriodSales } from "@/components/agent-portal/SalesOverview";
import { AgentFigures, AgentHomeHeader, AgentQuickActions } from "@/components/agent-portal/AgentHome";
import { AgentRevenueStats } from "@/components/agent-portal/AgentRevenueStats";
import { defaultPeriod, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { ResaleRuleBanner } from "@/components/agent-portal/ResaleRuleBanner";
import { Topbar } from "@/components/agent-portal/Topbar";
import { LiveUsersTable } from "@/components/agent-portal/LiveUsersTable";
import { ConnectionActivity } from "@/components/agent-portal/ConnectionActivity";
import { UsersByStatus } from "@/components/agent-portal/UsersByStatus";
import { DataUsageOverview } from "@/components/agent-portal/DataUsageOverview";
import { TopUsers } from "@/components/agent-portal/TopUsers";
import { RecentEvents } from "@/components/agent-portal/RecentEvents";
import { ManagersSection } from "@/components/agent-portal/ManagersSection";
import { AdminVouchersSection } from "@/components/agent-portal/AdminVouchersSection";
import { TopUpWalletModal } from "@/components/agent-portal/TopUpWalletModal";
import { CommunityJoinBanner } from "@/components/community/Community";
import { getScopedUsers } from "@/components/agent-portal/realData";
import { applyAgentRestrictions, settingsOf } from "@/components/dashboard/agents/agentSettings";
import { agentTitleOf } from "@/components/dashboard/shared/types";

export function AgentPortalBody({ agent: storedAgent }: { agent: AgentProfile }) {
  const { routers, businessLocations, users, voucherBatches } = useDashboard();

  // What this agent can actually do: their own permissions, minus anything
  // you have switched off for them in their Settings.
  const agent = applyAgentRestrictions(storedAgent);
  const agentSettings = settingsOf(storedAgent);
  const showRouterName = agentSettings.allowViewAssignedRouters;
  const showCommission = agentSettings.allowViewSalesCommission;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);

  const initials = agent.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const assignedRouter = routers.find((r) => r.ip === agent.routerIp);
  const site = assignedRouter?.siteId ? businessLocations.find((s) => s.id === assignedRouter.siteId) : null;
  const siteName = site?.name ?? assignedRouter?.name ?? "This Business";
  const routerName = assignedRouter ? assignedRouter.name.split(" (")[0] : null;

  // Real data, scoped to this agent's own router — never sample data, and
  // never another agent's site. This is what makes the dashboard an
  // actual reflection of what the admin has set up, not a static demo.
  const scopedUsers = getScopedUsers(users, routers, agent.routerIp);
  const recentBatches = voucherBatches.filter(
    (b) =>
      b.agentId === agent.id ||
      (agent.permissions["voucher.viewAssignedByAdmin"] === "Allowed" && b.assignedAgentIds.includes(agent.id)),
  );

  // Permission-gated visibility — exactly what the admin has allowed for
  // this agent's role/custom permissions, nothing more.
  const canViewUsers = agent.permissions["users.view"] === "Allowed";
  const canViewSessions = agent.permissions["users.viewSessions"] === "Allowed";
  const canSeeSales = agent.permissions["sales.viewOwn"] === "Allowed";
  const [salesPeriod, setSalesPeriod] = useState<RevenuePeriod>(() => defaultPeriod());
  const canViewReports = agent.permissions["reports.view"] === "Allowed";
  const sales = useAgentPeriodSales(agent, salesPeriod);
  // How many cards the lower row has (Recent events is always there).
  const lowerCount = 1 + (canViewUsers ? 2 : 0) + (canViewReports ? 1 : 0);

  return (
    <div className="min-h-screen bg-soft text-ink">
      <CommunityJoinBanner title="Join our agents' WhatsApp group" text="for new packages, prices and support." />
      <div className="flex">
        <Sidebar
          agent={agent}
          mobileOpen={mobileOpen}
          desktopCollapsed={desktopCollapsed}
          onClose={() => setMobileOpen(false)}
          onToggleDesktop={() => setDesktopCollapsed((current) => !current)}
          onOpenTopUp={() => setTopUpOpen(true)}
        />

        <div className="min-w-0 flex-1">
          <Topbar
            onOpenSidebar={() => setMobileOpen(true)}
            agent={agent}
            onOpenTopUp={() => setTopUpOpen(true)}
            agentId={agent.id}
            agentName={agent.name}
            agentInitials={initials}
            agentRole={agentTitleOf(agent)}
            routerName={routerName}
            siteName={siteName}
          />

          <main className="p-4 md:p-6">
            <ResaleRuleBanner agent={agent} />

            <AgentHomeHeader
              agent={agent}
              place={showRouterName && routerName ? routerName : siteName}
              period={salesPeriod}
              onPeriodChange={setSalesPeriod}
              showPeriod={canSeeSales}
            />

            <AgentQuickActions agent={agent} onOpenTopUp={() => setTopUpOpen(true)} />

            <AgentFigures
              agent={agent}
              period={salesPeriod}
              scopedUsers={scopedUsers}
              router={assignedRouter}
              showRouterName={showRouterName}
              showCommission={showCommission}
            />

            {canSeeSales && <AgentRevenueStats sales={sales.all} period={salesPeriod} error={!!sales.error} compact />}

            {/* Both render nothing unless they apply to this agent. */}
            <ManagersSection agent={agent} />
            <AdminVouchersSection agent={agent} />

            {canViewSessions && (
              <section className="mt-5 grid gap-5 2xl:grid-cols-[1.8fr_0.9fr]">
                <LiveUsersTable scopedUsers={scopedUsers} agent={agent} />
                <ConnectionActivity scopedUsers={scopedUsers} routerIp={agent.routerIp} />
              </section>
            )}

            <section className={`mt-5 grid gap-5 ${lowerCount >= 4 ? "md:grid-cols-2 2xl:grid-cols-4" : lowerCount === 3 ? "md:grid-cols-2 xl:grid-cols-3" : lowerCount === 2 ? "md:grid-cols-2" : ""}`}>
              {canViewUsers && <UsersByStatus scopedUsers={scopedUsers} />}
              {canViewReports && <DataUsageOverview scopedUsers={scopedUsers} />}
              {canViewUsers && <TopUsers scopedUsers={scopedUsers} />}
              <RecentEvents scopedUsers={scopedUsers} recentBatches={recentBatches} />
            </section>

            <footer className="mt-8 flex flex-col justify-between gap-3 border-t border-line py-5 text-xs text-muted sm:flex-row">
              <p>Signed in as {agent.name} · {agent.agentCode} · {agentTitleOf(agent)}</p>
              <p>HotspotPro Billing System © 2026</p>
            </footer>
          </main>
        </div>
      </div>

      {topUpOpen && <TopUpWalletModal agent={agent} onClose={() => setTopUpOpen(false)} />}
    </div>
  );
}
