"use client";

// Agent -> Support Tickets: questions for the HotspotPro team. A ticket goes straight to the super admin
// (Super admin -> Help tickets, marked with the agent's name); replies show here. The agent sees only
// their own tickets. One column: the list, or one ticket's conversation, or the new-ticket form.

import { use, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Plus, RotateCcw } from "lucide-react";

import { AgentPortalPage } from "@/components/agent-portal/AgentPortalPage";
import { ChatThread, postJson, usePoll, when, type ChatMessage } from "@/components/chat/Chat";

type Ticket = { id: string; subject: string; status: "open" | "closed"; createdAt: number; updatedAt: number; messages: ChatMessage[]; readOwner: number };
const field = "w-full rounded-xl border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus";

function NewTicket({ url, onDone, onCancel }: { url: string; onDone: (id: string) => void; onCancel: () => void }) {
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = subject.trim() && text.trim();
  async function submit() {
    if (!subject.trim()) return setError("Add a subject.");
    if (!text.trim()) return setError("Describe the problem.");
    setBusy(true);
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subject: subject.trim(), text: text.trim() }) }).catch(() => null);
    const body = (await r?.json().catch(() => null)) as { ticket?: Ticket; message?: string } | null;
    setBusy(false);
    if (!r?.ok || !body?.ticket) return setError(body?.message ?? "Could not send. Check your connection.");
    onDone(body.ticket.id);
  }
  return (
    <div className="rounded-2xl border border-line bg-surface p-5" data-testid="agent-new-ticket">
      <p className="mb-4 text-base font-bold text-ink">New ticket</p>
      <label className="mb-1 block text-xs font-semibold text-ink-2" htmlFor="t-subject">Subject</label>
      <input id="t-subject" data-testid="ticket-subject" value={subject} onChange={(e) => setSubject(e.target.value.slice(0, 140))} placeholder="e.g. Router not connecting" className={`${field} mb-4 h-11`} />
      <label className="mb-1 block text-xs font-semibold text-ink-2" htmlFor="t-text">What happened?</label>
      <textarea id="t-text" data-testid="ticket-text" value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="Explain the problem. You can add pictures or a voice note after it is sent." className={`${field} py-2.5`} />
      {error && <p className="mt-2 text-xs font-semibold text-red-600" data-testid="ticket-error">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button type="button" data-testid="ticket-send" disabled={busy || !ready} onClick={() => void submit()} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50">
          {busy ? "Sending…" : "Send ticket"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft">Cancel</button>
      </div>
    </div>
  );
}

function SupportBody({ agentId }: { agentId: string }) {
  // agentId: when the owner opens this agent's dashboard, show that agent's tickets (agents ignore it).
  const URL_ = `/api/support?agentId=${encodeURIComponent(agentId)}`;
  const { data, error, reload } = usePoll<{ tickets: Ticket[] }>(URL_, 5000);
  const [view, setView] = useState<"list" | "new" | string>("list");
  const [filter, setFilter] = useState<"open" | "closed" | "all">("open");
  const tickets = (data?.tickets ?? []).slice().sort((a, b) => b.updatedAt - a.updatedAt);
  const ticket = tickets.find((t) => t.id === view) ?? null;
  const unread = (t: Ticket) => t.messages.filter((m) => m.from === "super" && m.at > t.readOwner).length;
  const unreadOpen = ticket ? unread(ticket) : 0;
  const shown = tickets.filter((t) => filter === "all" || t.status === filter);

  useEffect(() => {
    if (!ticket || !unreadOpen) return;
    void postJson(URL_, { ticketId: ticket.id }, "PATCH").then(() => reload());
  }, [ticket, unreadOpen, reload]);

  return (
    <section data-testid="agent-support">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-ink md:text-4xl">Support Tickets</h1>
          <p className="mt-1 text-sm text-muted">Ask the HotspotPro team for help. They reply here.</p>
        </div>
        {view === "list" && (
          <button type="button" data-testid="new-ticket" onClick={() => setView("new")} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover">
            <Plus size={16} /> New ticket
          </button>
        )}
      </div>

      {view === "new" ? (
        <NewTicket url={URL_} onCancel={() => setView("list")} onDone={(id) => { setFilter("open"); setView(id); void reload(); }} />
      ) : ticket ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3">
            <button type="button" onClick={() => setView("list")} aria-label="Back to tickets" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink"><ArrowLeft size={16} /></button>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink">{ticket.subject}</p>
              <p className="text-xs text-muted">Opened {when(ticket.createdAt)} · {ticket.status === "open" ? "Open" : "Solved"}</p>
            </div>
            <button type="button" data-testid="ticket-status" onClick={() => void postJson(URL_, { ticketId: ticket.id, status: ticket.status === "open" ? "closed" : "open" }, "PATCH").then(() => reload())} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">
              {ticket.status === "open" ? <><CheckCircle2 size={14} /> Mark solved</> : <><RotateCcw size={14} /> Reopen</>}
            </button>
          </div>
          <ChatThread
            messages={ticket.messages}
            mine={(m) => m.from === "owner"}
            nameOf={(m) => (m.from === "super" ? "HotspotPro support" : "You")}
            allowCall={false}
            onSend={async (input) => {
              const problem = await postJson(URL_, { ticketId: ticket.id, ...input });
              if (!problem) await reload();
              return problem;
            }}
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex gap-1 border-b border-line-soft p-3">
            {(["open", "closed", "all"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} data-testid={`ticket-filter-${f}`} onClick={() => setFilter(f)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filter === f ? "bg-soft text-ink ring-1 ring-line" : "text-muted hover:text-ink"}`}>
                {f === "open" ? "Open" : f === "closed" ? "Solved" : "All"} ({tickets.filter((t) => f === "all" || t.status === f).length})
              </button>
            ))}
          </div>
          {error && !data && <p className="p-4 text-sm text-red-600">Could not load tickets. Check your connection.</p>}
          {data && shown.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-faint">{tickets.length ? "Nothing here." : "No tickets yet. Press New ticket to ask for help."}</p>
          )}
          <ul className="divide-y divide-line-soft">
            {shown.map((t) => {
              const n = unread(t);
              const last = t.messages[t.messages.length - 1];
              return (
                <li key={t.id}>
                  <button type="button" data-testid="ticket-row" onClick={() => setView(t.id)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-soft">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">{t.subject}</span>
                      <span className={`block truncate text-xs ${n ? "font-semibold text-ink" : "text-muted"}`}>
                        {last?.from === "super" ? "HotspotPro: " : "You: "}{last?.text || "File"}
                      </span>
                    </span>
                    {n > 0 && <span className="rounded-full bg-primary px-2 text-[11px] font-bold text-on-primary">{n} new</span>}
                    <span className="rounded-full bg-soft px-2 py-0.5 text-[11px] font-semibold text-muted">{t.status === "open" ? "Open" : "Solved"}</span>
                    <span className="w-24 shrink-0 text-right text-xs text-faint">{when(t.updatedAt)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function AgentSupportPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = use(params);
  return <AgentPortalPage agentId={agentId} permissionKey="supportTickets.view" featureLabel="Support Tickets" render={(agent) => <SupportBody agentId={agent.id} />} />;
}
