import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { mapFeatureOn, wifiHeardAt } from "@/server/networkMap";
import { findVoucher } from "@/server/packages";
import { routerRows } from "@/server/routerUsage";
import { staffMaySeeVoucher, staffOf } from "@/server/staff";
import { currentTenantId } from "@/server/store";
import { KEEP_DAYS, signalOfRouter, signalOfVoucher } from "@/server/wifiSignal";

const DAY = 86_400_000;
const NO_STORE = { headers: { "Cache-Control": "no-store" } };

// Admin: Wi-Fi signal and rough distance over time.
//   ?code=ABC123            one voucher, each phone it was used on
//   ?router=10.7.0.1&days=1  everyone on one router (1, 7 or 30 days)
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const tenantId = currentTenantId();
  const q = new URL(request.url).searchParams;
  const code = (q.get("code") ?? "").trim().slice(0, 64);
  const ip = (q.get("router") ?? "").trim().slice(0, 200);
  if (!tenantId || (!code && !ip)) return NextResponse.json({ message: "Which voucher or router?" }, { status: 400 });
  const now = Date.now();
  const routers = routerRows();
  const nameOf = (x: string) => routers.find((r) => r.ip === x)?.name ?? x;
  try {
    if (code) {
      const voucher = findVoucher(code);
      if (session.st) {
        const staff = staffOf(session);
        if (!staff || !voucher || !staffMaySeeVoucher(staff, voucher as unknown as Record<string, unknown>)) return NextResponse.json({ message: "That voucher was not found." }, { status: 404 });
      }
      const phones = await signalOfVoucher(tenantId, voucher?.code ?? code, voucher?.activatedAtMs ?? now - KEEP_DAYS * DAY, now);
      const from = (router: string, ap: string) => ap || nameOf(router);
      return NextResponse.json({
        phones: phones.map((p) => ({
          ...p,
          now: p.now && { ...p.now, from: from(p.now.router, p.now.ap) },
          points: p.points.map(({ router, ap, ...x }) => ({ ...x, from: from(router, ap) })),
        })),
        keepDays: KEEP_DAYS,
      }, NO_STORE);
    }
    const router = routers.find((r) => r.ip === ip);
    if (!router) return NextResponse.json({ message: "That router was not found." }, { status: 404 });
    const days = [1, 7, 30].find((d) => d === Number(q.get("days"))) ?? 1;
    const report = await signalOfRouter(tenantId, ip, now - days * DAY, now);
    return NextResponse.json({ ...report, at: now, days, router: nameOf(ip), collecting: mapFeatureOn(), ...wifiHeardAt(ip) }, NO_STORE);
  } catch (error) {
    console.error("[signal]", error);
    return NextResponse.json({ message: "The signal history could not be read. Try again in a minute." }, { status: 503 });
  }
}
