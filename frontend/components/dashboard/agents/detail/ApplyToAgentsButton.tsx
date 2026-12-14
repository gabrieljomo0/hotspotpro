"use client";

// "Apply to other agents": copy this agent's saved permissions or settings to every agent, or to the ones you tick.

import { useState } from "react";
import { Copy } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { AgentProfile } from "@/components/dashboard/shared/types";
import { ModalFrame } from "./ModalFrame";

export function ApplyToAgentsButton({ from, what, disabled }: { from: AgentProfile; what: "permissions" | "settings"; disabled?: boolean }) {
  const { agents, copyAgentSetup, routers } = useDashboard();
  const routerName = (ip: string | null) => (ip ? (routers.find((r) => r.ip === ip)?.name.split(" (")[0] ?? ip) : null);
  const sameRouter = (a: AgentProfile) => !!from.routerIp && a.routerIp === from.routerIp;
  const [open, setOpen] = useState(false);
  const others = agents.filter((a) => a.id !== from.id && !a.isDefault && a.status !== "Deactivated");
  const [picked, setPicked] = useState<string[]>([]);
  const all = others.length > 0 && picked.length === others.length;

  if (from.isDefault) return null;

  return (
    <>
      <button
        type="button"
        data-testid={`apply-${what}-to-agents`}
        disabled={disabled || others.length === 0}
        title={disabled ? "Save your changes first" : others.length === 0 ? "No other agents yet" : undefined}
        onClick={() => {
          // Nothing is ticked at first: you choose who gets it (one agent, the same router, or everyone).
          setPicked([]);
          setOpen(true);
        }}
        className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Copy size={15} />
        Apply to other agents
      </button>

      {open && (
        <ModalFrame
          title={`Apply ${from.name}'s ${what} to other agents`}
          subtitle={
            what === "permissions"
              ? "They get the same permissions, dashboard mode and wallet top-up setting."
              : "They get the same settings. Their own alert email, phone and your payout notes stay as they are."
          }
          onClose={() => setOpen(false)}
          testId="apply-to-agents-modal"
        >
          <div className="mb-3 flex flex-wrap gap-2" data-testid="apply-quick-picks">
            <button type="button" onClick={() => setPicked([])} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">
              None
            </button>
            {from.routerIp && (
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
                copyAgentSetup(from.id, picked, what);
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
