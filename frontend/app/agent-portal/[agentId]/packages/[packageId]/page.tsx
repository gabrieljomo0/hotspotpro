"use client";

// The business page, with this agent's part of the business (AgentView).

import { use } from "react";

import BusinessPage from "@/app/dashboards/packages/[packageId]/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentPackagePage({ params }: { params: Promise<{ agentId: string; packageId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="packages.view"
      featureLabel="Package"
      render={() => <BusinessPage params={params} />}
    />
  );
}
