"use client";

// The business page, with this agent's part of the business (AgentView).

import { use } from "react";

import BusinessPage from "@/app/dashboards/vouchers/tracking/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentVoucherreportPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="voucher.view"
      featureLabel="Voucher report"
      render={() => <BusinessPage />}
    />
  );
}
