"use client";

import { sym } from "@/components/dashboard/shared/currency";
import { useState } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { AgentLimits } from "@/components/dashboard/shared/types";

const LIMIT_FIELDS: Array<{ key: "dailySalesLimit" | "dailyVoucherLimit"; label: string; unit: string }> = [
  { key: "dailySalesLimit", label: "Value of vouchers a day", unit: "CUR" },
  { key: "dailyVoucherLimit", label: "Number of vouchers a day", unit: "vouchers" },
];

const NO_LIMITS: AgentLimits = { dailySalesLimit: 0, dailyVoucherLimit: 0, maxDevices: 0, maxConcurrentSessions: 0, creditLimit: 0, refundLimit: 0 };
/** Numbers saved before limits were enforced don't count: they show as no limit until saved here. */
const limitsOf = (limits?: AgentLimits) => (limits?.active ? limits : NO_LIMITS);

export default function LimitsPoliciesPage() {
  const { agents: everyone, updateAgentLimits } = useDashboard();
  const agents = everyone.filter((a) => !a.isDefault);
  const [chosenId, setSelectedAgentId] = useState("");
  const selectedAgent = agents.find((a) => a.id === chosenId) ?? agents[0];
  const [edited, setDraft] = useState<AgentLimits | null>(null);
  const draft = edited ?? limitsOf(selectedAgent?.limits);

  function handleSelect(id: string) {
    setSelectedAgentId(id);
    setDraft(null);
  }

  if (!selectedAgent) return <p className="text-sm text-muted">No agents yet. Add an agent first, then set their limits here.</p>;

  return (
    <section className="w-full">
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">
        Limits &amp; Policies
      </h2>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        The most vouchers an agent may make in 24 hours. 0 means no limit.
      </p>


      <label className="mb-5 block max-w-xs">
        <span className="mb-2 block text-xs font-semibold text-muted">
          Editing limits for
        </span>
        <select
          value={selectedAgent.id}
          onChange={(event) => handleSelect(event.target.value)}
          className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
        >
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
      </label>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LIMIT_FIELDS.map((field) => (
          <label key={field.key} className="block rounded-xl border border-line-soft bg-surface p-4">
            <span className="mb-2 block text-xs font-semibold text-muted">
              {field.label}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={draft[field.key]}
                onChange={(event) =>
                  setDraft({ ...draft, [field.key]: Math.max(0, Number(event.target.value) || 0) })
                }
                className="h-10 w-full rounded-lg border border-line px-3 text-sm outline-none focus:border-focus"
              />
              <span className="shrink-0 text-xs text-faint">{field.unit === "CUR" ? sym() : field.unit}</span>
            </div>
          </label>
        ))}
      </div>

      <button
        type="button"
        onClick={() => {
          updateAgentLimits(selectedAgent.id, { ...draft, active: true });
          setDraft(null);
        }}
        className="mt-6 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
      >
        Save Limits for {selectedAgent.name}
      </button>
    </section>
  );
}
