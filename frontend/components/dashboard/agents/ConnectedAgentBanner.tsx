"use client";

import Link from "next/link";
import { UserCircle2 } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";

export function ConnectedAgentBanner() {
  const { currentAgent } = useDashboard();

  return (
    <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-ink">
          <UserCircle2 size={18} />
        </div>
        <p className="text-sm text-ink-2">
          Connected to agent profile{" "}
          <strong className="text-ink">{currentAgent.name}</strong>{" "}
          <span className="text-xs text-muted">({currentAgent.role})</span>
        </p>
      </div>

      <Link
        href="/dashboards/agents"
        className="text-xs font-semibold text-ink hover:underline"
      >
        Switch agent
      </Link>
    </div>
  );
}
