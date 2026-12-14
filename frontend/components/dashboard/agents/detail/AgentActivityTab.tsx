"use client";

// Agent page -> Activity: everything that happened with this agent, newest first, without opening their dashboard.
// What they did (recorded on the server when they sign in or save), what the admin did for them,
// vouchers their customers used, and money you collected from them.

import { useEffect, useMemo, useState } from "react";
import { Banknote, Search, Ticket, User, UserCog } from "lucide-react";

import type { ActivityLogEntry, Voucher } from "../../shared/types";
import type { AgentCollection } from "../agentLedger";
import { sym } from "../../shared/currency";
import { useMe } from "../../shared/useMe";

type Who = "agent" | "you" | "customer" | "money";
type Event = { id: string; at: number; who: Who; text: string; area: string };
type ServerEntry = { id: string; agentId: string; at: number; area: string; text: string };

const WHO: Record<Who, { label: string; icon: typeof User; color: string }> = {
  agent: { label: "Agent", icon: User, color: "#2563eb" },
  you: { label: "Admin", icon: UserCog, color: "#7c3aed" },
  customer: { label: "Customers", icon: Ticket, color: "#059669" },
  money: { label: "Money", icon: Banknote, color: "#d97706" },
};

/** "Kofi (agent)", "Ama (admin)": names instead of "Agent" / "You". */
function whoLabel(k: Who, agentName: string, adminName?: string) {
  if (k === "agent") return agentName;
  if (k === "you") return adminName ? `${adminName} (admin)` : "Admin";
  return WHO[k].label;
}

const parseStamp = (s: string) => {
  const t = Date.parse(s.replace(",", ""));
  return Number.isNaN(t) ? 0 : t;
};
const dayOf = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeOf = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function AgentActivityTab({
  agentId,
  agentName,
  log,
  held,
  collections,
}: {
  agentId: string;
  agentName: string;
  log: ActivityLogEntry[];
  held: Voucher[];
  collections: AgentCollection[];
}) {
  const me = useMe();
  const [server, setServer] = useState<ServerEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<"all" | Who>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(60);

  useEffect(() => {
    let stop = false;
    fetch("/api/state/agentActivity", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { value?: ServerEntry[] } | null) => {
        if (stop) return;
        setServer(Array.isArray(d?.value) ? d.value : []);
        setLoaded(true);
      })
      .catch(() => !stop && setLoaded(true));
    return () => {
      stop = true;
    };
  }, []);

  const events = useMemo(() => {
    const out: Event[] = [];
    server.filter((e) => e.agentId === agentId).forEach((e) => out.push({ id: e.id, at: e.at, who: "agent", text: e.text, area: e.area }));
    log.forEach((e) => out.push({ id: e.id, at: parseStamp(e.timestamp), who: "you", text: e.message, area: e.category }));
    held
      .filter((v) => v.status === "Used")
      .forEach((v) =>
        out.push({
          id: `used-${v.code}`,
          at: v.usedAtMs ?? v.activatedAtMs ?? v.generatedAtMs,
          who: "customer",
          text: `Voucher ${v.code} (${v.packageName}) used${v.redeemerPhone ? ` by ${v.redeemerPhone}` : " by a customer"}`,
          area: "Vouchers",
        }),
      );
    collections.forEach((c) =>
      out.push({
        id: c.id,
        at: c.collectedOnMs,
        who: "money",
        text: `${sym()} ${c.amount.toLocaleString()} collected from ${agentName} (${c.method}${c.reference ? `, ${c.reference}` : ""})${c.note ? ` — ${c.note}` : ""}`,
        area: "Collections",
      }),
    );
    return out.sort((a, b) => b.at - a.at);
  }, [server, log, held, collections, agentId, agentName]);

  const q = query.trim().toLowerCase();
  const visible = events.filter((e) => (filter === "all" || e.who === filter) && (!q || e.text.toLowerCase().includes(q) || e.area.toLowerCase().includes(q)));
  const counts = events.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.who]: (acc[e.who] ?? 0) + 1 }), {});

  const page = visible.slice(0, shown);
  return (
    <div className="space-y-4" data-testid="agent-activity">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg bg-soft p-1" role="radiogroup" aria-label="Show">
          {(["all", "agent", "you", "customer", "money"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={filter === k}
              data-testid={`activity-filter-${k}`}
              onClick={() => setFilter(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${filter === k ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
            >
              {k === "all" ? "Everything" : whoLabel(k, agentName, me?.name)} <span className="opacity-60">{k === "all" ? events.length : counts[k] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search activity" aria-label="Search activity" className="h-9 w-56 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus" />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-5 py-8 text-center text-sm text-faint">
          {loaded ? "Nothing here yet. Sign-ins, vouchers they make or sell, and changes they save will show here." : "Loading…"}
        </p>
      ) : (
        <ol className="overflow-hidden rounded-2xl border border-line bg-surface">
          {page.map((e, i) => {
            const day = e.at ? dayOf(e.at) : "Earlier";
            const prev = page[i - 1];
            const head = !prev || (prev.at ? dayOf(prev.at) : "Earlier") !== day;
            const W = WHO[e.who];
            return (
              <li key={e.id}>
                {head && <p className="border-b border-line-soft bg-soft px-5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-faint">{day}</p>}
                <div className="flex items-start gap-3 border-b border-line-soft px-5 py-3 last:border-0">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={{ background: `${W.color}1a`, color: W.color }}>
                    <W.icon size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">{e.text}</p>
                    <p className="text-xs text-muted">
                      {whoLabel(e.who, agentName, me?.name)} · {e.area}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted">{e.at ? timeOf(e.at) : ""}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {visible.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + 100)} className="w-full rounded-xl border border-line py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft">
          Show more ({visible.length - shown} left)
        </button>
      )}
    </div>
  );
}
