import { mayReadUse, reportCodes } from "@/server/agentCustomer";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { mapFeatureOn, wifiHeardAt } from "@/server/networkMap";
import { findVoucher, list } from "@/server/packages";
import { routerRows } from "@/server/routerUsage";
import { filterForStaff, staffMaySeeVoucher, staffOf, staffPerms } from "@/server/staff";
import { REACHES, USUAL_REACH, reaches, setReach } from "@/server/wifiReach";
import { currentTenantId } from "@/server/store";
import { connectedTo } from "@/server/connectedTo";
import { KEEP_DAYS, signalOfRouter, signalOfVoucher, signalOfVouchers } from "@/server/wifiSignal";

const DAY = 86_400_000;
const NO_STORE = { headers: { "Cache-Control": "no-store" } };

// Admin: Wi-Fi signal and rough distance over time.
//   ?code=ABC123            one voucher, each phone it was used on
//   ?router=10.7.0.1&days=1  everyone on one router (1, 7 or 30 days)
//   ?batch=vb-1&days=0       everyone on the vouchers of one batch (0 = since it was first used)
// `visits`: the phones no signal is known for, of any make of access point, with where they were connected.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!mayReadUse(session)) return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const tenantId = currentTenantId();
  const q = new URL(request.url).searchParams;
  const code = (q.get("code") ?? "").trim().slice(0, 64);
  const ip = (q.get("router") ?? "").trim().slice(0, 200);
  const batch = (q.get("batch") ?? "").trim().slice(0, 100);
  if (!tenantId || (!code && !ip && !batch)) return NextResponse.json({ message: "Which voucher, batch or router?" }, { status: 400 });
  // An agent: one of their own vouchers or batches, never a whole router.
  const mine = reportCodes(session);
  if (mine && !batch && !(code && mine.has(code.toLowerCase()))) return NextResponse.json({ message: "That voucher was not found." }, { status: 404 });
  const now = Date.now();
  const routers = routerRows();
  const reach = reaches();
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
      const heard = new Set(phones.map((p) => p.mac));
      const visits = (await connectedTo(tenantId, [{ code: voucher?.code ?? code, mac: voucher?.boundMac }], 0, now)).filter((v) => (v.mac ? !heard.has(v.mac) : !phones.length));
      return NextResponse.json({
        phones: phones.map((p) => ({
          ...p,
          now: p.now && { ...p.now, from: from(p.now.router, p.now.ap) },
          points: p.points.map(({ router, ap, ...x }) => ({ ...x, from: from(router, ap) })),
        })),
        visits: visits.map((v) => ({ ...v, from: from(v.router, v.ap), routerName: nameOf(v.router) })),
        at: now, keepDays: KEEP_DAYS,
      }, NO_STORE);
    }
    const days = [1, 7, 30].find((d) => d === Number(q.get("days"))) ?? 1;
    const named = <T extends { places: { router: string; ap: string }[]; devices: { router: string; ap: string }[] }>(r: T) => ({
      ...r,
      places: r.places.map((p) => ({ ...p, from: p.ap || nameOf(p.router), reach: reach(p.router, p.ap) ?? USUAL_REACH })),
      devices: r.devices.map((d) => ({ ...d, from: d.ap || nameOf(d.router) })),
    });
    if (batch) {
      const span = q.get("days") === "0" ? 0 : days;
      const staff = session.st ? staffOf(session) : null;
      if (session.st && !staff) return NextResponse.json({ message: "That batch was not found." }, { status: 404 });
      const used = list<{ code?: string; batchId?: string | null; activatedAtMs?: number; usedAtMs?: number; boundMac?: string }>("vouchers").filter((v) => v?.batchId === batch && v.code && (v.activatedAtMs || v.usedAtMs) && (!mine || mine.has(v.code.toLowerCase())) && (!staff || staffMaySeeVoucher(staff, v as Record<string, unknown>)));
      if (!used.length) return NextResponse.json({ phones: 0, visits: [], at: now, days: span }, NO_STORE);
      const since = span ? now - span * DAY : used.reduce((first, v) => Math.min(first, v.activatedAtMs || v.usedAtMs || now), now) - 60_000;
      const report = await signalOfVouchers(tenantId, used.map((v) => v.code!), since, now);
      const heard = new Set(report.devices.map((d) => d.user.toLowerCase()));
      const visits = (await connectedTo(tenantId, used.map((v) => ({ code: v.code!, mac: v.boundMac })), since, now)).filter((v) => !heard.has(v.user.toLowerCase()));
      return NextResponse.json({ ...named(report), visits: visits.sort((a, b) => b.last - a.last).slice(0, 500).map((v) => ({ ...v, from: v.ap || nameOf(v.router), routerName: nameOf(v.router) })), at: now, days: span }, NO_STORE);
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

// How far the Wi-Fi of one access point (ap "" = the router itself) reaches: { router, ap, reach } in metres.
export async function POST(request: Request) {
  const no = (message: string, status: number) => NextResponse.json({ message }, { status });
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return no("Admin only.", 401);
  if (session.ro) return no("You are only viewing this business.", 403);
  const staff = session.st ? staffOf(session) : null;
  if (session.st && (!staff || !staffPerms(staff).routers)) return no("You are not allowed to do this. Ask the business owner.", 403);
  const body = (await request.json().catch(() => ({}))) as { router?: unknown; ap?: unknown; reach?: unknown };
  const row = routerRows().find((r) => r.ip === body.router);
  if (!row || (staff && !(filterForStaff(staff, "routers", [row]) as unknown[]).length)) return no("That router was not found.", 404);
  const metres = REACHES.find((m) => m === body.reach);
  if (!metres) return no("Choose how far it reaches.", 400);
  setReach(row.ip, String(body.ap ?? "").slice(0, 100), metres);
  return NextResponse.json({ ok: true });
}
