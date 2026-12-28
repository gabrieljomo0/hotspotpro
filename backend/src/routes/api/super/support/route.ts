import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { getTenant } from "@/server/store";
import { agentsOf, ownerOf } from "@/server/superStats";
import { newCallLink, newMessage, ownerTickets, replyTicket, updateTicket } from "@/server/chat";

// Super admin -> Help tickets from business owners.
//   GET -> every ticket (+ unread count)
//   POST { ticketId, text?, files?, startCall? } -> reply
//   PATCH { ticketId, status?: "open" | "closed" } -> mark read (and open / close)
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const tickets = ownerTickets();
  const unread = tickets.reduce((n, t) => n + t.messages.filter((x) => x.from === "owner" && x.at > t.readSuper).length, 0);
  // Who to call: the agent who asked, else the owner.
  const contact = (t: (typeof tickets)[number]) => {
    const agent = t.agentId ? agentsOf(t.tenantId).find((a) => a.id === t.agentId) : null;
    if (agent) return { name: agent.name, phone: agent.phone, whatsapp: agent.phone, email: agent.email };
    const tenant = getTenant(t.tenantId);
    const o = tenant && ownerOf(tenant);
    return o ? { name: o.name, phone: o.phone, whatsapp: o.whatsapp, email: o.email } : null;
  };
  return NextResponse.json({ tickets: tickets.map((t) => ({ ...t, contact: contact(t) })), unread }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const b = (await request.json().catch(() => ({}))) as { ticketId?: string; text?: string; files?: unknown; startCall?: boolean };
  if (!ownerTickets().some((t) => t.id === b.ticketId)) return NextResponse.json({ message: "Ticket not found." }, { status: 404 });
  const message = newMessage("super", { ...b, call: b.startCall ? newCallLink() : undefined, by: guard.email });
  if (!message) return NextResponse.json({ message: "Type a message first." }, { status: 400 });
  return NextResponse.json({ ticket: replyTicket(String(b.ticketId), message) });
}

export async function PATCH(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const b = (await request.json().catch(() => ({}))) as { ticketId?: string; status?: string };
  const status = b.status === "closed" || b.status === "open" ? b.status : undefined;
  const ticket = updateTicket(String(b.ticketId), (t) => ({ ...t, readSuper: Date.now(), ...(status ? { status } : {}) }));
  if (!ticket) return NextResponse.json({ message: "Ticket not found." }, { status: 404 });
  return NextResponse.json({ ticket });
}
