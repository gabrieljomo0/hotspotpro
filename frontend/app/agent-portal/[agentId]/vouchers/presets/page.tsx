"use client";

// The business page, with this agent's part of the business (AgentView).

import { use } from "react";

import BusinessPage from "@/app/dashboards/vouchers/presets/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentVoucherpresetsPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="voucher.presets"
      featureLabel="Voucher presets"
      render={() => <BusinessPage />}
    />
  );
}
