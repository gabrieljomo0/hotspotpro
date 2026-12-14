"use client";

// Agents -> Agent Settings -> Permissions.
// "All agents": one set of permissions every agent follows (new agents start with it too).
// Pick an agent to give them their own; they then keep it until put back on the all-agents set.
// The account owner always has everything and is not listed.

import { useState } from "react";
import { ShieldCheck } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";
import type { AgentPermissions } from "../shared/types";
import { PERMISSION_PRESETS } from "./permissionSchema";
import { PermissionEditor } from "./PermissionEditor";

const ALL = "__all";

export function AgentPermissionsBoard() {
  const { agents, permissionDefaults, saveDefaultPermissions, setOwnAgentPermissions, followDefaultPermissions } = useDashboard();
  const people = agents.filter((a) => !a.isDefault);
  const own = new Set(permissionDefaults?.own ?? []);
  const [who, setWho] = useState(ALL);
  const [draft, setDraft] = useState<{ permissions: AgentPermissions; wallet: boolean } | null>(null);

  const agent = who === ALL ? undefined : people.find((a) => a.id === who);
  const saved =
    who === ALL
      ? { permissions: permissionDefaults?.permissions ?? { ...PERMISSION_PRESETS["Sales Agent"] }, wallet: permissionDefaults?.allowWalletTopUp ?? false }
      : { permissions: agent?.permissions ?? {}, wallet: agent?.allowWalletTopUp ?? false };
  const shown = draft ?? saved;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const following = people.filter((a) => !own.has(a.id));
  const allowedCount = Object.values(shown.permissions).filter((v) => v === "Allowed").length;

  function pick(next: string) {
    setWho(next);
    setDraft(null);
  }
  function save() {
    if (who === ALL) saveDefaultPermissions(shown.permissions, shown.wallet);
    else if (agent) setOwnAgentPermissions(agent.id, shown.permissions, shown.wallet);
    setDraft(null);
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-5" data-testid="agent-permissions-board">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-bold text-ink">
          <ShieldCheck size={18} /> Agent permissions
          <InfoTip label="About agent permissions">
            Set what agents may see and do in their own dashboard. &quot;All agents&quot; applies to every agent and to new agents. Choose one agent to give
            them their own permissions instead. Agents cannot change their own permissions. The account owner always has full access.
          </InfoTip>
        </h3>
        <select
          value={who}
          onChange={(e) => pick(e.target.value)}
          aria-label="Whose permissions"
          data-testid="permissions-who"
          className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink"
        >
          <option value={ALL}>All agents ({following.length})</option>
          {people.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {own.has(a.id) ? " · own permissions" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        {who === ALL ? (
          <>
            <span>
              Applies to {following.length} agent{following.length === 1 ? "" : "s"} and every new agent.
            </span>
            {own.size > 0 && (
              <span>
                {own.size} with their own:{" "}
                {people
                  .filter((a) => own.has(a.id))
                  .map((a) => (
                    <button key={a.id} type="button" onClick={() => pick(a.id)} className="font-semibold text-ink hover:underline">
                      {a.name}
                    </button>
                  ))
                  .reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, ", ", el] : [el]), [])}
              </span>
            )}
          </>
        ) : agent ? (
          own.has(agent.id) ? (
            <>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">Own permissions</span>
              <button type="button" onClick={() => { followDefaultPermissions(agent.id); setDraft(null); }} className="font-semibold text-ink hover:underline" data-testid="follow-all">
                Use the all-agents permissions again
              </button>
            </>
          ) : (
            <span className="rounded-full bg-soft px-2 py-0.5 font-semibold text-ink-2">Follows all agents. Saving here gives {agent.name} their own.</span>
          )
        ) : null}
        <span className="ml-auto">{allowedCount} allowed</span>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-ink">Allow wallet top-up</p>
          <p className="text-xs text-muted">Agents can add money to their own wallet.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={shown.wallet}
          aria-label="Allow wallet top-up"
          onClick={() => setDraft({ ...shown, wallet: !shown.wallet })}
          className="relative h-6 w-11 shrink-0 rounded-full transition"
          style={{ background: shown.wallet ? "#10b981" : "var(--hp-line-strong, #d4d4d4)" }}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${shown.wallet ? "translate-x-[22px]" : "translate-x-0.5"}`} />
        </button>
      </div>

      <div className="mt-3">
        <PermissionEditor value={shown.permissions} onChange={(permissions) => setDraft({ ...shown, permissions })} />
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <button type="button" disabled={!dirty} onClick={() => setDraft(null)} className="rounded-xl border border-line-strong px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40">
          Cancel
        </button>
        <button type="button" disabled={!dirty} onClick={save} data-testid="permissions-save" className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
          {who === ALL ? `Save for all agents` : `Save for ${agent?.name ?? "agent"}`}
        </button>
      </div>
    </article>
  );
}
