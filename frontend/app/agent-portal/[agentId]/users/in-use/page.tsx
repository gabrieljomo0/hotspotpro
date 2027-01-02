"use client";

// The business page, with this agent's part of the business (AgentView).

import { use } from "react";

import BusinessPage from "@/app/dashboards/users/in-use/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentVouchersinusePage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="users.view"
      featureLabel="Vouchers in use"
      allow={(agent) => agent.permissions["users.viewLists"] !== "Denied"}
      render={() => <BusinessPage />}
    />
  );
}
