"use client";

// The main Agents page, kept simple. Two tabs:
//   * All Agents         — headline numbers, anything awaiting your decision,
//                          and a short list of your agents (their revenue and
//                          what they owe live here too)
//   * Agent Applications — everyone who applied on the captive portal, opened
//                          in full to check and decide
//   * Messages           — message all agents at once, or one agent
// "Add agent" in the header opens a window to add someone yourself. Everything
// else about an agent — settings, permissions, wallet, activity — is on their
// own page (View).

import { usePoll } from "@/components/chat/Chat";
import { ApplyToAgentsButton } from "@/components/dashboard/agents/detail/ApplyToAgentsButton";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { UserPlus } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import {
  AgentsMainTabs,
  opensAddAgent,
  parseAgentsTab,
  type AgentsMainTab,
} from "@/components/dashboard/agents/AgentsMainTabs";
import { AddAgentModal } from "@/components/dashboard/agents/AddAgentModal";
import { AllAgentsTab } from "@/components/dashboard/agents/directory/AllAgentsTab";
import { ApplicationsTab } from "@/components/dashboard/agents/directory/ApplicationsTab";
import { EditAgentModal } from "@/components/dashboard/agents/detail/EditAgentModal";
import { AgentMessagesBoard } from "@/components/chat/AgentMessagesBoard";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import type { AgentProfile } from "@/components/dashboard/shared/types";

function AgentDirectoryPage() {
  const { agents, approvalRequests } = useDashboard();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const addParam = searchParams.get("add");
  const [tab, setTabState] = useState<AgentsMainTab>(parseAgentsTab(tabParam));
  const [addOpen, setAddOpen] = useState(opensAddAgent(tabParam, addParam));
  const [editingId, setEditingId] = useState<string | null>(null);
  // Unread agent messages, shown on the Messages tab.
  const unread = usePoll<{ unread: number }>("/api/chat", 20000);

  // Follow the address bar when it changes while this page stays open — e.g.
  // clicking "Agents" in the sidebar while on another tab goes back to All
  // Agents, and a link to ?tab=applications opens that tab straight away.
  useEffect(() => {
    setTabState(parseAgentsTab(tabParam));
    if (opensAddAgent(tabParam, addParam)) setAddOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam, addParam]);

  // Keep the address bar in step with the tab, so a refresh, a bookmark or a
  // shared link reopens the same tab (without reloading anything).
  function setTab(next: AgentsMainTab) {
    setTabState(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "all") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  }

  function closeAdd() {
    setAddOpen(false);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("add");
      if (url.searchParams.get("tab") === "create") url.searchParams.delete("tab");
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  }

  const waitingApplications = approvalRequests.filter(
    (r) => r.type === "New Agent" && (r.status === "Pending" || r.status === "Under Review"),
  ).length;
  const editing: AgentProfile | undefined = editingId ? agents.find((a) => a.id === editingId) : undefined;

  return (
    <section className="w-full">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Agents</h2>
          <p className="flex max-w-2xl items-center gap-1.5 text-sm text-muted md:text-base">
            People who sell your vouchers and collect payments in the field.
            <InfoTip label="How agents work">
              Agents sign in to their own portal, sell vouchers for the router they are assigned to, and earn commission. Add one with Add agent, or
              approve people who apply on the captive portal under Agent Applications. Open an agent to change their wallet, commission or access.
              Each agent&apos;s permissions and settings are on their own page; Apply to agents there copies them to others, and Apply default settings here
              resets the agents you pick to the defaults. The Owner profile is always there and can&apos;t be deleted.
            </InfoTip>
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <UserPlus size={15} />
            Add agent
          </button>
          <ApplyToAgentsButton compact />
          <div className="flex flex-wrap justify-end gap-1.5">
            {[
              { href: "/dashboards/revenue/reports#agents", label: "Sales report" },
              { href: "/dashboards/agents/performance", label: "Performance" },
              { href: "/dashboards/agents/audit", label: "Activity & audit" },
              { href: "/dashboards/agents/devices", label: "Devices" },
              { href: "/dashboards/agents/security", label: "Passwords & security" },
              { href: "/dashboards/agents/tickets", label: "Support tickets", testId: "agent-tickets-link" },
            ].map((l) => (
              <Link key={l.href} href={l.href} data-testid={l.testId} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">
                {l.label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <AgentsMainTabs active={tab} onChange={setTab} applicationsCount={waitingApplications} unreadMessages={unread.data?.unread ?? 0} />

      {tab === "all" && (
        <>
          <AllAgentsTab onEdit={(agent) => setEditingId(agent.id)} onOpenApplications={() => setTab("applications")} />
        </>
      )}
      {tab === "applications" && <ApplicationsTab />}
      {tab === "messages" && (
        <div data-testid="agent-messages-tab">
          <AgentMessagesBoard />
        </div>
      )}

      {addOpen && <AddAgentModal onClose={closeAdd} />}
      {editing && <EditAgentModal agent={editing} onClose={() => setEditingId(null)} />}
    </section>
  );
}

// useSearchParams needs a Suspense boundary for the page to build for
// production.
export default function AgentsPage() {
  return (
    <Suspense fallback={null}>
      <AgentDirectoryPage />
    </Suspense>
  );
}
