"use client";

// The business page, with this agent's part of the business (AgentView).

import { use } from "react";

import BusinessPage from "@/app/dashboards/users/inactive/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentInactiveUsersPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="users.view"
      featureLabel="Inactive Users"
      allow={(agent) => agent.permissions["users.viewLists"] !== "Denied"}
      render={() => <BusinessPage />}
    />
  );
}
