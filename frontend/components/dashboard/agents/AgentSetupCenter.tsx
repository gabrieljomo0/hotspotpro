"use client";

// Agents -> Agent Settings. Left: who ("All agents", or one agent). Right: their Permissions and Settings.
// "All agents" also holds the agent portal and reselling rules and commission, which are for everyone.

import { useState } from "react";
import { User, Users } from "lucide-react";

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
    <div className="space-y-4" data-testid="agent-setup">
      {/* Whose: all agents, or one agent */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3" role="radiogroup" aria-label="Whose settings">
        <div className="inline-flex rounded-xl bg-soft p-1">
          <button
            type="button"
            role="radio"
            aria-checked={who === ALL}
            onClick={() => pick(ALL)}
            data-testid="who-all"
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold ${who === ALL ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            <Users size={15} /> All agents
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={who !== ALL}
            disabled={people.length === 0}
            onClick={() => who === ALL && people[0] && pick(people[0].id)}
            data-testid="who-one"
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-40 ${who !== ALL ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            <User size={15} /> One agent
          </button>
        </div>
        {who !== ALL && (
          <select
            value={who}
            onChange={(e) => pick(e.target.value)}
            aria-label="Agent"
            data-testid="who-agent"
            className="h-10 min-w-[200px] rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink"
          >
            {people.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {ownPerm.has(a.id) || ownSet.has(a.id) ? " (own)" : ""}
              </option>
            ))}
          </select>
        )}
        <span className="text-xs text-muted">
          {who === ALL ? "Every agent follows these unless they have their own." : "Changes here are for this agent only."}
        </span>
      </div>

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
