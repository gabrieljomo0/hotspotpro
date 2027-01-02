"use client";

// Help tickets from a business owner to the HotspotPro super admin: their own tickets, and new ones. An agent uses
// this too and sees only the tickets they opened. The super admin answers in super-admin/support/Tickets.tsx.

import { useEffect, useState } from "react";
import { CheckCircle2, LifeBuoy, Plus, RotateCcw } from "lucide-react";

import { ChatThread, postJson, usePoll, when, type ChatMessage } from "./Chat";

type Ticket = {
  id: string; business: string; subject: string; status: "open" | "closed";
  createdAt: number; updatedAt: number; messages: ChatMessage[]; readOwner: number;
};

/** `url`: with ?agentId= when the owner has an agent's dashboard open. */
export function TicketDesk({ url = "/api/support" }: { url?: string }) {
  const { data, error, reload } = usePoll<{ tickets: Ticket[]; unread: number }>(url, 5000);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState("");
  const [filter, setFilter] = useState<"open" | "closed" | "all" | "ideas">("open");

  const tickets = (data?.tickets ?? []).slice().sort((a, b) => b.updatedAt - a.updatedAt);
  // Ideas sent with "Suggest a feature" (the help button) open with this subject.
  const isIdea = (t: Ticket) => t.subject.startsWith("Feature suggestion");
  const matchesFilter = (t: Ticket, f: typeof filter) => (f === "all" ? true : f === "ideas" ? isIdea(t) : t.status === f);
  const shown = tickets.filter((t) => matchesFilter(t, filter));
  const ticket = tickets.find((t) => t.id === openId) ?? null;
  const unreadIn = (t: Ticket) => t.messages.filter((m) => m.from === "super" && m.at > t.readOwner).length;
  const unreadOpen = ticket ? unreadIn(ticket) : 0;

  // Reading a ticket marks the other side's messages as read.
  useEffect(() => {
    if (!openId || !unreadOpen) return;
    void postJson(url, { ticketId: openId }, "PATCH").then(() => reload());
  }, [openId, unreadOpen, url, reload]);

  async function setStatus(status: "open" | "closed") {
    if (!ticket) return;
    await postJson(url, { ticketId: ticket.id, status }, "PATCH");
    await reload();
  }

  return (
    <div className="grid overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-[320px_minmax(0,1fr)]" data-testid="ticket-desk-owner">
      <aside className="min-w-0 border-b border-line-soft lg:border-b-0 lg:border-r">
        <div className="space-y-2 border-b border-line-soft p-3">
          <button type="button" onClick={() => { setCreating(true); setOpenId(null); }} className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="new-ticket">
            <Plus size={16} /> Ask HotspotPro for help
          </button>
          <div className="inline-flex w-full gap-0.5 rounded-lg bg-soft p-0.5">
            {(["open", "closed", "all", "ideas"] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} data-testid={`ticket-filter-${f}`} className={`flex-1 rounded-md px-2 py-1 text-xs font-semibold capitalize ${filter === f ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted"}`}>
                {f} ({tickets.filter((t) => matchesFilter(t, f)).length})
              </button>
            ))}
          </div>
        </div>
        {error && !data && <p className="p-4 text-sm text-red-600">Could not load tickets. Check your connection.</p>}
        <ul className="max-h-[60vh] overflow-y-auto">
          {data && shown.length === 0 && <li className="p-4 text-sm text-muted">{filter === "open" ? "No open tickets." : "Nothing here."}</li>}
          {shown.map((t) => {
            const unread = unreadIn(t);
            const last = t.messages[t.messages.length - 1];
            return (
              <li key={t.id}>
                <button type="button" onClick={() => { setOpenId(t.id); setCreating(false); }} className={`w-full border-b border-line-soft px-3 py-2.5 text-left hover:bg-soft ${openId === t.id ? "bg-soft" : ""}`} data-testid="ticket-row">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-ink">{t.subject}</span>
                    <span className="ml-auto shrink-0 text-[10px] text-faint">{when(t.updatedAt)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={`truncate text-xs ${unread ? "font-semibold text-ink" : "text-muted"}`}>{last?.text || (last?.call ? "Video call" : "File")}</span>
                    {t.status === "closed" && <span className="ml-auto rounded-full bg-soft px-1.5 text-[10px] font-semibold text-muted">Closed</span>}
                    {!!unread && <span className="ml-auto rounded-full bg-primary px-1.5 text-[10px] font-bold text-on-primary">{unread}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className="min-w-0">
        {creating ? (
          <>
            <div className="space-y-2 border-b border-line-soft px-4 py-3">
              <p className="text-sm font-bold text-ink">New help ticket</p>
              <input value={subject} onChange={(e) => setSubject(e.target.value.slice(0, 140))} placeholder="What do you need help with? e.g. Router not connecting" aria-label="Subject" className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus" data-testid="ticket-subject" />
            </div>
            <ChatThread
              messages={[]}
              mine={() => true}
              nameOf={() => ""}
              allowCall={false}
              empty="Explain the problem below. You can add screenshots or a voice note."
              onSend={async (input) => {
                if (!subject.trim()) return "Add a subject first.";
                const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subject, ...input }) }).catch(() => null);
                const body = (await r?.json().catch(() => null)) as { ticket?: Ticket; message?: string } | null;
                if (!r?.ok || !body?.ticket) return body?.message ?? "Could not send. Check your connection.";
                setSubject("");
                setCreating(false);
                setFilter("open");
                setOpenId(body.ticket.id);
                await reload();
                return null;
              }}
            />
          </>
        ) : ticket ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">{ticket.subject}</p>
                <p className="text-xs text-muted">
                  Opened {when(ticket.createdAt)} · {ticket.status === "open" ? "Open" : "Closed"}
                </p>
              </div>
              <button type="button" onClick={() => void setStatus(ticket.status === "open" ? "closed" : "open")} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft" data-testid="ticket-status">
                {ticket.status === "open" ? <><CheckCircle2 size={14} /> Mark solved</> : <><RotateCcw size={14} /> Reopen</>}
              </button>
            </div>
            <ChatThread
              messages={ticket.messages}
              mine={(m) => m.from === "owner"}
              nameOf={(m) => (m.from === "super" ? "HotspotPro support" : ticket.business)}
              onSend={async (input) => {
                const problem = await postJson(url, { ticketId: ticket.id, ...input });
                if (!problem) await reload();
                return problem;
              }}
            />
          </>
        ) : (
          <div className="grid h-[60vh] place-items-center p-6 text-center">
            <div>
              <LifeBuoy size={28} className="mx-auto mb-2 text-faint" />
              <p className="text-sm text-muted">Open a ticket and the HotspotPro team will reply here.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
