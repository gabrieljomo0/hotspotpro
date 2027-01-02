"use client";

// The business page, with this agent's part of the business (AgentView).

import { use } from "react";

import BusinessPage from "@/app/dashboards/vouchers/batch/[batchId]/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentVoucherbatchPage({ params }: { params: Promise<{ agentId: string; batchId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="voucher.view"
      featureLabel="Voucher batch"
      render={() => <BusinessPage params={params} />}
    />
  );
}
