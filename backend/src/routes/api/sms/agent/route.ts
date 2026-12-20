import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { limited } from "@/server/limit";
import { sendSms } from "@/server/sms";
import { currentTenantId, listSms } from "@/server/store";
import { listOf } from "@/server/directory";

// Agent -> SMS: texts to their customers, sent through the business's own SMS gateway (Settings -> SMS).
//   GET  -> this agent's sent texts (newest first)
//   POST { to, message } -> send one (needs "Send SMS" in the agent's permissions)
// The business owner viewing an agent's dashboard passes ?agentId= and acts as that agent.
type Agent = { id: string; isDefault?: boolean; status?: string; permissions?: Record<string, string> };

function agentOf(request: Request) {
  const session = sessionFromRequest(request);
  const tenantId = currentTenantId();
  if (!session || !tenantId) return null;
  // A system user (staff login) does not get this; only the agent or the owner.
  const id = session.role === "agent" ? session.sub : session.role === "admin" && !session.st ? new URL(request.url).searchParams.get("agentId") : null;
  return id ? (listOf<Agent>(tenantId, "agents").find((a) => a.id === id) ?? null) : null;
}

const allowed = (a: Agent, key: string) => !!a.isDefault || a.permissions?.[key] === "Allowed";

export async function GET(request: Request) {
  const agent = agentOf(request);
  if (!agent) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  if (!allowed(agent, "sms.view")) return NextResponse.json({ message: "You can't see SMS." }, { status: 403 });
  return NextResponse.json({ messages: listSms(1000).filter((m) => m.agentId === agent.id).slice(0, 200) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const agent = agentOf(request);
  if (!agent) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  if (agent.status === "Deactivated" || !allowed(agent, "sms.send")) return NextResponse.json({ message: "You can't send SMS. Ask your admin." }, { status: 403 });
  if (limited(`agent-sms:${agent.id}`, 30, 60 * 60_000)) return NextResponse.json({ message: "Too many texts this hour. Try again later." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { to?: string; message?: string };
  const to = String(body.to ?? "").trim();
  const message = String(body.message ?? "").trim().slice(0, 480);
  if (!/^\+?\d{9,15}$/.test(to.replace(/[\s-]/g, ""))) return NextResponse.json({ message: "Enter a valid phone number." }, { status: 400 });
  if (!message) return NextResponse.json({ message: "Type a message first." }, { status: 400 });
  const result = await sendSms(to, message, { agentId: agent.id });
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
