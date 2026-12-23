import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { accessDecision, extendAccess } from "@/server/accessGate";
import { addAudit, currentTenantId, currentTenantIsPro, getTenant } from "@/server/store";
import { creditReferral, monthlyFee } from "@/server/referrals";
import { EXTRAS, extraState, planOf } from "@/server/pricing";
import { paystackEnabled } from "@/server/billing";

// The signed-in business: is the captive portal open, and when does it lock?
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const decision = accessDecision();
  const tenant = getTenant(currentTenantId() ?? "");
  const extras = Object.fromEntries(EXTRAS.map((e) => [e.key, extraState(tenant?.id ?? "", e.key)]));
  const daysLeft = decision.locked ? 0 : Math.max(0, Math.ceil((decision.untilMs - Date.now()) / 86400000));
  // In the 7 days after the end: how long is left to renew before the Wi-Fi is deactivated.
  const graceDaysLeft = decision.mode === "grace" ? Math.max(0, Math.ceil((decision.graceEndsMs - Date.now()) / 86400000)) : 0;
  return NextResponse.json({ ...decision, daysLeft, graceDaysLeft, memberSince: tenant?.createdAt ?? null, plan: tenant?.plan === "Pro" ? "Pro" : "Standard", ownBrand: currentTenantIsPro(), extras, billPlan: tenant ? planOf(tenant) : "percent" }, { headers: { "Cache-Control": "no-store" } });
}

// Record a renewal. The router picks this up on its next check-in and unlocks the portal.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 403 });
  // An owner only gets months through a real payment (/api/billing/pay or /api/billing/momo).
  // Recording months by hand is for the platform owner (super admin) alone.
  if (!session.sup) {
    return paystackEnabled()
      ? NextResponse.json({ message: "Pay with Paystack to renew.", paystack: true }, { status: 402 })
      : NextResponse.json({ message: "Online payment is not available yet. Contact support to renew.", paystack: false }, { status: 402 });
  }
  const body = (await request.json().catch(() => ({}))) as { months?: number };
  const months = Number(body.months);
  if (!Number.isFinite(months) || months < 1 || months > 36) return NextResponse.json({ message: "Choose between 1 and 36 months." }, { status: 400 });
  const access = extendAccess(months);
  // A business that signed up through a referral link earns its referrer a share for the first months.
  const payer = currentTenantId();
  if (payer) creditReferral(payer, Math.round(months), Math.round(months) * monthlyFee());
  addAudit({ type: "access", text: `Online access renewed for ${Math.round(months)} month(s).`, tenantId: session.tid, actor: session.sub });
  return NextResponse.json(access);
}
