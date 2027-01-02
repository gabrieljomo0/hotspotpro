import { mayReadUse, reportCodes } from "@/server/agentCustomer";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { findVoucher } from "@/server/packages";
import { staffMaySeeVoucher, staffOf } from "@/server/staff";
import { currentTenantId, voucherSpellBytes } from "@/server/store";

// Data each voucher has used, from the routers' traffic reports (for routers without cloud login).
//   GET /api/reports/voucher-data  ->  { data: { "<code lowercase>": bytes } }
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!mayReadUse(session)) return NextResponse.json({ message: "Admin only." }, { status: 401 });
  if (!currentTenantId()) return NextResponse.json({ data: {} });
  const all = voucherSpellBytes();
  const mine = reportCodes(session);
  if (mine) return NextResponse.json({ data: Object.fromEntries(Object.entries(all).filter(([code]) => mine.has(code.toLowerCase()))) });
  if (!session.st) return NextResponse.json({ data: all });
  const staff = staffOf(session);
  const data: Record<string, number> = {};
  for (const [code, bytes] of Object.entries(all)) {
    const v = findVoucher(code);
    if (staff && v && staffMaySeeVoucher(staff, v as unknown as Record<string, unknown>)) data[code] = bytes;
  }
  return NextResponse.json({ data });
}
