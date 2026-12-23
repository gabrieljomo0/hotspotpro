import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { accessDecision, giveDays, setAccessUntil } from "@/server/accessGate";
import { niceDay } from "@/server/superStats";
import { addAudit, getTenant, withTenant } from "@/server/store";

// Super admin sets the moment online access runs out. A time in the past locks the portal after the grace period.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { id } = await params;
  const tenant = getTenant(id);
  if (!tenant) return NextResponse.json({ message: "No such business." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { untilMs?: number; days?: number };
  const days = Number(body.days);
  if (Number.isFinite(days) && days > 0 && days <= 366) {
    giveDays(id, days);
    addAudit({ type: "access", text: `${guard.email} gave "${tenant.name}" ${days} free day${days === 1 ? "" : "s"}`, tenantId: id, actor: guard.email });
    return NextResponse.json(withTenant(id, () => accessDecision()));
  }
  const untilMs = Number(body.untilMs);
  // A date from 2020 up to ten years ahead: anything else is a slip.
  if (!(untilMs > Date.UTC(2020, 0, 1) && untilMs < Date.now() + 3660 * 86400000)) return NextResponse.json({ message: "Choose a date within the next ten years." }, { status: 400 });
  setAccessUntil(id, untilMs);
  addAudit({ type: "access", text: `${guard.email} set the subscription of "${tenant.name}" to end on ${niceDay(untilMs)}`, tenantId: id, actor: guard.email });
  return NextResponse.json(withTenant(id, () => accessDecision()));
}
