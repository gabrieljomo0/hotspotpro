"use client";

// The business page, with this agent's part of the business (AgentView).

import { use } from "react";

import BusinessPage from "@/app/dashboards/packages/create/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentCreatingpackagesPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="packages.create"
      featureLabel="Creating packages"
      render={() => <BusinessPage />}
    />
  );
}
