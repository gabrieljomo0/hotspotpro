import { mayReadUse, reportCodes } from "@/server/agentCustomer";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { findVoucher } from "@/server/packages";
import { siteKind } from "@/server/siteNames";
import { UNNAMED, siteTrackingStatus, siteUsageForTenant } from "@/server/siteUsage";
import { staffMaySeeVoucher, staffOf } from "@/server/staff";
import { currentTenantId } from "@/server/store";

// Traffic analytics for the whole business: which sites use the data, and which vouchers use the most.
//   /api/reports/traffic?range=today|7d&router=<router name>
// Built from the routers' site reports (traffic flows + DNS names), per voucher, per site, per hour.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!mayReadUse(session)) return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const tenantId = currentTenantId();
  if (!tenantId) return NextResponse.json({ message: "No business." }, { status: 400 });
  const url = new URL(request.url);
  const range = url.searchParams.get("range") === "7d" ? "7d" : "today";
  const routerWanted = (url.searchParams.get("router") ?? "").trim();
  const now = new Date();
  const since = range === "7d" ? new Date(now.getTime() - 7 * 86400_000) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const { sites: rows, seen } = await siteUsageForTenant(tenantId, since.toISOString());

  // Which router each voucher was last seen on (for the router filter).
  const routerOf = new Map<string, { router: string; at: string }>();
  for (const s of seen) {
    const cur = routerOf.get(s.username);
    if (!cur || s.last_seen > cur.at) routerOf.set(s.username, { router: s.router, at: s.last_seen });
  }
  const staff = session.st ? staffOf(session) : null;
  const mine = reportCodes(session, url.searchParams.get("agent") ?? "");
  const allowed = (username: string) => {
    if (mine && !mine.has(username.toLowerCase())) return false;
    if (!session.st) return true;
    const v = findVoucher(username);
    return !!staff && !!v && staffMaySeeVoucher(staff, v as unknown as Record<string, unknown>);
  };
  const kept = rows.filter((r) => allowed(r.username) && (!routerWanted || routerOf.get(r.username)?.router === routerWanted));

  const bySite = new Map<string, { site: string; kind: string; bytes: number; users: Set<string>; minutes: number }>();
  const byUser = new Map<string, { username: string; bytes: number; sites: Set<string> }>();
  let total = 0;
  let named = 0;
  for (const r of kept) {
    const b = r.bytes_down + r.bytes_up;
    total += b;
    if (r.site !== UNNAMED) named += b;
    const s = bySite.get(r.site) ?? { site: r.site, kind: r.site === UNNAMED ? "unnamed" : siteKind(r.site), bytes: 0, users: new Set<string>(), minutes: 0 };
    s.bytes += b;
    s.minutes += r.minutes;
    s.users.add(r.username);
    bySite.set(r.site, s);
    const u = byUser.get(r.username) ?? { username: r.username, bytes: 0, sites: new Set<string>() };
    u.bytes += b;
    if (r.site !== UNNAMED) u.sites.add(r.site);
    byUser.set(r.username, u);
  }
  const share = (b: number) => (total ? b / total : 0);
  return NextResponse.json({
    range,
    totals: { bytes: total, sites: [...bySite.keys()].filter((k) => k !== UNNAMED).length, users: byUser.size, named: total ? named / total : null },
    sites: [...bySite.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 200).map((s) => ({ site: s.site, kind: s.kind, bytes: s.bytes, users: s.users.size, minutes: s.minutes, share: share(s.bytes) })),
    users: [...byUser.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 100).map((u) => ({ username: u.username, bytes: u.bytes, sites: u.sites.size, share: share(u.bytes), router: routerOf.get(u.username)?.router ?? null })),
    routers: [...new Set(seen.filter((s) => allowed(s.username)).map((s) => s.router).filter(Boolean))].sort(),
    tracking: siteTrackingStatus(tenantId),
  });
}
