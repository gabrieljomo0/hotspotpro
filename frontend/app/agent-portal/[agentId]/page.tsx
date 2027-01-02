"use client";

// An agent's own dashboard: the business dashboard with this agent's vouchers, customers and sales, showing what
// their permissions allow, plus what only agents have (wallet, commission, the resale rule, their managers).

import { use } from "react";
import { Wallet } from "lucide-react";

import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { ManagersSection } from "@/components/agent-portal/ManagersSection";
import { ResaleRuleBanner } from "@/components/agent-portal/ResaleRuleBanner";
import { getAgentSales } from "@/components/agent-portal/salesData";
import { useTopUp } from "@/components/agent-portal/topUp";
import { CommunityJoinBanner } from "@/components/community/Community";
import { settingsOf } from "@/components/dashboard/agents/agentSettings";
import { commissionFor } from "@/components/dashboard/agents/commission";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { DashboardHeader } from "@/components/dashboard/overview/DashboardHeader";
import { DashboardSections } from "@/components/dashboard/overview/DashboardSections";
import { QuickActionsGrid } from "@/components/dashboard/overview/QuickActionsGrid";
import { StatisticsGrid } from "@/components/dashboard/overview/StatisticsGrid";
import { sym } from "@/components/dashboard/shared/currency";
import type { AgentProfile } from "@/components/dashboard/shared/types";

/** The agent's money with the business. The business's own account has no wallet with itself. */
function AgentMoney({ agent }: { agent: AgentProfile }) {
  const { agents, salesVouchers, voucherBatches, packages, agentPayments } = useDashboard();
  const topUp = useTopUp();
  if (agent.isDefault) return null;
  const showCommission = settingsOf(agent).allowViewSalesCommission;
  const earned = showCommission ? commissionFor(agent.id, agent.commissionRatePercent ?? 0, getAgentSales(agent, agents, salesVouchers, voucherBatches, packages), agentPayments).earned : 0;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm">
      <span className="text-muted">Wallet <b className="ml-1 text-ink">{sym()} {agent.walletBalance.toLocaleString()}</b></span>
      {showCommission && <span className="text-muted" data-testid="commission-earned-card">Commission earned <b className="ml-1 text-ink">{sym()} {earned.toLocaleString(undefined, { maximumFractionDigits: 2 })}</b></span>}
      {agent.allowWalletTopUp && (
        <button type="button" onClick={topUp} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover"><Wallet size={13} /> Top up</button>
      )}
    </div>
  );
}

export default function AgentDashboardPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      render={(agent) => (
        <section className="w-full">
          <DashboardHeader extra={<AgentMoney agent={agent} />} />
          <ResaleRuleBanner agent={agent} />
          <CommunityJoinBanner title="Join our WhatsApp group" text="for new packages, prices and support." />
          <QuickActionsGrid />
          <StatisticsGrid />
          <DashboardSections />
          <ManagersSection agent={agent} />
        </section>
      )}
    />
  );
}
