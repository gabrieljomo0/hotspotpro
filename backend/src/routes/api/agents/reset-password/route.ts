import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { canWrite } from "@/server/access";
import { hashPassword, sessionFromRequest } from "@/server/auth";
import { staffAgentIds, staffOf } from "@/server/staff";
import { addAudit, getState, setState } from "@/server/store";

type Row = Record<string, unknown>;

// POST /api/agents/reset-password { agentId }
// The owner gives an agent a new temporary password. It is shown once, here only, and the agent is signed
// out everywhere, so the old password and old sign-ins stop working.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.ro || !canWrite(session, "agents")) {
    return NextResponse.json({ message: "Only the business owner can reset an agent's password." }, { status: 403 });
  }
  const { agentId } = (await request.json().catch(() => ({}))) as { agentId?: string };
  const list = (Array.isArray(getState("agents")?.value) ? getState("agents")!.value : []) as Row[];
  const agent = list.find((a) => a?.id === agentId);
  if (!agentId || !agent) return NextResponse.json({ message: "That agent no longer exists." }, { status: 404 });
  if (agent.isDefault) return NextResponse.json({ message: "This is your own profile. Change your password on your account page." }, { status: 400 });
  const only = session.st ? staffAgentIds(staffOf(session)) : null;
  if (only && !only.has(agentId)) return NextResponse.json({ message: "This agent is not on your routers." }, { status: 403 });
  const temporaryPassword = crypto.randomBytes(8).toString("base64url");
  // To the second, like a sign-in's own time, so signing in with the new password at once works.
  const signedOutAt = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
  setState("agents", list.map((a) => (a?.id === agentId ? { ...a, password: hashPassword(temporaryPassword), forcedLogoutAt: signedOutAt } : a)), "server");
  addAudit({ type: "password-reset", text: `New password set for agent ${String(agent.name ?? agentId)}`, actor: session.email });
  return NextResponse.json({ email: agent.email ?? "", username: agent.username ?? "", temporaryPassword });
}
