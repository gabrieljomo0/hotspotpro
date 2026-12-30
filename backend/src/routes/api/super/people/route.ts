import { NextResponse } from "next/server";
import { inviteLinks } from "@/server/groupInvites";
import { AGENT_ACTIONS, actOnAgent, peopleList, type AgentAction } from "@/server/people";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin -> Businesses -> People.
//   GET                                everyone with a login, each person once, and which WhatsApp group links are set
//   POST { tenantId, agentId, action } suspend, activate or delete an agent
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const links = inviteLinks();
  return NextResponse.json({ people: peopleList(), groups: { owner: !!links.owner, agent: !!links.agent, installer: !!links.installer } }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { tenantId?: unknown; agentId?: unknown; action?: unknown };
  if (typeof body.tenantId !== "string" || typeof body.agentId !== "string" || !AGENT_ACTIONS.includes(body.action as AgentAction)) return NextResponse.json({ message: "Choose an agent and what to do." }, { status: 400 });
  const problem = actOnAgent(body.tenantId, body.agentId, body.action as AgentAction, guard.email ?? "super admin");
  return problem ? NextResponse.json({ message: problem }, { status: 400 }) : NextResponse.json({ ok: true });
}
