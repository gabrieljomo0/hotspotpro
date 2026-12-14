import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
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
  return NextResponse.json({ tickets, unread }, { headers: { "cache-control": "no-store" } });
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
