"use client";

// Super admin → Help tickets: every ticket in one wide list; opening one shows the conversation in its place.

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, RotateCcw } from "lucide-react";

import { ChatThread, postJson, usePoll, type ChatMessage } from "@/components/chat/Chat";
import { ListBar } from "../ListBar";
import { Badge, Card, ContactLinks, Loading, ago, primaryButton, quietButton, when, type Owner } from "../ui";

type Ticket = {
  id: string; tenantId: string; business: string; subject: string; status: "open" | "closed";
  createdAt: number; updatedAt: number; messages: ChatMessage[]; readSuper: number;
  agentName?: string; contact?: Owner;
};
type Filter = "waiting" | "answered" | "closed" | "ideas" | "all";

const URL_ = "/api/super/support";
const FILTERS: [Filter, string, string][] = [
  ["waiting", "Waiting for you", "Nobody is waiting for an answer."],
  ["answered", "Answered", "No answered tickets that are still open."],
  ["closed", "Solved", "No solved tickets."],
  ["ideas", "Ideas", "Nobody has suggested a feature."],
  ["all", "All", "No help tickets."],
];
const lastOf = (t: Ticket) => t.messages[t.messages.length - 1];
/** Ideas sent with "Suggest a feature" (the help button) open with this subject. */
const isIdea = (t: Ticket) => t.subject.startsWith("Feature suggestion");
const stateOf = (t: Ticket) => (t.status === "closed" ? "closed" : lastOf(t)?.from === "super" ? "answered" : "waiting");
const isIn = (t: Ticket, f: Filter) => f === "all" || (f === "ideas" ? isIdea(t) : stateOf(t) === f);
const unreadIn = (t: Ticket) => t.messages.filter((m) => m.from === "owner" && m.at > t.readSuper).length;
const iso = (ms: number) => new Date(ms).toISOString();

function State({ t }: { t: Ticket }) {
  const s = stateOf(t);
  return <Badge tone={s === "waiting" ? "amber" : s === "answered" ? "blue" : "green"}>{s === "waiting" ? "Waiting for you" : s === "answered" ? "Answered" : "Solved"}</Badge>;
}

/** inPeriod: only tickets opened or written in between the chosen dates. */
export function Tickets({ inPeriod, onAllTime }: { inPeriod?: (ms: number) => boolean; onAllTime: () => void }) {
  const { data, error, reload } = usePoll<{ tickets: Ticket[] }>(URL_, 5000);
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("waiting");
  const [query, setQuery] = useState("");

  const every = data?.tickets ?? [];
  const ticket = every.find((t) => t.id === openId) ?? null;
  const unread = ticket ? unreadIn(ticket) : 0;
  // Reading a ticket marks the owner's messages as read.
  useEffect(() => {
    if (openId && unread) void postJson(URL_, { ticketId: openId }, "PATCH").then(() => reload());
  }, [openId, unread, reload]);

  if (!data) return <Loading error={error ? "Could not load the tickets. Check your connection." : null} />;

  if (ticket) {
    const solved = ticket.status === "closed";
    return (
      <Card flush>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-4 py-3 md:px-5" data-testid="ticket-head">
          <button type="button" onClick={() => setOpenId(null)} className={`${quietButton} inline-flex items-center gap-2`} data-testid="ticket-back"><ArrowLeft size={16} /> All tickets</button>
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="break-words text-base font-bold text-ink md:text-lg">{ticket.subject}</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <Link href={`/super-admin/businesses/${ticket.tenantId}`} className="font-semibold text-ink-2 hover:underline">{ticket.business}</Link>
              {ticket.agentName && <span>Agent: {ticket.agentName}</span>}
              <span>Opened {when(iso(ticket.createdAt))}</span>
              <State t={ticket} />
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ContactLinks owner={ticket.contact ?? null} compact />
            <button
              type="button"
              onClick={() => void postJson(URL_, { ticketId: ticket.id, status: solved ? "open" : "closed" }, "PATCH").then(() => reload())}
              className={`${solved ? quietButton : primaryButton} inline-flex items-center gap-2`}
              data-testid="ticket-status"
            >
              {solved ? <><RotateCcw size={16} /> Open again</> : <><CheckCircle2 size={16} /> Mark solved</>}
            </button>
          </div>
        </div>
        <ChatThread
          key={ticket.id}
          className="h-[calc(100dvh-330px)] min-h-[380px]"
          placeholder="Write your answer"
          messages={ticket.messages}
          mine={(m) => m.from === "super"}
          uploadQuery={`?ticket=${ticket.id}`}
          nameOf={() => ticket.agentName ?? ticket.business}
          onSend={async (input) => {
            const problem = await postJson(URL_, { ticketId: ticket.id, ...input });
            if (!problem) await reload();
            return problem;
          }}
        />
      </Card>
    );
  }

  const dated = inPeriod ? every.filter((t) => [t.createdAt, ...t.messages.map((m) => m.at)].some(inPeriod)) : every;
  const q = query.trim().toLowerCase();
  const found = dated.filter((t) => !q || `${t.subject} ${t.business} ${t.agentName ?? ""} ${t.messages.map((m) => m.text).join(" ")}`.toLowerCase().includes(q));
  const shown = found.filter((t) => isIn(t, filter)).sort((a, b) => b.updatedAt - a.updatedAt);
  const elsewhere = every.filter((t) => stateOf(t) === "waiting" && !dated.includes(t)).length;

  return (
    <div data-testid="super-tickets">
      <ListBar query={query} onQuery={setQuery} placeholder="Search a question, business or agent" pills={FILTERS.map(([id, label]) => ({ id, label, count: found.filter((t) => isIn(t, id)).length }))} value={filter} onPick={setFilter} testId="ticket-filter" />
      {elsewhere > 0 && <p className="mb-4 text-sm text-ink-2" data-testid="tickets-elsewhere">{elsewhere} more waiting outside these dates. <button type="button" className="font-bold underline" onClick={onAllTime}>Show them</button></p>}
      <Card flush>
        {shown.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted">{q ? "Nothing matches your search." : FILTERS.find(([id]) => id === filter)![2]}</p>}
        <ul className="divide-y divide-line-soft">
          {shown.map((t) => {
            const last = lastOf(t);
            const fresh = unreadIn(t);
            return (
              <li key={t.id}>
                <button type="button" onClick={() => setOpenId(t.id)} className="grid w-full items-center gap-x-6 gap-y-2 px-4 py-3.5 text-left hover:bg-soft md:grid-cols-[200px_minmax(0,1fr)_auto] md:px-5" data-testid="ticket-row">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-ink">{t.business}</span>
                    <span className="block truncate text-xs text-muted">{t.agentName ? `Agent: ${t.agentName} · ` : ""}{ago(iso(t.updatedAt))}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 truncate text-sm font-semibold text-ink">{t.subject}</span>
                      {fresh > 0 && <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-on-primary">{fresh} new</span>}
                    </span>
                    <span className={`block truncate text-sm ${fresh ? "text-ink" : "text-muted"}`}>{last?.from === "super" ? "You: " : ""}{last?.text || (last?.call ? "Video call" : last?.files?.some((f) => f.kind === "audio") ? "Voice note" : "Picture or file")}</span>
                  </span>
                  {(filter === "all" || filter === "ideas") && <span className="justify-self-start md:justify-self-end"><State t={t} /></span>}
                </button>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
