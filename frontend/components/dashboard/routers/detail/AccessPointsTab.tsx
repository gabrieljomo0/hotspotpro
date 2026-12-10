"use client";

// This router's Access Points tab: which agents/resellers are assigned to
// work from this specific router.
import Link from "next/link";
import { ChevronRight, UserCog } from "lucide-react";

import type { AgentProfile } from "@/components/dashboard/shared/types";

export function AccessPointsTab({ assignedAgents }: { assignedAgents: AgentProfile[] }) {
  return (
    <article data-testid="assigned-agents" className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-2 border-b border-line-soft px-5 py-3.5">
        <UserCog size={16} className="text-ink" />
        <p className="text-sm font-bold text-ink">Agents on this router</p>
        <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-ink">{assignedAgents.length}</span>
        <Link href="/dashboards/agents" className="ml-auto text-xs font-semibold text-ink-2 hover:underline">
          All agents →
        </Link>
      </div>
      {assignedAgents.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-soft text-muted">
            <UserCog size={20} />
          </span>
          <p className="text-sm font-semibold text-ink">No agents assigned yet</p>
          <p className="text-xs text-muted">Assign a router to an agent from the agent&apos;s page.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line-soft">
          {assignedAgents.map((agent) => (
            <li key={agent.id}>
              <Link href={`/dashboards/agents/${encodeURIComponent(agent.id)}`} data-testid="assigned-agent-link" className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-soft-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-xs font-black text-ink">
                  {agent.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{agent.name}</span>
                  <span className="block text-xs text-muted">{agent.role}</span>
                </span>
                {agent.isDefault && <span className="rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold text-ink">Default agent</span>}
                <ChevronRight size={16} className="text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
