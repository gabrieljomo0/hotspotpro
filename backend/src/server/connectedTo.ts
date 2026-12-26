// Which router or access point each voucher's phones were on, whatever its make. A MikroTik says how strong a phone's
// signal is (wifiSignal.ts); the others do not, but where the phone was is still known from its sessions.

import { macOf } from "./cloudGateway";
import { list } from "./packages";
import { routerForNas, routerRows } from "./routerUsage";
import { allSessions, allVoucherSpells, nasKeyOf, usageSnapshot, type RadiusSession } from "./store";
import { placesOfVouchers } from "./wifiSignal";

/** One phone on one router or access point ("" = the router itself, or one that did not say). */
export type Visit = { user: string; mac: string; router: string; ap: string; seconds: number; last: number; online: boolean };
type Row = Record<string, unknown>;
const ONLINE_MS = 3 * 60_000;

/** Access points by MAC: the name the owner gave, or one from the last letters. */
export function apNamer(): (mac: string) => string {
  const names = new Map<string, string>();
  const add = (rows: unknown) => { for (const d of (Array.isArray(rows) ? rows : []) as Row[]) { const mac = macOf(String(d?.macAddress ?? "")), name = String(d?.name ?? "").trim(); if (mac && name && !names.has(mac)) names.set(mac, name); } };
  add(list("accessPoints"));
  for (const r of routerRows() as unknown as Row[]) add(r.vgDevices);
  return (mac) => names.get(mac) ?? `Access point ${mac.slice(-5)}`;
}

/** The row of the router (or gateway) a session came through. */
export function sessionRouter(): (s: RadiusSession) => string {
  const routers = routerRows(), { nasLinks } = usageSnapshot();
  return (s) => s.gatewayIp || routerForNas(nasKeyOf(s.routerIp, s.nasIdentifier), { source: s.routerIp, identifier: s.nasIdentifier, ip: s.nasIp, lastSeen: "" }, nasLinks, routers) || s.nasIdentifier || s.routerIp;
}

/** Every phone of these vouchers (or of one router) since a time, one row for each place it was on. */
export function visitsOf(only: { users?: { code: string; mac?: string | null }[]; routerIp?: string }, since: number, now = Date.now()): Visit[] {
  const wanted = only.users && new Map(only.users.map((u) => [u.code.toLowerCase(), u]));
  const routerOf = sessionRouter(), apName = apNamer();
  const out = new Map<string, Visit>();
  const inSessions = new Set<string>();
  const add = (v: Visit) => {
    const id = `${v.user.toLowerCase()}|${v.mac}|${v.router}|${v.ap}`;
    const cur = out.get(id);
    if (!cur) out.set(id, v);
    else { cur.seconds += v.seconds; cur.online ||= v.online; cur.last = Math.max(cur.last, v.last); }
  };
  for (const s of allSessions()) {
    if (s.simulated || (wanted && !wanted.has(s.username.toLowerCase()))) continue;
    const last = Date.parse(s.stoppedAt ?? s.updatedAt);
    if (!(last >= since)) continue;
    const router = routerOf(s);
    if (only.routerIp && router !== only.routerIp) continue;
    inSessions.add(s.username.toLowerCase());
    const from = Math.max(since, Date.parse(s.startedAt) || last);
    add({ user: s.username, mac: macOf(s.callingStation ?? ""), router, ap: s.apMac ? apName(macOf(s.apMac) || s.apMac) : "", seconds: Math.max(0, Math.min(Number(s.seconds) || Infinity, (last - from) / 1000)), last, online: !s.stoppedAt && now - last < ONLINE_MS });
  }
  // Routers that sign people in by themselves send no sessions: their "who is online" reports say it.
  for (const [code, spells] of Object.entries(allVoucherSpells())) {
    if (inSessions.has(code) || (wanted && !wanted.has(code))) continue;
    for (const sp of spells) {
      const last = sp.off ?? sp.seen ?? sp.on;
      if (last < since || (only.routerIp && sp.router !== only.routerIp)) continue;
      const v = wanted?.get(code);
      add({ user: v?.code ?? code, mac: macOf(v?.mac ?? ""), router: sp.router, ap: "", seconds: Math.max(0, (last - Math.max(since, sp.on)) / 1000), last, online: sp.off === undefined && now - last < ONLINE_MS });
    }
  }
  return [...out.values()];
}

/** The same, with the access point the network map found for a phone whose session does not name one. */
export async function connectedTo(tenantId: string, users: { code: string; mac?: string | null }[], since: number, now = Date.now()): Promise<Visit[]> {
  const visits = visitsOf({ users }, since, now);
  if (!visits.some((v) => !v.ap)) return visits;
  const found = await placesOfVouchers(tenantId, users.map((u) => u.code), since, now);
  return visits.map((v) => {
    if (v.ap) return v;
    const mine = found.filter((p) => p.user.toLowerCase() === v.user.toLowerCase() && p.router === v.router && (!v.mac || p.mac === v.mac));
    const most = mine.sort((a, b) => b.minutes - a.minutes)[0];
    return most ? { ...v, ap: most.ap, mac: v.mac || most.mac } : v;
  });
}
