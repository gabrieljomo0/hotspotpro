"use client";

// The agents of one business, opened under its row.

import { Badge, quietButton } from "../ui";
import { PersonMenu, openPerson, type PersonRow, type Say } from "./PersonMenu";

export function AgentsUnder({ agents, say, reload }: { agents: PersonRow[]; say: Say; reload: () => unknown }) {
  return (
    <ul className="divide-y divide-line-soft text-sm" data-testid="agents-under">
      {agents.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-2">
          <span className="min-w-40 font-semibold text-ink">{a.name || "—"} <Badge tone={/^active$/i.test(a.status) ? "green" : /suspend/i.test(a.status) ? "red" : "amber"}>{a.status || "—"}</Badge></span>
          <span className="text-ink-2 [overflow-wrap:anywhere]">{[a.phone, a.email].filter(Boolean).join(" · ") || "No contact"}</span>
          {!!a.routers?.length && <span className="text-muted">Router: {a.routers.join(", ")}</span>}
          <span className="ml-auto flex items-center gap-2">
            <button type="button" className={`${quietButton} py-1.5!`} onClick={() => void openPerson(a).catch((e: Error) => say({ ok: false, text: e.message }))} data-testid="agent-open">Open portal</button>
            <PersonMenu person={a} say={say} reload={reload} inBusiness />
          </span>
        </li>
      ))}
    </ul>
  );
}
