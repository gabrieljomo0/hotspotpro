import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { listPayments } from "@/server/store";
import { staffOf, staffPaymentFilter } from "@/server/staff";

// Admin: the payments ledger (newest first).
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const limit = Math.min(1000, Number(new URL(request.url).searchParams.get("limit") ?? 200) || 200);
  // A system user sees the payments made on their own routers only.
  const mine = staffPaymentFilter(session.st ? staffOf(session) : null);
  const rows = listPayments(session.st ? 1000 : limit).filter(mine).slice(0, limit);
  // The buyer's number and email are kept for the platform (super admin) only; a business sees the sale without it.
  const shown = session.sup ? rows : rows.map(({ phone: _p, recipientPhone: _r, marketingOptIn: _m, email: _e, ...rest }) => ({ ...rest, phone: "", recipientPhone: null }));
  return NextResponse.json({ payments: shown });
}
