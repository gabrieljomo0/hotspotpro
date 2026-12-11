"use client";

import { useState } from "react";
import { History } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { PeriodPicker, newPeriod, parseWhen, selBounds, selLabel, within, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { BackLink } from "@/components/dashboard/shared/BackLink";

export default function AgentAuditPage() {
  const { activityLog, agents } = useDashboard();
  const [agentFilter, setAgentFilter] = useState("All");
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("all"));
  const [nowMs] = useState(() => Date.now());
  const range = selBounds(period, nowMs, 0);

  const agentEvents = activityLog.filter((entry) => entry.category === "Agent");
  const visible = agentEvents.filter(
    (entry) =>
      (agentFilter === "All" || entry.message.includes(agentFilter)) &&
      within(parseWhen(entry.timestamp), range.start, range.end, period.id === "all"),
  );

  return (
    <section className="w-full">
      <BackLink />
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">
        Activity &amp; Audit
      </h2>
      <p className="mb-6 max-w-2xl text-sm text-muted md:text-base">
        An immutable trail of every important agent action — logins, resets,
        permission changes, approvals, suspensions, and wallet adjustments.
      </p>


      <div className="mb-4 flex flex-col gap-3">
        <PeriodPicker value={period} onChange={setPeriod} nowMs={nowMs} align="start" testId="agent-audit-period" />
        <select
          value={agentFilter}
          onChange={(event) => setAgentFilter(event.target.value)}
          className="h-10 w-fit rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
        >
          <option value="All">All Agents</option>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.name}>
              {agent.name}
            </option>
          ))}
        </select>
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
        {visible.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-faint">
            {agentEvents.length === 0 ? "No agent activity recorded yet." : `No agent activity in this period (${selLabel(period, nowMs)}).`}
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-xs text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">When</th>
                <th className="px-5 py-3 font-semibold">Event</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((entry) => (
                <tr key={entry.id} className="border-t border-line-soft">
                  <td className="whitespace-nowrap px-5 py-3 text-muted">{entry.timestamp}</td>
                  <td className="px-5 py-3 text-ink">
                    <span className="inline-flex items-center gap-2">
                      <History size={13} className="text-faint" />
                      {entry.message}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </section>
  );
}
