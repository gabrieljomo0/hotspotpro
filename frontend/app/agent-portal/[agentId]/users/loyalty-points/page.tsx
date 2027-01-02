"use client";

// The business page, with this agent's part of the business (AgentView).

import { use } from "react";

import BusinessPage from "@/app/dashboards/users/loyalty-points/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentLoyaltyPointsPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="users.view"
      featureLabel="Loyalty Points"
      allow={(agent) => agent.permissions["users.viewLists"] !== "Denied"}
      render={() => <BusinessPage />}
    />
  );
}
