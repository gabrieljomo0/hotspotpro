import { staffAgentIds, staffOf } from "@/server/staff";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { canWrite } from "@/server/access";
import { addAudit, getState, setState } from "@/server/store";

type Row = Record<string, unknown>;

// POST /api/agents/wallet  { agentId, amount, note }
// The one way the owner moves an agent's wallet (top-ups they approve, manual adjustments). It adds to
// the balance stored right now, so it never undoes a purchase the agent made meanwhile.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.ro || !canWrite(session, "agents")) {
    return NextResponse.json({ message: "Only the business owner can change a wallet." }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as { agentId?: string; amount?: number; note?: string };
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!body.agentId || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1_000_000) {
    return NextResponse.json({ message: "Enter an amount." }, { status: 400 });
  }
  const list = (Array.isArray(getState("agents")?.value) ? getState("agents")!.value : []) as Row[];
  const agent = list.find((a) => a?.id === body.agentId);
  if (!agent) return NextResponse.json({ message: "That agent no longer exists." }, { status: 404 });
  const only = session.st ? staffAgentIds(staffOf(session)) : null;
  if (only && !only.has(String(agent.id))) return NextResponse.json({ message: "This agent is not on your routers." }, { status: 403 });
  const walletBalance = Math.round(((Number(agent.walletBalance) || 0) + amount) * 100) / 100;
  setState("agents", list.map((a) => (a?.id === body.agentId ? { ...a, walletBalance } : a)), `admin:${session.sub}`);
  addAudit({ type: "agent-wallet", text: `${String(agent.name ?? body.agentId)}: ${amount > 0 ? "+" : ""}${amount.toFixed(2)} (${String(body.note ?? "").slice(0, 120) || "adjustment"})`, actor: session.email });
  return NextResponse.json({ walletBalance });
}
