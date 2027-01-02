"use client";

// The business's full form, for its own agent account; other agents use the pop-up on Vouchers.

import { use } from "react";

import BusinessPage from "@/app/dashboards/vouchers/create/page";
import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";

export default function AgentCreatevouchersPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="voucher.generate"
      featureLabel="Create vouchers"
      allow={(agent) => agent.isDefault === true}
      render={() => <BusinessPage />}
    />
  );
}
