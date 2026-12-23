import { NextResponse } from "next/server";
import { canWrite } from "@/server/access";
import { sessionFromRequest } from "@/server/auth";
import { cleanRouter, cleanVouchers } from "@/server/cleanup";
import { list } from "@/server/packages";
import { filterForStaff, staffOf } from "@/server/staff";

// "Run clean-up now".   POST { routerIp } for one router's clean-up, or { } for the voucher clean-up policy.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { routerIp?: unknown };
  const ip = typeof body.routerIp === "string" ? body.routerIp : "";
  if (session.ro || session.role !== "admin" || !canWrite(session, ip ? "routerCleanup" : "voucherCleanup")) return NextResponse.json({ message: "You are not allowed to do this. Ask the business owner." }, { status: 403 });
  if (!ip) return NextResponse.json({ vouchers: cleanVouchers() });
  const mine = list<{ ip?: string }>("routers").filter((r) => r?.ip === ip);
  const staff = session.st ? staffOf(session) : null;
  if (!(staff ? (filterForStaff(staff, "routers", mine) as unknown[]) : mine).length) return NextResponse.json({ message: "That router is not in your list." }, { status: 404 });
  return NextResponse.json(cleanRouter(ip));
}
