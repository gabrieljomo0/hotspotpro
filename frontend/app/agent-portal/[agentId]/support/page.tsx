"use client";

// Agent -> Support Tickets: questions for the HotspotPro team. A ticket goes straight to the super admin
// (Super admin -> Help tickets, marked with the agent's name); replies, pictures, voice notes and video
// calls show here. The agent sees only their own tickets.

import { use } from "react";

import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { TicketDesk } from "@/components/chat/TicketDesk";

export default function AgentSupportPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return (
    <AgentPortalPage
      agentId={agentId}
      permissionKey="supportTickets.view"
      featureLabel="Support Tickets"
      render={() => (
        <section data-testid="agent-support">
          <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl">Support Tickets</h1>
          <p className="mb-5 mt-1 text-sm text-muted">Ask the HotspotPro team for help. They reply here.</p>
          <TicketDesk side="owner" />
        </section>
      )}
    />
  );
}
