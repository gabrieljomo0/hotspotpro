"use client";

// Agents -> Agent Settings. Left: who ("All agents", or one agent). Right: their Permissions and Settings.
// "All agents" also holds the agent portal and reselling rules and commission, which are for everyone.

import { useState } from "react";
import { Users } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { MainHotspotSettings } from "../settings/MainHotspotSettings";
import { CommissionSettingsPanel } from "../settings/CommissionSettingsPanel";
import { ALL, AgentPermissionsBoard } from "./AgentPermissionsBoard";
import { AgentSettingsBoard } from "./AgentSettingsBoard";

type Part = "permissions" | "settings" | "portal" | "commission";

export function AgentSetupCenter() {
  const { agents, permissionDefaults, settingsDefaults } = useDashboard();
  const people = agents.filter((a) => !a.isDefault);
  const [who, setWho] = useState(ALL);
  const [part, setPart] = useState<Part>("permissions");
  const ownPerm = new Set(permissionDefaults?.own ?? []);
  const ownSet = new Set(settingsDefaults?.own ?? []);
  const agent = people.find((a) => a.id === who);
  const parts: [Part, string][] = who === ALL
    ? [["permissions", "Permissions"], ["settings", "Settings"], ["portal", "Portal & reselling"], ["commission", "Commission"]]
    : [["permissions", "Permissions"], ["settings", "Settings"]];
  const current = parts.some(([p]) => p === part) ? part : "permissions";
  const pick = (next: string) => setWho(next);

  return (
    <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]" data-testid="agent-setup">
      {/* Who */}
      <nav aria-label="Whose settings" className="h-fit rounded-2xl border border-line bg-surface p-2 lg:sticky lg:top-4">
        <button
          type="button"
          onClick={() => pick(ALL)}
          data-testid="who-all"
          className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-bold ${who === ALL ? "bg-soft text-ink ring-1 ring-line-strong" : "text-ink-2 hover:bg-soft"}`}
        >
          <Users size={16} /> All agents
        </button>
        <p className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-faint">One agent</p>
        <div className="max-h-[60vh] overflow-y-auto">
          {people.length === 0 && <p className="px-3 py-2 text-xs text-faint">No agents yet.</p>}
          {people.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => pick(a.id)}
              data-testid={`who-${a.id}`}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm ${who === a.id ? "bg-soft font-bold text-ink ring-1 ring-line-strong" : "text-ink-2 hover:bg-soft"}`}
            >
              <span className="truncate">{a.name}</span>
              {(ownPerm.has(a.id) || ownSet.has(a.id)) && <span className="shrink-0 rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800" title="Has their own permissions or settings">own</span>}
            </button>
          ))}
        </div>
      </nav>

      {/* Their permissions and settings */}
      <article className="min-w-0 rounded-2xl border border-line bg-surface">
        <header className="border-b border-line-soft px-5 pt-4">
          <h3 className="text-lg font-bold text-ink">{who === ALL ? "All agents" : agent?.name ?? "Agent"}</h3>
          <p className="text-xs text-muted">{who === ALL ? "Every agent follows these unless they have their own." : agent?.phone || "No phone number"}</p>
          <div className="mt-3 flex gap-1" role="tablist">
            {parts.map(([p, label]) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={current === p}
                data-testid={`setup-part-${p}`}
                onClick={() => setPart(p)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${current === p ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </header>
        <div className="p-5">
          {current === "permissions" && <AgentPermissionsBoard who={who} onPick={pick} />}
          {current === "settings" && <AgentSettingsBoard who={who} onPick={pick} />}
          {current === "portal" && (
            <MainHotspotSettings only={["agents"]} title="Agent portal and reselling" about="The agent portal, whether agents see voucher codes, and buying vouchers to resell. For all agents." />
          )}
          {current === "commission" && <CommissionSettingsPanel />}
        </div>
      </article>
    </div>
  );
}
