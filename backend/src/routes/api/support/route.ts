import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { newCallLink, newMessage, openTicket, ownerTickets, replyTicket, updateTicket } from "@/server/chat";
import { currentTenantId } from "@/server/store";
import { listOf } from "@/server/directory";

// Business owner (and their staff) -> HotspotPro help: tickets answered by the super admin.
//   GET -> this business's tickets
//   POST { subject, text, files? } -> new ticket.  POST { ticketId, text?, files?, startCall? } -> reply
//   PATCH { ticketId, status?: "open" | "closed" } -> mark read (and open / close)
function me(request: Request) {
  const session = sessionFromRequest(request);
  const tenantId = currentTenantId();
  return session?.role === "admin" && tenantId ? { tenantId, by: session.email ?? "owner" } : null;
}

export async function GET(request: Request) {
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const tickets = ownerTickets(m.tenantId);
  const unread = tickets.reduce((n, t) => n + t.messages.filter((x) => x.from === "super" && x.at > t.readOwner).length, 0);
  return NextResponse.json({ tickets, unread }, { headers: { "cache-control": "no-store" } });
}

/** An agent may only send a feature suggestion (Suggest a feature on the agent dashboard), named after them. */
function agentSuggester(request: Request, subject: unknown) {
  const session = sessionFromRequest(request);
  const tenantId = currentTenantId();
  if (session?.role !== "agent" || !tenantId || !String(subject ?? "").startsWith("Feature suggestion")) return null;
  const agent = listOf<{ id: string; name?: string }>(tenantId, "agents").find((a) => a.id === session.sub);
  return { tenantId, by: `Agent: ${agent?.name ?? session.email ?? "agent"}` };
}

export async function POST(request: Request) {
  const b = (await request.json().catch(() => ({}))) as { ticketId?: string; subject?: string; text?: string; files?: unknown; startCall?: boolean };
  const m = me(request) ?? (b.ticketId ? null : agentSuggester(request, b.subject));
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const message = newMessage("owner", { ...b, call: b.startCall ? newCallLink() : undefined, by: m.by });
  if (!message) return NextResponse.json({ message: "Type a message first." }, { status: 400 });
  if (!b.ticketId) return NextResponse.json({ ticket: openTicket(m.tenantId, String(b.subject ?? ""), message) });
  if (!ownerTickets(m.tenantId).some((t) => t.id === b.ticketId)) return NextResponse.json({ message: "Ticket not found." }, { status: 404 });
  return NextResponse.json({ ticket: replyTicket(b.ticketId, message) });
}

export async function PATCH(request: Request) {
  const m = me(request);
  if (!m) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as { ticketId?: string; status?: string };
  if (!ownerTickets(m.tenantId).some((t) => t.id === b.ticketId)) return NextResponse.json({ message: "Ticket not found." }, { status: 404 });
  const status = b.status === "closed" || b.status === "open" ? b.status : undefined;
  return NextResponse.json({ ticket: updateTicket(String(b.ticketId), (t) => ({ ...t, readOwner: Date.now(), ...(status ? { status } : {}) })) });
}
