import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { billingCurrency } from "@/server/billing";
import { addAudit, getTenant, listTenants, updateTenant } from "@/server/store";
import { allReferrals, REFERRAL_MONTHS, REFERRAL_RATE } from "@/server/referrals";

// Super admin: every referral withdrawal request, newest first, and every referred business with its referrer.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const withdrawals = listTenants()
    .flatMap((t) => (t.referralWithdrawals ?? []).map((w) => ({ ...w, tenantId: t.id, business: t.name })))
    .sort((a, b) => b.at.localeCompare(a.at));
  return NextResponse.json({ withdrawals, referrals: allReferrals(), rate: REFERRAL_RATE * 100, months: REFERRAL_MONTHS, currency: billingCurrency() });
}

// PATCH { tenantId, id, status: "paid" | "rejected", note? }: settle a request after paying it by hand.
export async function PATCH(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { tenantId?: string; id?: string; status?: string; note?: string };
  if (body.status !== "paid" && body.status !== "rejected") return NextResponse.json({ message: "Status must be paid or rejected." }, { status: 400 });
  const tenant = getTenant(String(body.tenantId ?? ""));
  const target = tenant?.referralWithdrawals?.find((w) => w.id === body.id);
  if (!tenant || !target) return NextResponse.json({ message: "Withdrawal not found." }, { status: 404 });
  if (target.status !== "pending") return NextResponse.json({ message: "This withdrawal is already settled." }, { status: 409 });
  const status = body.status;
  const note = String(body.note ?? "").slice(0, 200) || undefined;
  updateTenant(tenant.id, {
    referralWithdrawals: tenant.referralWithdrawals!.map((w) => (w.id === target.id ? { ...w, status, note, settledAt: new Date().toISOString() } : w)),
  });
  addAudit({ type: "referral-withdrawal", text: `${guard.email} marked the referral withdrawal of ${target.amount} for "${tenant.name}" as ${status}`, tenantId: tenant.id, actor: guard.email });
  return NextResponse.json({ ok: true });
}
