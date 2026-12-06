import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { ownerOnly, referralSummary } from "@/server/referrals";

// The owner's referral code, link details, earnings and withdrawals.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!ownerOnly(session)) return NextResponse.json({ message: "Only the business owner can see referrals." }, { status: 403 });
  const summary = referralSummary(session!.tid!);
  if (!summary) return NextResponse.json({ message: "Unknown business." }, { status: 404 });
  return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
}
