"use client";

// Agents -> Messages: chat with each agent (text, pictures, voice notes, short videos, video calls),
// or send one message to every agent. Agents see it in their dashboard's Messages and on their bell.

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MessageCircle, Search, Users } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { BackLink } from "@/components/dashboard/shared/BackLink";
import { ChatThread, postJson, usePoll, when, type ChatMessage } from "@/components/chat/Chat";

type Summary = { agentId: string; last: ChatMessage; unread: number };
type Thread = { messages: ChatMessage[]; readAdmin: number; readAgent: number };

export default function AgentMessagesAdminPage() {
  return (
    <Suspense fallback={null}>
      <AgentMessages />
    </Suspense>
  );
}

function AgentMessages() {
  const { agents } = useDashboard();
  const params = useSearchParams();
  const [picked, setPicked] = useState<string | null>(params.get("agent"));
  const [query, setQuery] = useState("");
  const [everyone, setEveryone] = useState(false);
  const [sentAll, setSentAll] = useState<string | null>(null);

  const list = usePoll<{ threads: Summary[]; unread: number }>("/api/chat", 6000);
  const threadUrl = picked && !everyone ? `/api/chat?agentId=${encodeURIComponent(picked)}` : null;
  const thread = usePoll<{ thread: Thread }>(threadUrl, 4000);

  const real = useMemo(() => agents.filter((a) => !a.isDefault && a.status !== "Deactivated"), [agents]);
  const byAgent = useMemo(() => new Map((list.data?.threads ?? []).map((t) => [t.agentId, t])), [list.data]);
  const rows = real
    .filter((a) => !query || a.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (byAgent.get(b.id)?.last.at ?? 0) - (byAgent.get(a.id)?.last.at ?? 0) || a.name.localeCompare(b.name));
  const agent = real.find((a) => a.id === picked) ?? null;
  const messages = thread.data?.thread.messages ?? [];

  // New messages from the agent you have open count as read.
  const t = thread.data?.thread;
  const newest = t?.messages.filter((m) => m.from === "agent" && m.at > t.readAdmin).length ?? 0;
  const reloadList = list.reload;
  useEffect(() => {
    if (!picked || !newest) return;
    void postJson("/api/chat", { agentId: picked }, "PATCH").then(() => reloadList());
  }, [picked, newest, reloadList]);

  async function open(id: string) {
    setEveryone(false);
    setPicked(id);
    if (byAgent.get(id)?.unread) {
      await postJson("/api/chat", { agentId: id }, "PATCH");
      void list.reload();
    }
  }

  return (
    <section className="w-full">
      <BackLink fallbackHref="/dashboards/agents" />
      <h2 className="mb-1 flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
        <MessageCircle size={30} className="text-ink" /> Agent messages
      </h2>
      <p className="mb-5 max-w-2xl text-sm text-muted md:text-base">
        Chat with your agents. They see your messages in their dashboard and on their bell, and can reply with text, pictures or voice notes. The video button starts a call you both join.
      </p>

      <div className="grid overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-[300px_minmax(0,1fr)]" data-testid="agent-messages">
        <aside className="border-b border-line-soft lg:border-b-0 lg:border-r">
          <div className="space-y-2 border-b border-line-soft p-3">
            <button
              type="button"
              onClick={() => { setEveryone(true); setPicked(null); setSentAll(null); }}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${everyone ? "bg-primary text-on-primary" : "bg-soft text-ink hover:bg-line"}`}
              data-testid="message-all-agents"
            >
              <Users size={16} /> Message all agents ({real.length})
            </button>
            <label className="flex items-center gap-2 rounded-lg border border-line px-2.5">
              <Search size={14} className="text-faint" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find an agent" aria-label="Find an agent" className="h-9 w-full bg-transparent text-sm outline-none" />
            </label>
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {rows.length === 0 && <li className="p-4 text-sm text-muted">No agents yet.</li>}
            {rows.map((a) => {
              const s = byAgent.get(a.id);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => void open(a.id)}
                    className={`flex w-full items-start gap-2.5 border-b border-line-soft px-3 py-2.5 text-left hover:bg-soft ${picked === a.id && !everyone ? "bg-soft" : ""}`}
                    data-testid={`agent-thread-${a.id}`}
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-black text-on-primary">{a.name.slice(0, 2).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-ink">{a.name}</span>
                        {s && <span className="ml-auto shrink-0 text-[10px] text-faint">{when(s.last.at)}</span>}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className={`truncate text-xs ${s?.unread ? "font-semibold text-ink" : "text-muted"}`}>
                          {s ? `${s.last.from === "agent" ? "" : "You: "}${s.last.text || (s.last.call ? "Video call" : "File")}` : "No messages yet"}
                        </span>
                        {!!s?.unread && <span className="ml-auto rounded-full bg-primary px-1.5 text-[10px] font-bold text-on-primary">{s.unread}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className="min-w-0">
          {everyone ? (
            <>
              <div className="border-b border-line-soft px-4 py-3">
                <p className="text-sm font-bold text-ink">Message all agents</p>
                <p className="text-xs text-muted">Goes into every active agent&apos;s Messages and bell, as its own message.</p>
                {sentAll && <p className="mt-1 text-xs font-semibold text-emerald-700" role="status">{sentAll}</p>}
              </div>
              <ChatThread
                messages={[]}
                mine={() => true}
                nameOf={() => ""}
                allowCall={false}
                empty="Type your message below. Each agent can reply to you on their own."
                onSend={async (input) => {
                  const problem = await postJson("/api/chat", { agentIds: real.map((a) => a.id), ...input });
                  if (!problem) {
                    setSentAll(`Sent to ${real.length} agent${real.length === 1 ? "" : "s"}.`);
                    void list.reload();
                  }
                  return problem;
                }}
              />
            </>
          ) : agent ? (
            <>
              <div className="flex items-center gap-2 border-b border-line-soft px-4 py-3">
                <p className="text-sm font-bold text-ink">{agent.name}</p>
                <span className="text-xs text-muted">{agent.phone}</span>
              </div>
              <ChatThread
                messages={messages}
                mine={(m) => m.from === "admin"}
                nameOf={() => agent.name}
                onSend={async (input) => {
                  const problem = await postJson("/api/chat", { agentId: agent.id, ...input });
                  if (!problem) {
                    await thread.reload();
                    void list.reload();
                  }
                  return problem;
                }}
              />
            </>
          ) : (
            <p className="grid h-[60vh] place-items-center p-6 text-center text-sm text-muted">Pick an agent to see your messages, or message all agents.</p>
          )}
        </div>
      </div>
    </section>
  );
}
