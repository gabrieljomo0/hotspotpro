import { agentsOf, ownerId } from "@/server/voucherSide";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { allVouchers, batchBalances } from "@/server/batchBalance";
import { list } from "@/server/packages";
import { filterForStaff, staffOf } from "@/server/staff";
import { currentTenantId } from "@/server/store";

type Batch = { id?: string; reference?: string; packageName?: string; agentId?: string | null; assignedAgentIds?: string[]; hiddenFromAdmin?: boolean; createdAtMs?: number };

// Time and data given, used, lost and left, summed over the vouchers of each batch.
//   ?batch=vb-1  that batch only        (nothing) every batch
//   &side=business  only the business's own vouchers    &side=agents[&agent=id]  only those of the agents (of that one)
// An agent gets their own batches; a system user the ones they may see.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || !currentTenantId() || (session.role !== "admin" && session.role !== "agent")) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const wanted = (new URL(request.url).searchParams.get("batch") ?? "").trim().slice(0, 100);
  let vouchers = allVouchers();
  let batches = list<Batch>("voucherBatches").filter((b) => b?.id && (!wanted || b.id === wanted));
  if (session.role === "agent") {
    const me = list<{ id?: string; isDefault?: boolean; permissions?: Record<string, string> }>("agents").find((a) => a?.id === session.sub);
    const given = me?.permissions?.["voucher.viewAssignedByAdmin"] === "Allowed";
    const isDefault = me?.isDefault === true, byId = new Map(batches.map((b) => [b.id!, b])), owner = ownerId();
    batches = batches.filter((b) => b.agentId === session.sub || ((given || isDefault) && b.assignedAgentIds?.includes(session.sub)));
    vouchers = vouchers.filter((v) => agentsOf(v as never, byId, owner).includes(session.sub));
  }
  else {
    if (!wanted) batches = batches.filter((b) => !b.hiddenFromAdmin);
    if (session.st) {
      const staff = staffOf(session);
      const seen = staff ? filterForStaff(staff, "vouchers", vouchers as unknown as Record<string, unknown>[]) : [];
      vouchers = (Array.isArray(seen) ? seen : []) as unknown as typeof vouchers;
    }
  }
  const params = new URL(request.url).searchParams, side = params.get("side"), agent = params.get("agent");
  if (session.role === "admin" && side) {
    const byId = new Map(batches.map((b) => [b.id!, b])), owner = ownerId();
    vouchers = vouchers.filter((v) => { const of = agentsOf(v as never, byId, owner); return side === "agents" ? (agent ? of.includes(agent) : of.length > 0) : !of.length; });
  }
  const ids = new Set(batches.map((b) => b.id));
  const sums = batchBalances(vouchers.filter((v) => ids.has((v as { batchId?: string }).batchId)));
  return NextResponse.json({
    at: Date.now(),
    batches: batches.filter((b) => sums.has(b.id!)).map((b) => ({ id: b.id, reference: b.reference ?? b.id, packageName: b.packageName ?? "", createdAtMs: b.createdAtMs ?? null, ...sums.get(b.id!)! })),
  }, { headers: { "Cache-Control": "no-store" } });
}
