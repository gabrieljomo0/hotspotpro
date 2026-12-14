"use client";

// "Apply to agents": copy one agent's setup (on their page), or the default setup (on the agent list),
// to the agents you pick. It is copied once: changing anyone afterwards changes only them.

import { useState } from "react";
import { Copy } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { AgentProfile } from "@/components/dashboard/shared/types";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { ModalFrame } from "./ModalFrame";

type What = "settings" | "permissions";

export function ApplyToAgentsButton({ from, disabled, compact }: { from?: AgentProfile; disabled?: boolean; compact?: boolean }) {
  const { agents, copyAgentSetup, applyDefaultAgentSetup, routers } = useDashboard();
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState<What[]>(["settings", "permissions"]);
  const others = agents.filter((a) => a.id !== from?.id && !a.isDefault && a.status !== "Deactivated");
  const [picked, setPicked] = useState<string[]>([]);
  const all = others.length > 0 && picked.length === others.length;
  const routerName = (ip: string | null) => (ip ? (routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip) : null);
  const sameRouter = (a: AgentProfile) => !!from?.routerIp && a.routerIp === from.routerIp;
  const what = parts.length === 2 ? "both" : parts[0];

  if (from?.isDefault) return null;

  const label = from ? "Apply to agents" : "Apply default settings to…";

  return (
    <>
      <button
        type="button"
        data-testid={from ? "apply-to-agents" : "apply-defaults-to-agents"}
        disabled={disabled || others.length === 0}
        title={disabled ? "Save your changes first" : others.length === 0 ? "No other agents yet" : undefined}
        onClick={() => {
          setPicked([]);
          setParts(["settings", "permissions"]);
          setOpen(true);
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50 ${compact ? "h-9" : "py-2.5"}`}
      >
        <Copy size={15} />
        {label}
      </button>

      {open && (
        <ModalFrame
          title={from ? `Apply ${from.name}'s setup to other agents` : "Apply the default settings to agents"}
          subtitle={
            from
              ? "The agents you pick get the same, once. Changing any of them later changes only that agent."
              : "The agents you pick start again from the defaults, once. You can still change each one on their own page afterwards."
          }
          onClose={() => setOpen(false)}
          testId="apply-to-agents-modal"
        >
          <div className="mb-3 flex flex-wrap items-center gap-2" data-testid="apply-parts">
            <span className="text-xs font-bold uppercase tracking-wider text-faint">What</span>
            {(["settings", "permissions"] as const).map((p) => {
              const on = parts.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setParts((cur) => (on ? (cur.length > 1 ? cur.filter((x) => x !== p) : cur) : [...cur, p]))}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-focus bg-tint text-ink" : "border-line text-muted hover:bg-soft"}`}
                >
                  {p === "settings" ? "Settings" : "Permissions"}
                </button>
              );
            })}
            <InfoTip label="What gets copied">
              {from ? (
                <>
                  Settings: how they get vouchers, what they see, portal &amp; reselling, messages and alerts. Permissions: everything on their Permissions tab,
                  including Ready to work and their packages. Each agent keeps their own alert contacts, message numbers and payout notes.
                </>
              ) : (
                <>
                  Settings: they pay first, then make vouchers; they see their sales and routers; they follow your business portal &amp; reselling rules; no
                  sales summaries or alerts. Permissions: Ready to work. Each agent keeps their own alert contacts, message numbers and payout notes.
                </>
              )}
            </InfoTip>
          </div>

          <div className="mb-3 flex flex-wrap gap-2" data-testid="apply-quick-picks">
            <button type="button" onClick={() => setPicked([])} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">
              None
            </button>
            {from?.routerIp && (
              <button
                type="button"
                data-testid="apply-same-router"
                onClick={() => setPicked(others.filter(sameRouter).map((a) => a.id))}
                className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft"
              >
                Agents on {routerName(from.routerIp)} ({others.filter(sameRouter).length})
              </button>
            )}
            <button type="button" onClick={() => setPicked(others.map((a) => a.id))} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">
              All agents ({others.length})
            </button>
          </div>
          <label className="flex items-center gap-2 border-b border-line-soft pb-3 text-sm font-bold text-ink">
            <input type="checkbox" checked={all} onChange={() => setPicked(all ? [] : others.map((a) => a.id))} className="h-4 w-4" />
            All agents ({others.length})
          </label>
          <div className="max-h-72 divide-y divide-line-soft overflow-y-auto">
            {others.map((a) => (
              <label key={a.id} className="flex items-center gap-2 py-2.5 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={picked.includes(a.id)}
                  onChange={() => setPicked((p) => (p.includes(a.id) ? p.filter((id) => id !== a.id) : [...p, a.id]))}
                  className="h-4 w-4"
                />
                <span className="font-semibold">{a.name}</span>
                <span className="text-xs text-muted">{a.status}</span>
                {routerName(a.routerIp) && <span className="ml-auto text-xs text-faint">{routerName(a.routerIp)}</span>}
              </label>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink-2">
              Cancel
            </button>
            <button
              type="button"
              data-testid="apply-to-agents-confirm"
              disabled={picked.length === 0}
              onClick={() => {
                if (from) copyAgentSetup(from.id, picked, what);
                else applyDefaultAgentSetup(picked, what);
                setOpen(false);
              }}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40"
            >
              Apply to {picked.length} agent{picked.length === 1 ? "" : "s"}
            </button>
          </div>
        </ModalFrame>
      )}
    </>
  );
}
