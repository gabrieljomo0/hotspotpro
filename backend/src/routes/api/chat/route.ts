import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { staffAgentIds, staffOf } from "@/server/staff";
import { addAgentMessage, agentThread, agentThreadList, markAgentRead, newCallLink, newMessage } from "@/server/chat";
import { list } from "@/server/packages";

// Messages between a business and its agents.
//   Agent:  GET -> their thread (+ unread). POST { text?, files?, call? } -> send. PATCH -> mark read.
//   Admin:  GET -> every thread's last message and unread count; GET ?agentId= -> one thread.
//           POST { agentId | agentIds[], text?, files?, call? } -> send (to one or many). PATCH { agentId } -> mark read.
//   POST { ..., startCall: true } adds a video-call link to the message.
//   The owner viewing an agent's own dashboard sends POST { agentId, asAgent: true }: it goes to the
//   business inbox as that agent's message, the same as when the agent types it.
type Agent = { id: string; name: string; isDefault?: boolean; status?: string };

function who(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return null;
  if (session.role === "agent") return { side: "agent" as const, agentId: session.sub, by: session.email ?? session.sub };
  // A system user with some routers only talks to the agents on those routers.
  if (session.role === "admin") return { side: "admin" as const, agentId: null, by: session.email ?? "admin", only: session.st ? staffAgentIds(staffOf(session)) : null };
  return null;
}

const agents = () => list<Agent>("agents").filter((a) => !a.isDefault);

export async function GET(request: Request) {
  const me = who(request);
  if (!me) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const headers = { "cache-control": "no-store" };
  if (me.side === "agent") {
    const t = agentThread(me.agentId);
    return NextResponse.json({ thread: t, unread: t.messages.filter((m) => m.from === "admin" && m.at > t.readAgent).length }, { headers });
  }
  const agentId = new URL(request.url).searchParams.get("agentId");
  const only = me.side === "admin" ? me.only : null;
  if (agentId) {
    if (only && !only.has(agentId)) return NextResponse.json({ message: "This agent is not on your routers." }, { status: 403 });
    return NextResponse.json({ thread: agentThread(agentId) }, { headers });
  }
  const threads = agentThreadList().filter((t) => !only || only.has(String((t as { agentId?: string }).agentId ?? "")));
  return NextResponse.json({ threads, unread: threads.reduce((n, t) => n + t.unread, 0) }, { headers });
}

export async function POST(request: Request) {
  const me = who(request);
  if (!me) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as { agentId?: string; agentIds?: unknown; text?: string; files?: unknown; startCall?: boolean; asAgent?: boolean };
  const call = b.startCall ? newCallLink() : undefined;
  const known = new Set(agents().map((a) => a.id));
  if (me.side === "agent") {
    if (!known.has(me.agentId)) return NextResponse.json({ message: "Unknown agent." }, { status: 404 });
    const message = newMessage("agent", { ...b, call, by: me.by });
    if (!message) return NextResponse.json({ message: "Type a message first." }, { status: 400 });
    return NextResponse.json({ thread: addAgentMessage(me.agentId, message, me.by) });
  }
  const only = me.side === "admin" ? me.only : null;
  if (b.asAgent) {
    const id = String(b.agentId ?? "");
    if (!known.has(id)) return NextResponse.json({ message: "This is your own owner dashboard. Your agents' messages come to Agents → Messages." }, { status: 400 });
    if (only && !only.has(id)) return NextResponse.json({ message: "This agent is not on your routers." }, { status: 403 });
    const message = newMessage("agent", { ...b, call, by: me.by });
    if (!message) return NextResponse.json({ message: "Type a message first." }, { status: 400 });
    return NextResponse.json({ thread: addAgentMessage(id, message, me.by) });
  }
  const targets = (Array.isArray(b.agentIds) ? b.agentIds.map(String) : [String(b.agentId ?? "")]).filter((id) => known.has(id) && (!only || only.has(id)));
  if (!targets.length) return NextResponse.json({ message: "Choose an agent." }, { status: 400 });
  const first = newMessage("admin", { ...b, call, by: me.by });
  if (!first) return NextResponse.json({ message: "Type a message first." }, { status: 400 });
  let thread = null;
  for (const id of targets) thread = addAgentMessage(id, { ...first, id: crypto.randomUUID() }, me.by);
  return NextResponse.json({ thread: targets.length === 1 ? thread : null, sent: targets.length });
}

export async function PATCH(request: Request) {
  const me = who(request);
  if (!me) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as { agentId?: string };
  const agentId = me.side === "agent" ? me.agentId : String(b.agentId ?? "");
  if (me.side === "admin" && me.only && !me.only.has(agentId)) return NextResponse.json({ ok: true });
  if (agentId) markAgentRead(agentId, me.side, me.by);
  return NextResponse.json({ ok: true });
}
