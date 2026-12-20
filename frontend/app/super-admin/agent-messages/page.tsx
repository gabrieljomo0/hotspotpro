"use client";

// Super admin -> Agent messages: what agents and their businesses write to each other, across every
// business. Read only: the business answers its own agents; this page lets you see what is being said.

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { ChatThread, usePoll, when, type ChatMessage } from "@/components/chat/Chat";
import { inputClass } from "../ui";

type Row = { tenantId: string; business: string; agentId: string; agentName: string; count: number; last: ChatMessage };

export default function SuperAgentMessagesPage() {
  const { data, error } = usePoll<{ threads: Row[] }>("/api/super/agent-chats", 15000);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Row | null>(null);
  const thread = usePoll<{ messages: ChatMessage[] }>(
    open ? `/api/super/agent-chats?tenant=${encodeURIComponent(open.tenantId)}&agent=${encodeURIComponent(open.agentId)}` : null,
    8000,
  );
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.threads ?? []).filter((r) => !q || `${r.business} ${r.agentName}`.toLowerCase().includes(q));
  }, [data, query]);

  return (
    <section className="space-y-4" data-testid="super-agent-messages">
      <div>
        <h1 className="text-2xl font-black text-ink">Agent messages</h1>
        <p className="mt-1 text-sm text-muted">What agents and their businesses write to each other. Read only.</p>
      </div>
      <div className="grid overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="border-b border-line-soft lg:border-b-0 lg:border-r">
          <div className="border-b border-line-soft p-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search business or agent" className={`${inputClass} pl-8`} />
            </div>
          </div>
          {error && !data && <p className="p-4 text-sm text-red-600">Could not load messages. Check your connection.</p>}
          <ul className="max-h-[60vh] overflow-y-auto">
            {data && rows.length === 0 && <li className="p-4 text-sm text-muted">No agent messages yet.</li>}
            {rows.map((r) => (
              <li key={`${r.tenantId}/${r.agentId}`}>
                <button
                  type="button"
                  onClick={() => setOpen(r)}
                  data-testid="agent-thread-row"
                  className={`w-full border-b border-line-soft px-3 py-2.5 text-left hover:bg-soft ${open?.tenantId === r.tenantId && open.agentId === r.agentId ? "bg-soft" : ""}`}
                >
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-ink">{r.agentName}</span>
                    <span className="ml-auto shrink-0 text-[10px] text-faint">{when(r.last.at)}</span>
                  </span>
                  <span className="block truncate text-xs font-semibold text-ink-2">{r.business}</span>
                  <span className="block truncate text-xs text-muted">
                    {r.last.from === "agent" ? "Agent: " : "Business: "}
                    {r.last.text || (r.last.call ? "Video call" : "File")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <div className="min-w-0">
          {open ? (
            <>
              <div className="border-b border-line-soft px-5 py-3">
                <p className="text-sm font-bold text-ink">{open.agentName}</p>
                <p className="text-xs text-muted">{open.business} · {open.count} message{open.count === 1 ? "" : "s"}</p>
              </div>
              <ChatThread
                messages={thread.data?.messages ?? []}
                mine={(m) => m.from !== "agent"}
                nameOf={(m) => (m.from === "agent" ? open.agentName : `${open.business}${m.by ? ` (${m.by})` : ""}`)}
                onSend={async () => "Read only."}
                disabled="Read only: the business replies to its own agents."
                allowCall={false}
              />
            </>
          ) : (
            <p className="p-10 text-center text-sm text-muted">Pick a conversation to read it.</p>
          )}
        </div>
      </div>
    </section>
  );
}
