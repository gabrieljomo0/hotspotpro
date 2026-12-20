import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { agentScope, scopeOf, staffOf } from "@/server/staff";
import { currentTenantId, routerOnlineByHour } from "@/server/store";
import { listOf } from "@/server/directory";

/** An agent's own voucher codes (made by them, in their batches, or sent to them), lower-case. */
function agentCodes(tenantId: string, agentId: string): Set<string> {
  type B = { id: string; agentId?: string | null; assignedAgentIds?: string[] };
  type V = { code: string; agentId?: string | null; batchId?: string | null };
  const batches = new Set(
    listOf<B>(tenantId, "voucherBatches").filter((b) => b.agentId === agentId || (b.assignedAgentIds ?? []).includes(agentId)).map((b) => b.id),
  );
  return new Set(
    listOf<V>(tenantId, "vouchers")
      .filter((v) => v.agentId === agentId || (!!v.batchId && batches.has(v.batchId)))
      .map((v) => String(v.code).toLowerCase()),
  );
}

// Customers online on one router, hour by hour today (from each voucher's on/off history).
//   GET /api/reports/router-online?router=<ip>&since=<ms, start of the viewer's day>
// Owner, staff with that router, or an agent whose router it is (an agent sees only their own customers).
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || (session.role !== "admin" && session.role !== "agent")) return NextResponse.json({ message: "Sign in first." }, { status: 401 });
  if (!currentTenantId()) return NextResponse.json({ hours: [] });
  const url = new URL(request.url);
  const router = (url.searchParams.get("router") ?? "").trim();
  if (!router) return NextResponse.json({ message: "Which router?" }, { status: 400 });
  const scope = session.role === "agent" ? agentScope(session) : session.st ? (staffOf(session) ? scopeOf(staffOf(session)!) : null) : { all: true as const };
  if (!scope || (!scope.all && !scope.routers.has(router))) return NextResponse.json({ message: "Not your router." }, { status: 403 });
  const now = Date.now();
  const asked = Number(url.searchParams.get("since"));
  const since = Number.isFinite(asked) && asked > now - 2 * 86_400_000 && asked <= now ? asked : now - 24 * 3_600_000;
  const only = session.role === "agent" ? agentCodes(currentTenantId()!, session.sub) : undefined;
  return NextResponse.json({ hours: routerOnlineByHour(router, since, now, only) });
}
