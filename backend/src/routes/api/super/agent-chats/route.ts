import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { getState, listTenants, withTenant } from "@/server/store";
import type { AgentThread } from "@/server/chat";

// Super admin -> Agent messages: read what agents and the businesses that run them are writing to each
// other (Messages on the agent dashboard / Agents -> Messages on the business side). Read only.
//   GET -> every thread with messages, newest first: business, agent, last message, count
//   GET ?tenant=<id>&agent=<id> -> that thread's messages
type Agent = { id: string; name?: string };

function threadsOf(tenantId: string) {
  return withTenant(tenantId, () => ({
    threads: (getState("agentChats")?.value as Record<string, AgentThread> | undefined) ?? {},
    agents: ((getState("agents")?.value as Agent[] | undefined) ?? []),
  }));
}

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const headers = { "cache-control": "no-store" };
  const url = new URL(request.url);
  const tenant = url.searchParams.get("tenant");
  const agent = url.searchParams.get("agent");
  if (tenant && agent) {
    const { threads } = threadsOf(tenant);
    return NextResponse.json({ messages: threads[agent]?.messages ?? [] }, { headers });
  }
  const rows = listTenants().flatMap((t) => {
    const { threads, agents } = threadsOf(t.id);
    const nameOf = new Map(agents.map((a) => [a.id, a.name ?? "Agent"]));
    return Object.values(threads)
      .filter((th) => th.messages?.length)
      .map((th) => ({
        tenantId: t.id,
        business: t.name,
        agentId: th.agentId,
        agentName: nameOf.get(th.agentId) ?? "Agent",
        count: th.messages.length,
        last: th.messages[th.messages.length - 1],
      }));
  });
  rows.sort((a, b) => b.last.at - a.last.at);
  return NextResponse.json({ threads: rows }, { headers });
}
