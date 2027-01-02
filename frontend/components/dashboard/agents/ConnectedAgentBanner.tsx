"use client";

// Small pill: "Working as <agent> (<role>) · Change agent". Links to the Agents page to pick another.

import Link from "@/components/shared/AppLink";
import { ArrowLeftRight } from "lucide-react";

import { usePortal } from "@/components/shared/portalView";
import { useDashboard } from "../context/DashboardContext";

export function ConnectedAgentBanner({ className = "mb-4" }: { className?: string } = {}) {
  const { currentAgent } = useDashboard();
  const portal = usePortal();
  // In an agent's own dashboard it is always that agent (named at the top right), with nobody to change to.
  if (portal) return null;
  const initials = currentAgent.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className={className} data-testid="connected-agent">
      <Link
        href="/dashboards/agents"
        title="Sales and vouchers you make here are recorded under this agent. Click to pick a different agent."
        className="group inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 text-xs transition hover:border-line-strong hover:bg-soft"
      >
        <span className="shrink-0 pl-2 text-muted">Working as</span>
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-black text-on-primary">
          {initials || "A"}
        </span>
        <span className="truncate font-semibold text-ink">{currentAgent.name}</span>
        <span className="shrink-0 text-muted">({currentAgent.role})</span>
        <span className="flex shrink-0 items-center gap-1 border-l border-line pl-2 font-semibold text-muted group-hover:text-ink">
          <ArrowLeftRight size={12} />
          Change agent
        </span>
      </Link>
    </div>
  );
}
