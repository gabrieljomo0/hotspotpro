import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { newCallLink, newMessage, openTicket, ownerTickets, replyTicket, updateTicket } from "@/server/chat";
import { currentTenantId } from "@/server/store";
import { listOf } from "@/server/directory";

// Business owner (and their staff) -> HotspotPro help: tickets answered by the super admin.
// An agent uses the same tickets from their Support Tickets page: they see only the ones they opened,
// and those go straight to the super admin (the business's own list leaves them out).
//   GET -> this business's tickets
//   POST { subject, text, files? } -> new ticket.  POST { ticketId, text?, files?, startCall? } -> reply
//   PATCH { ticketId, status?: "open" | "closed" } -> mark read (and open / close)
type Me = { tenantId: string; by: string; agent?: { id: string; name: string; allowed: boolean } };

function me(request: Request): Me | null {
  const session = sessionFromRequest(request);
  const tenantId = currentTenantId();
  if (!session || !tenantId) return null;
  // The owner viewing one agent's dashboard passes ?agentId= and sees that agent's tickets.
  const asAgent = session.role === "admin" && !session.st ? new URL(request.url).searchParams.get("agentId") : null;
  if (session.role === "admin" && !asAgent) return { tenantId, by: session.email ?? "owner" };
  if (session.role === "agent" || asAgent) {
    const id = asAgent ?? session.sub;
    const agent = listOf<{ id: string; name?: string; isDefault?: boolean; permissions?: Record<string, string> }>(tenantId, "agents").find((a) => a.id === id && (!a.isDefault || !asAgent));
    if (!agent && asAgent) return { tenantId, by: session.email ?? "owner" };
    if (!agent) return null;
    const name = agent.name ?? session.email ?? "agent";
    // Support Tickets is the admin's call: only agents allowed "Contact HotspotPro support" use it.
    return { tenantId, by: `Agent: ${name}`, agent: { id: agent.id, name, allowed: agent.isDefault === true || agent.permissions?.["supportTickets.view"] === "Allowed" } };
  }
  return null;
}

/** The tickets this person may see: an agent their own, the business everything but agents' tickets. */
function ticketsOf(m: Me) {
  return ownerTickets(m.tenantId).filter((t) => (m.agent ? t.agentId === m.agent.id : !t.agentId));
}

const NOT_ALLOWED = "Support Tickets is not switched on for you. Ask your admin.";

export async function GET(request: Request) {
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  if (m.agent && !m.agent.allowed) return NextResponse.json({ message: NOT_ALLOWED }, { status: 403 });
  const tickets = ticketsOf(m);
  const unread = tickets.reduce((n, t) => n + t.messages.filter((x) => x.from === "super" && x.at > t.readOwner).length, 0);
  return NextResponse.json({ tickets, unread }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const b = (await request.json().catch(() => ({}))) as { ticketId?: string; subject?: string; text?: string; files?: unknown; startCall?: boolean };
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  // "Suggest a feature" (the help button on every agent dashboard) still works without it.
  const idea = !b.ticketId && String(b.subject ?? "").startsWith("Feature suggestion");
  if (m.agent && !m.agent.allowed && !idea) return NextResponse.json({ message: NOT_ALLOWED }, { status: 403 });
  const message = newMessage("owner", { ...b, call: b.startCall ? newCallLink() : undefined, by: m.by });
  if (!message) return NextResponse.json({ message: "Type a message first." }, { status: 400 });
  if (!b.ticketId) return NextResponse.json({ ticket: openTicket(m.tenantId, String(b.subject ?? ""), message, m.agent) });
  if (!ticketsOf(m).some((t) => t.id === b.ticketId)) return NextResponse.json({ message: "Ticket not found." }, { status: 404 });
  return NextResponse.json({ ticket: replyTicket(b.ticketId, message) });
}

export async function PATCH(request: Request) {
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  if (m.agent && !m.agent.allowed) return NextResponse.json({ message: NOT_ALLOWED }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as { ticketId?: string; status?: string };
  if (!ticketsOf(m).some((t) => t.id === b.ticketId)) return NextResponse.json({ message: "Ticket not found." }, { status: 404 });
  const status = b.status === "closed" || b.status === "open" ? b.status : undefined;
  return NextResponse.json({ ticket: updateTicket(String(b.ticketId), (t) => ({ ...t, readOwner: Date.now(), ...(status ? { status } : {}) })) });
}
