import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { ownerOnly, referralSummary, requestWithdrawal } from "@/server/referrals";
import { addAudit } from "@/server/store";

// POST { amount, method, account, accountName }: ask for referral earnings to be paid out.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!ownerOnly(session)) return NextResponse.json({ message: "Only the business owner can withdraw." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = requestWithdrawal(session!.tid!, body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  addAudit({
    type: "referral-withdrawal",
    text: `Asked to withdraw ${result.withdrawal.amount} of referral earnings to ${result.withdrawal.method} ${result.withdrawal.account}.`,
    tenantId: session!.tid,
    actor: session!.sub,
  });
  return NextResponse.json({ withdrawal: result.withdrawal, summary: referralSummary(session!.tid!) });
}
