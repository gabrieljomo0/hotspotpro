import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { mapFeatureOn, wifiHeardAt } from "@/server/networkMap";
import { findVoucher, list } from "@/server/packages";
import { routerRows } from "@/server/routerUsage";
import { staffMaySeeVoucher, staffOf } from "@/server/staff";
import { currentTenantId } from "@/server/store";
import { KEEP_DAYS, signalOfRouter, signalOfVoucher, signalOfVouchers } from "@/server/wifiSignal";

const DAY = 86_400_000;
const NO_STORE = { headers: { "Cache-Control": "no-store" } };

// Admin: Wi-Fi signal and rough distance over time.
//   ?code=ABC123            one voucher, each phone it was used on
//   ?router=10.7.0.1&days=1  everyone on one router (1, 7 or 30 days)
//   ?batch=vb-1&days=7       everyone on the vouchers of one batch
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const tenantId = currentTenantId();
  const q = new URL(request.url).searchParams;
  const code = (q.get("code") ?? "").trim().slice(0, 64);
  const ip = (q.get("router") ?? "").trim().slice(0, 200);
  const batch = (q.get("batch") ?? "").trim().slice(0, 100);
  if (!tenantId || (!code && !ip && !batch)) return NextResponse.json({ message: "Which voucher, batch or router?" }, { status: 400 });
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
    const days = [1, 7, 30].find((d) => d === Number(q.get("days"))) ?? 1;
    const named = <T extends { places: { router: string; ap: string }[]; devices: { router: string; ap: string }[] }>(r: T) => ({
      ...r,
      places: r.places.map((p) => ({ ...p, from: p.ap || nameOf(p.router) })),
      devices: r.devices.map((d) => ({ ...d, from: d.ap || nameOf(d.router) })),
    });
    if (batch) {
      const staff = session.st ? staffOf(session) : null;
      if (session.st && !staff) return NextResponse.json({ message: "That batch was not found." }, { status: 404 });
      const used = list<{ code?: string; batchId?: string | null; activatedAtMs?: number }>("vouchers").filter((v) => v?.batchId === batch && v.code && v.activatedAtMs && (!staff || staffMaySeeVoucher(staff, v as Record<string, unknown>)));
      const report = used.length ? await signalOfVouchers(tenantId, used.map((v) => v.code!), now - days * DAY, now) : null;
      return NextResponse.json(report ? { ...named(report), at: now, days } : { phones: 0, at: now, days }, NO_STORE);
    }
    const router = routers.find((r) => r.ip === ip);
    if (!router) return NextResponse.json({ message: "That router was not found." }, { status: 404 });
    const report = await signalOfRouter(tenantId, ip, now - days * DAY, now);
    return NextResponse.json({ ...named(report), at: now, days, collecting: mapFeatureOn(), ...wifiHeardAt(ip) }, NO_STORE);
  } catch (error) {
    console.error("[signal]", error);
    return NextResponse.json({ message: "The signal history could not be read. Try again in a minute." }, { status: 503 });
  }
}
