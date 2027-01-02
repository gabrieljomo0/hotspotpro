"use client";

// The business Help & Support page, with this agent's own tickets.

import { use } from "react";

import BusinessPage from "@/app/dashboards/support/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentSupportPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return <AgentPortalPage agentId={agentId} permissionKey="supportTickets.view" featureLabel="Support Tickets" render={() => <BusinessPage />} />;
}
