"use client";

import { useState, type ReactNode } from "react";
import { LockKeyhole } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { NotFoundCard } from "@/components/dashboard/shared/ActionPageLayout";
import type { AgentProfile } from "@/components/dashboard/shared/types";

import { AnnouncementBar } from "@/components/AnnouncementBar";
import { ConfirmationDialog } from "@/components/dashboard/dialogs/ConfirmationDialog";
import { AgentView } from "./AgentView";
import { Sidebar } from "./Sidebar";
import { TopUpContext } from "./topUp";
import { Topbar } from "./Topbar";
import { useActAsAgent } from "./useActAsAgent";
import { TopUpWalletModal } from "./TopUpWalletModal";
import {
  accessBlockedMessage,
  agentDashboardOff,
  AGENT_DASHBOARD_OFF_MESSAGE,
  applyAgentRestrictions,
} from "@/components/dashboard/agents/agentSettings";
import { agentTitleOf } from "@/components/dashboard/shared/types";

export function AccessRestricted({ agent }: { agent: AgentProfile }) {
  const reason =
    agent.status === "Active" && agentDashboardOff(agent) ? AGENT_DASHBOARD_OFF_MESSAGE : accessBlockedMessage(agent.status);

  return (
    <div className="flex min-h-screen items-center justify-center bg-soft p-6">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-soft text-ink">
          <LockKeyhole size={22} />
        </div>
        <h1 className="mb-2 text-lg font-bold text-ink">Access Restricted</h1>
        <p className="text-sm text-muted">{reason}</p>
        <p className="mt-4 text-xs text-faint">
          {agent.status === "Pending"
            ? "You'll be able to sign in once admin approves your application."
            : "Contact admin to reactivate your access to this portal."}
        </p>
      </div>
    </div>
  );
}

// The frame around every page of an agent's dashboard: the business dashboard's own look, with the business pages
// inside given only this agent's part (AgentView).
function Shell({ agent, children }: { agent: AgentProfile; children: ReactNode }) {
  const { routers: physicalRouters, cloudGateways, businessLocations, mobileSidebarOpen, setMobileSidebarOpen, sidebarCollapsed, setSidebarCollapsed, confirmAction, cancelConfirmAction, confirmDialogAction } = useDashboard();
  // An agent can sell on a router or on a virtual gateway.
  const routers = [...physicalRouters, ...cloudGateways];
  const [topUpOpen, setTopUpOpen] = useState(false);
  const openTopUp = () => setTopUpOpen(true);

  const initials = agent.name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  const assignedRouter = routers.find((r) => r.ip === agent.routerIp);
  const site = assignedRouter?.siteId ? businessLocations.find((s) => s.id === assignedRouter.siteId) : null;

  return (
    <AgentView agent={agent}>
      <TopUpContext.Provider value={openTopUp}>
        <div className="flex min-h-screen text-ink">
          <div className="print:hidden">
            <Sidebar
              agent={agent}
              mobileOpen={mobileSidebarOpen}
              collapsed={sidebarCollapsed}
              onCloseMobile={() => setMobileSidebarOpen(false)}
              onToggleCollapse={() => setSidebarCollapsed((current) => !current)}
            />
          </div>

          <div className="h-screen min-w-0 flex-1 overflow-y-auto print:h-auto print:overflow-visible">
            <div className="print:hidden">
              <Topbar
                onOpenSidebar={() => setMobileSidebarOpen(true)}
                agent={agent}
                onOpenTopUp={openTopUp}
                agentId={agent.id}
                agentName={agent.name}
                agentInitials={initials}
                agentRole={agentTitleOf(agent)}
                routerName={assignedRouter ? assignedRouter.name.split(" (")[0] : agent.isDefault ? "All routers" : null}
                siteName={site?.name ?? assignedRouter?.name ?? "This Business"}
              />
              <AnnouncementBar audience="agents" />
            </div>
            <main className="p-4 md:p-6 print:p-0">{children}</main>
          </div>
        </div>

        {topUpOpen && <TopUpWalletModal agent={agent} onClose={() => setTopUpOpen(false)} />}
        <ConfirmationDialog confirmAction={confirmAction} onCancel={cancelConfirmAction} onConfirm={confirmDialogAction} />
      </TopUpContext.Provider>
    </AgentView>
  );
}

export function AgentPortalPage({
  agentId,
  permissionKey,
  featureLabel,
  allow,
  render,
}: {
  agentId: string;
  // If set, the page's content is hidden behind a "not enabled for your
  // account" notice unless the agent's own permissions allow it — same
  // rule as the main dashboard's sections.
  permissionKey?: string;
  featureLabel?: string;
  /** More than one permission key can say. */
  allow?: (agent: AgentProfile) => boolean;
  render: (agent: AgentProfile) => ReactNode;
}) {
  const { findAgent } = useDashboard();
  const storedAgent = findAgent(agentId);

  // Everything in this tab acts as this agent while their dashboard is open
  // (and only while their access is on).
  useActAsAgent(storedAgent && storedAgent.status === "Active" ? storedAgent.id : null);

  if (!storedAgent) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-soft-2 p-6">
        <NotFoundCard message="This agent may have been removed." backHref="/login" />
      </div>
    );
  }

  if (storedAgent.status !== "Active" || agentDashboardOff(storedAgent)) {
    return <AccessRestricted agent={storedAgent} />;
  }

  // What this agent can actually do: their own permissions, minus anything
  // you have switched off for them in their Settings.
  const agent = applyAgentRestrictions(storedAgent);

  if ((permissionKey && agent.permissions[permissionKey] !== "Allowed") || (allow && !allow(agent))) {
    return (
      <Shell agent={agent}>
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
          <LockKeyhole size={16} />
          {featureLabel ?? "This section"} isn&apos;t enabled for your account. Ask your admin to turn it on if you
          need it.
        </div>
      </Shell>
    );
  }

  return <Shell agent={agent}>{render(agent)}</Shell>;
}
