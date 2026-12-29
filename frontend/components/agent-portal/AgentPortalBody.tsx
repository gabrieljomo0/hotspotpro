"use client";
import { madeByAgent } from "@/components/dashboard/agents/agentOwns";

// The actual visual layout of the agent dashboard — sidebar, topbar,
// summary cards, tables and charts. Pulled out of app/agent-portal/[agentId]/
// so the exact same rendering can be reused for a real agent (looked up by
// ID) and for a static, no-agent-required preview an installer/admin can
// open before anyone's actually been dispatched.

import { sym } from "@/components/dashboard/shared/currency";
import { useState } from "react";
import { Lock } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { AgentProfile } from "@/components/dashboard/shared/types";

import { Sidebar } from "@/components/agent-portal/Sidebar";
import { SalesOverview } from "@/components/agent-portal/SalesOverview";
import { defaultPeriod, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";
import { RevenuePeriodPicker } from "@/components/dashboard/agents/directory/RevenueFilter";
import { ResaleRuleBanner } from "@/components/agent-portal/ResaleRuleBanner";
import { Topbar } from "@/components/agent-portal/Topbar";
import { SummaryCards } from "@/components/agent-portal/SummaryCards";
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
import { getAgentSales } from "@/components/agent-portal/salesData";
import { commissionFor } from "@/components/dashboard/agents/commission";
import { getAgentUsers } from "@/components/agent-portal/realData";
import { applyAgentRestrictions, settingsOf } from "@/components/dashboard/agents/agentSettings";
import { Wallet as WalletIcon } from "lucide-react";
import { agentTitleOf } from "@/components/dashboard/shared/types";

// A small "locked" placeholder shown in place of a section the agent's
// own admin hasn't given them permission to see — so what's visible here
// always tracks what's actually been allowed on the admin side.
function RestrictedNotice({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface p-6 text-sm text-faint">
      <Lock size={16} />
      {label} isn&apos;t enabled for your account. Ask your admin to turn it on if you need it.
    </div>
  );
}

export function AgentPortalBody({ agent: storedAgent }: { agent: AgentProfile }) {
  const { routers: physicalRouters, cloudGateways, businessLocations, users, voucherBatches, vouchers, salesVouchers, agents, packages, agentPayments } = useDashboard();
  // An agent can sell on a router or on a virtual gateway.
  const routers = [...physicalRouters, ...cloudGateways];

  // What this agent can actually do: their own permissions, minus anything
  // you have switched off for them in their Settings.
  const agent = applyAgentRestrictions(storedAgent);
  const agentSettings = settingsOf(storedAgent);
  const showCommission = agentSettings.allowViewSalesCommission;
  // Everything earned so far, from their own sales (the same sum the owner pays by).
  const earnedCommission = showCommission
    ? commissionFor(agent.id, agent.commissionRatePercent ?? 0, getAgentSales(agent, agents, salesVouchers, voucherBatches, packages), agentPayments).earned
    : 0;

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
  // Only the agent's own customers (signed in with this agent's vouchers), not the whole router.
  const scopedUsers = getAgentUsers(users, vouchers, voucherBatches, agent);
  const recentBatches = voucherBatches.filter(
    (b) =>
      madeByAgent(b, agent.id) ||
      (agent.permissions["voucher.viewAssignedByAdmin"] === "Allowed" && b.assignedAgentIds.includes(agent.id)),
  );

  // Permission-gated visibility — exactly what the admin has allowed for
  // this agent's role/custom permissions, nothing more.
  // Who is on the agent's own router (live users, connection activity, users by status, top users)
  // is part of their home by default: on with "View own KPIs", which every agent starts with, or with
  // either users permission. Disconnect / block keep their own permissions inside the table.
  const ownKpis = agent.permissions["dashboard.viewOwnKpis"] !== "Denied";
  const canViewUsers = ownKpis || agent.permissions["users.view"] === "Allowed" || agent.permissions["users.viewSessions"] === "Allowed";
  const canViewSessions = canViewUsers;
  const canSeeSales = agent.permissions["sales.viewOwn"] === "Allowed";
  const [salesPeriod, setSalesPeriod] = useState<RevenuePeriod>(() => defaultPeriod());
  const canViewReports = agent.permissions["reports.view"] === "Allowed";

  return (
    <div className="min-h-screen bg-soft text-ink">
      <CommunityJoinBanner title="Join our WhatsApp group" text="for new packages, prices and support." />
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

            <div className="mb-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div>
                <h1 className="text-2xl font-black md:text-3xl">
                  Welcome back, {agent.name.split(" ")[0]}! 👋
                </h1>
                <p className="mt-2 text-sm text-muted">
                  {agent.status}
                </p>
              </div>

              <div className="flex flex-col gap-3 lg:items-end">
              <div className="flex flex-wrap gap-3">
                <div className="rounded-xl bg-surface px-4 py-2.5">
                  <p className="text-[10px] text-muted">Wallet</p>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-black text-ink">
                      {sym()} {agent.walletBalance.toLocaleString()}
                    </p>
                    {agent.allowWalletTopUp && (
                      <button
                        type="button"
                        onClick={() => setTopUpOpen(true)}
                        className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-on-primary hover:bg-primary-hover"
                      >
                        <WalletIcon size={10} />
                        Top Up
                      </button>
                    )}
                  </div>
                </div>
                {showCommission && (
                  <div
                    data-testid="commission-earned-card"
                    className="rounded-xl bg-surface px-4 py-2.5"
                  >
                    <p className="text-[10px] text-muted">Commission Earned</p>
                    <p className="text-sm font-black text-ink">
                      {sym()} {earnedCommission.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </p>
                  </div>
                )}
              </div>
              {/* The dates for the sales card, on its own under the wallet (as on the business dashboard). */}
              {canSeeSales && (
                <RevenuePeriodPicker
                  period={salesPeriod}
                  onChange={(next) => setSalesPeriod({ ...next, timeFrom: "", timeTo: "" })}
                  align="end"
                  testId="sales-period"
                />
              )}
              </div>
            </div>

            <SummaryCards
              scopedUsers={scopedUsers}
              salesCard={
                canSeeSales ? <SalesOverview agent={agent} period={salesPeriod} /> : null
              }
            />

            {/* Both render nothing (return null) unless they apply to this
                specific agent — safe to always include. */}
            <ManagersSection agent={agent} />
            <AdminVouchersSection agent={agent} />

            <section className="mt-5 grid gap-5 2xl:grid-cols-[1.8fr_0.9fr]">
              {canViewSessions ? (
                <LiveUsersTable scopedUsers={scopedUsers} agent={agent} />
              ) : (
                <RestrictedNotice label="Live user sessions" />
              )}
              {canViewSessions ? (
                <ConnectionActivity scopedUsers={scopedUsers} routerIp={agent.routerIp} />
              ) : (
                <RestrictedNotice label="Connection activity" />
              )}
            </section>

            <section className="mt-5 grid gap-5 md:grid-cols-2 2xl:grid-cols-[1fr_1.05fr_0.9fr_1.15fr]">
              {canViewUsers ? <UsersByStatus scopedUsers={scopedUsers} /> : <RestrictedNotice label="Users by status" />}
              {canViewReports ? <DataUsageOverview scopedUsers={scopedUsers} /> : <RestrictedNotice label="Data usage reports" />}
              {canViewUsers ? <TopUsers scopedUsers={scopedUsers} /> : <RestrictedNotice label="Top users" />}
              <RecentEvents scopedUsers={scopedUsers} recentBatches={recentBatches} agentId={agent.id} />
            </section>

            <footer className="mt-8 flex flex-col justify-between gap-3 border-t py-5 text-xs text-muted sm:flex-row">
              <p>Signed in as {agent.name} ({agentTitleOf(agent)})</p>
              <p>HotspotPro Billing System © {new Date().getFullYear()}</p>
            </footer>
          </main>
        </div>
      </div>

      {topUpOpen && <TopUpWalletModal agent={agent} onClose={() => setTopUpOpen(false)} />}
    </div>
  );
}
