"use client";

// Agents -> Agent Settings: the permissions and settings for ALL agents, plus portal & reselling and commission.
// One agent's own permissions and settings are on that agent's page (click their name).

import { useState } from "react";
import { useRouter } from "next/navigation";

import { MainHotspotSettings } from "../settings/MainHotspotSettings";
import { CommissionSettingsPanel } from "../settings/CommissionSettingsPanel";
import { ALL, AgentPermissionsBoard } from "./AgentPermissionsBoard";
import { AgentSettingsBoard } from "./AgentSettingsBoard";

type Part = "permissions" | "settings" | "portal" | "commission";
const PARTS: [Part, string][] = [["permissions", "Permissions"], ["settings", "Settings"], ["portal", "Portal & reselling"], ["commission", "Commission"]];

export function AgentSetupCenter() {
  const router = useRouter();
  const [part, setPart] = useState<Part>("permissions");
  const openAgent = (id: string) => router.push(`/dashboards/agents/${id}?tab=Settings`);

  return (
    <article className="min-w-0 rounded-2xl border border-line bg-surface" data-testid="agent-setup">
      <header className="border-b border-line-soft px-5 pt-4">
        <h3 className="text-lg font-bold text-ink">Settings for all agents</h3>
        <p className="text-xs text-muted">
          Every agent follows these, and new agents start with them. For one agent only, open that agent from All Agents and use their Settings and Permissions tabs.
        </p>
        <div className="mt-3 flex gap-1" role="tablist">
          {PARTS.map(([p, label]) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={part === p}
              data-testid={`setup-part-${p}`}
              onClick={() => setPart(p)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${part === p ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      <div className="p-5">
        {part === "permissions" && <AgentPermissionsBoard who={ALL} onPick={openAgent} />}
        {part === "settings" && <AgentSettingsBoard who={ALL} onPick={openAgent} />}
        {part === "portal" && (
          <MainHotspotSettings only={["agents"]} title="Agent portal and reselling" about="The agent portal, whether agents see voucher codes, and buying vouchers to resell. For all agents." />
        )}
        {part === "commission" && <CommissionSettingsPanel />}
      </div>
    </article>
  );
}
