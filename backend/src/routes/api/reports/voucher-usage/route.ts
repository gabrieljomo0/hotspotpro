import { mayReadUse, reportCodes } from "@/server/agentCustomer";
import { staffMaySeeVoucher, staffOf } from "@/server/staff";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { businessPhone, normalizeMac, findPackageByName, findPastVoucher, findVoucher, list, packageBytes, packageSeconds, voucherBytes, voucherSeconds, voucherLimitBy, voucherUsesCalendar } from "@/server/packages";
import { routerForNas, routerRows } from "@/server/routerUsage";
import { isSale } from "@/server/saleRecords";
import { flowNow } from "@/server/networkMap";
import { siteKind } from "@/server/siteNames";
import { limitOf } from "@/server/speedNow";
import { type DeviceName, KEEP_DAYS, namesOfVoucher, openedOf, signalOfVoucher } from "@/server/wifiSignal";
import { canMove, moveOpen } from "@/server/voucherMove";
import { usedSeconds } from "@/server/radius";
import { voucherBalance } from "@/server/voucherBalance";
import { voucherHistory } from "@/server/voucherHistory";
import { UNNAMED, siteTrackingStatus, siteUsageFor } from "@/server/siteUsage";
import { currentTenantId, nasKeyOf, sessionsFor, usageSnapshot, voucherSpellsFor } from "@/server/store";

// Admin: everything known about how one voucher was used.
//   /api/reports/voucher-usage?code=ABC123
// Sessions (from RADIUS accounting), devices, data used, and the sites visited with data and time on each.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!mayReadUse(session)) return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const tenantId = currentTenantId();
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim();
  if (!tenantId || !code) return NextResponse.json({ message: "Which voucher?" }, { status: 400 });
  const live = findVoucher(code);
  const past = live ? null : findPastVoucher(code);
  const voucher = live ?? past;
  if (session.role === "agent" && (!voucher || !reportCodes(session)?.has(voucher.code.toLowerCase()))) return NextResponse.json({ message: "That voucher was not found." }, { status: 404 });
  if (session.st) {
    const staff = staffOf(session);
    if (!staff || !voucher || !staffMaySeeVoucher(staff, voucher as unknown as Record<string, unknown>, !!past)) return NextResponse.json({ message: "That voucher was not found." }, { status: 404 });
  }
  const own = await usageOf(tenantId, code, live, past);
  // Added to another voucher: its time and data are on that one, and so is the phone that used them.
  const holder = voucher?.addedTo ? findVoucher(voucher.addedTo) ?? findPastVoucher(voucher.addedTo) : null;
  const main = holder ? await usageOf(tenantId, holder.code, findVoucher(holder.code), findPastVoucher(holder.code)) : own;
  const joined = joinedOf(holder ?? voucher, main.history);
  const body = holder ? { ...own, devices: main.devices, opened: main.opened, limit: main.limit, balance: null, history: [], allowance: undefined, timeline: [] } : own;
  return NextResponse.json({ ...body, joined, history: body.history.map((h) => ({ ...h, sale: saleOf(h) })) });
}

type VoucherRow = NonNullable<ReturnType<typeof findVoucher>>;
type History = ReturnType<typeof voucherHistory>;
const anyVoucher = (code: string) => findVoucher(code) ?? list<VoucherRow>("salesHistory").find((v) => v?.code?.toLowerCase() === code.toLowerCase()) ?? null;

/** Whether a renewal or an added voucher counts in the revenue, and what for. Null: nothing was written down about it. */
function saleOf(h: History[number]) {
  const v = h.code && (h.kind === "renew" || h.kind === "bought") ? anyVoucher(h.code) : null;
  return v && { code: v.code, counted: isSale(v as never), price: v.soldPrice ?? null, online: v.saleType === "Online", byHand: !!v.freeByHand };
}

/** The voucher a phone started with and every one added to it, each with what it gave and what of it was used. Null when none was added. */
function joinedOf(first: VoucherRow | null, history: History) {
  if (!first) return null;
  const added = [...list<VoucherRow>("vouchers"), ...list<VoucherRow & { last?: Partial<VoucherRow> }>("salesHistory").map((v) => ({ ...v, ...v?.last }))]
    .filter((v, i, all) => v?.addedTo?.toLowerCase() === first.code.toLowerCase() && all.findIndex((x) => x?.code === v.code) === i)
    .sort((a, b) => (a.usedAtMs ?? 0) - (b.usedAtMs ?? 0));
  if (!added.length) return null;
  const rowOf = (v: VoucherRow) => history.find((h) => h.code === v.code) ?? history.find((h) => !h.code && h.kind === "bought" && Math.abs((h.at ?? 0) - (v.usedAtMs ?? 0)) < 5000);
  const member = (v: VoucherRow, h: History[number] | undefined, at: number | null) => {
    const pkg = findPackageByName(v.packageName), by = voucherLimitBy(v);
    return {
      code: v.code, packageName: v.packageName, at, price: v.soldPrice ?? null, counted: isSale(v as never), online: v.saleType === "Online", byHand: !!v.freeByHand,
      seconds: h?.time?.given ?? (pkg && by !== "data" ? packageSeconds(pkg) : null), bytes: h?.data?.given ?? (pkg && by !== "days" ? packageBytes(pkg) : null),
      time: h?.time ?? null, data: h?.data ?? null,
    };
  };
  const all = [member(first, history.find((h) => h.kind === "original"), first.activatedAtMs ?? null), ...added.map((v) => member(v, rowOf(v), v.usedAtMs ?? null))];
  const total = (of: (m: (typeof all)[number]) => number | null) => (all.some((m) => of(m) !== null) ? all.reduce((n, m) => n + (of(m) ?? 0), 0) : null);
  return { holder: first.code, vouchers: all, seconds: total((m) => m.seconds), bytes: total((m) => m.bytes), endsAt: first.expiresAtMs ?? null, status: first.status };
}

async function usageOf(tenantId: string, code: string, live: VoucherRow | null, past: ReturnType<typeof findPastVoucher>) {
  const voucher = live ?? past;
  const username = voucher?.code ?? code;

  // Sessions
  const routers = routerRows();
  const { nasLinks } = usageSnapshot();
  const routerName = (source: string, identifier?: string, nasIp?: string) => {
    const ip = routerForNas(nasKeyOf(source, identifier), { source, identifier, ip: nasIp, lastSeen: "" }, nasLinks, routers);
    return routers.find((r) => r.ip === ip)?.name ?? identifier ?? source;
  };
  const sessions = sessionsFor(username)
    .filter((s) => !s.simulated)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map((s) => ({
      id: s.id,
      startedAt: s.startedAt,
      endedAt: s.stoppedAt ?? null,
      lastUpdate: s.updatedAt,
      online: !s.stoppedAt && Date.now() - Date.parse(s.updatedAt) < 3 * 60_000,
      seconds: s.seconds,
      down: s.bytesOut,
      up: s.bytesIn,
      mac: s.callingStation ?? null,
      ip: s.framedIp ?? null,
      router: routerName(s.routerIp, s.nasIdentifier, s.nasIp),
    }));

  // Sites
  const { sites: rows, seen } = await siteUsageFor(tenantId, username);
  type Agg = { site: string; kind: string; down: number; up: number; minutes: number; firstSeen: string; lastSeen: string; hours: Record<string, number> };
  const bySite = new Map<string, Agg>();
  const byHour = new Map<string, { down: number; up: number }>();
  for (const r of rows) {
    const a = bySite.get(r.site) ?? { site: r.site, kind: r.site === UNNAMED ? "unnamed" : siteKind(r.site), down: 0, up: 0, minutes: 0, firstSeen: r.first_seen, lastSeen: r.last_seen, hours: {} };
    a.down += r.bytes_down;
    a.up += r.bytes_up;
    a.minutes += r.minutes;
    if (r.first_seen < a.firstSeen) a.firstSeen = r.first_seen;
    if (r.last_seen > a.lastSeen) a.lastSeen = r.last_seen;
    a.hours[r.hour] = (a.hours[r.hour] ?? 0) + r.bytes_down + r.bytes_up;
    bySite.set(r.site, a);
    const h = byHour.get(r.hour) ?? { down: 0, up: 0 };
    h.down += r.bytes_down;
    h.up += r.bytes_up;
    byHour.set(r.hour, h);
  }
  const sites = [...bySite.values()]
    .map(({ hours, ...a }) => ({ ...a, total: a.down + a.up, busiestHour: Object.entries(hours).sort((x, y) => y[1] - x[1])[0]?.[0] ?? null }))
    .sort((a, b) => b.total - a.total);

  // Devices: from sessions and from the router's reports.
  const devices = new Map<string, { mac: string; ip: string | null; router: string | null; firstSeen: string; lastSeen: string }>();
  const at = Date.now();
  for (const s of sessions) {
    if (!s.mac) continue;
    const d = devices.get(s.mac.toUpperCase()) ?? { mac: s.mac.toUpperCase(), ip: s.ip, router: s.router, firstSeen: s.startedAt, lastSeen: s.lastUpdate };
    if (s.startedAt < d.firstSeen) d.firstSeen = s.startedAt;
    if (s.lastUpdate > d.lastSeen) { d.lastSeen = s.lastUpdate; d.ip = s.ip; d.router = s.router; }
    devices.set(d.mac, d);
  }
  for (const r of seen) {
    const key = r.mac || r.ip;
    const d = devices.get(key) ?? { mac: r.mac, ip: r.ip, router: r.router, firstSeen: r.first_seen, lastSeen: r.last_seen };
    if (r.first_seen < d.firstSeen) d.firstSeen = r.first_seen;
    if (r.last_seen > d.lastSeen) { d.lastSeen = r.last_seen; d.ip = r.ip; d.router = r.router; }
    devices.set(key, d);
  }

  // Each phone: what it calls itself, and what was measured of it. What nobody measured stays null.
  const from = voucher?.activatedAtMs ?? at - KEEP_DAYS * 86_400_000;
  const [heard, names] = await Promise.all([signalOfVoucher(tenantId, username, from, at), namesOfVoucher(tenantId, username, from, at)]).catch(() => [[], new Map<string, DeviceName>()] as const);
  const opened = await openedOf(tenantId, username, from, at).catch(() => []);
  const rates = new Map(sessionsFor(username).filter((s) => !s.simulated && !s.stoppedAt && at - Date.parse(s.updatedAt) < 90_000 && s.rateDown !== undefined).map((s) => [normalizeMac(s.callingStation), { down: Math.round((s.rateDown ?? 0) * 8), up: Math.round((s.rateUp ?? 0) * 8) }]));
  const limit = voucher ? limitOf(voucher) : null;
  const phones = [...devices.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen)).map((d) => {
    const own = sessions.filter((s) => s.mac && normalizeMac(s.mac) === normalizeMac(d.mac)), online = own.some((s) => s.online);
    const signal = heard.find((h) => h.mac === normalizeMac(d.mac));
    const flow = online ? flowNow(normalizeMac(d.mac), at) ?? rates.get(normalizeMac(d.mac)) ?? null : null;
    return {
      ...d, ...names.get(normalizeMac(d.mac)), online,
      bytes: own.length ? own.reduce((n, s) => n + s.down + s.up, 0) : null,
      speed: flow && { down: flow.down, up: flow.up },
      signal: signal ? { now: online ? signal.now?.signal ?? null : null, avg: signal.avg, distance: (online && signal.now?.distance) || signal.distance, drops: signal.drops.length } : null,
    };
  });

  const sessionDown = sessions.reduce((n, s) => n + s.down, 0);
  const sessionUp = sessions.reduce((n, s) => n + s.up, 0);
  const siteDown = sites.reduce((n, s) => n + s.down, 0);
  const siteUp = sites.reduce((n, s) => n + s.up, 0);
  const pkg = voucher ? findPackageByName(voucher.packageName) : null;

  // On/off history: from the routers' "who is online" reports; for older use, from RADIUS sessions.
  // Data in each stretch comes from RADIUS sessions that ran in it (cloud login), else from the router's traffic reports.
  const now = Date.now();
  const raw = sessionsFor(username).filter((s) => !s.simulated);
  const spellRows = voucherSpellsFor(username).map((sp) => ({ bytes: sp.bytes ?? null, on: sp.on, off: sp.off ?? null, seen: sp.off ?? sp.seen ?? sp.on, router: sp.router, online: sp.off === undefined && now - (sp.seen ?? sp.on) < 3 * 60_000 }));
  const fromSessions = raw.map((s) => ({ bytes: null as number | null, on: Date.parse(s.startedAt), off: s.stoppedAt ? Date.parse(s.stoppedAt) : null, seen: Date.parse(s.stoppedAt ?? s.updatedAt), router: s.routerIp, online: !s.stoppedAt && now - Date.parse(s.updatedAt) < 3 * 60_000 }));
  const spells = (spellRows.length ? spellRows : fromSessions).sort((a, b) => a.on - b.on);
  const pkgForCap = voucher ? findPackageByName(voucher.packageName) : null;
  const capBytes = voucher && pkgForCap && voucherLimitBy(voucher) !== "days" ? voucherBytes(voucher, pkgForCap) : null;
  const hasData = raw.length > 0;
  const flowData = spells.some((sp) => sp.bytes !== null);
  let running = 0;
  const timeline = spells.map((sp) => {
    const end = sp.off ?? sp.seen;
    const used = hasData
      ? raw.filter((s) => Date.parse(s.startedAt) < end + 60_000 && Date.parse(s.stoppedAt ?? s.updatedAt) > sp.on - 60_000).reduce((n, s) => n + s.bytesIn + s.bytesOut, 0)
      : flowData
        ? sp.bytes ?? 0
        : null;
    if (used !== null) running += used;
    return {
      on: new Date(sp.on).toISOString(),
      off: sp.off ? new Date(sp.off).toISOString() : null,
      lastSeen: new Date(sp.seen).toISOString(),
      online: sp.online,
      router: routers.find((r) => r.ip === sp.router)?.name ?? sp.router,
      bytes: used,
      bytesLeft: used !== null && capBytes !== null ? Math.max(0, capBytes - running) : null,
    };
  });
  const allowance = {
    dataBytes: capBytes,
    seconds: voucher && pkgForCap ? voucherSeconds(voucher, pkgForCap) : null,
    startsAt: voucher?.activatedAtMs ? new Date(voucher.activatedAtMs).toISOString() : null,
    endsAt: voucher?.expiresAtMs ? new Date(voucher.expiresAtMs).toISOString() : null,
  };

  // The router's own counter decides when data is finished, so it is what the page shows. Traffic records count a
  // little differently, and are used only for routers without cloud login.
  const counted = sessionDown + sessionUp > 0;
  const down = counted ? sessionDown : siteDown;
  const up = counted ? sessionUp : siteUp;
  // What was given, used, lost and left. Both records of "online" count, so a gap in one is not taken for lost time.
  const facts = voucher && pkgForCap
    ? {
        now,
        limitBy: voucherLimitBy(voucher),
        calendar: voucherUsesCalendar(voucher),
        startedAt: voucher.activatedAtMs ?? null,
        endsAt: voucher.expiresAtMs ?? null,
        ended: voucher.status === "Expired",
        usedBytes: Math.max(voucher.bytesUsed ?? 0, down + up),
        countedSeconds: usedSeconds(voucher),
        online: [...spellRows, ...fromSessions].map((s) => ({ from: s.on, to: s.online ? now : s.off ?? s.seen })),
      }
    : null;
  const balance = facts && voucherBalance({ ...facts, givenSeconds: voucherSeconds(voucher!, pkgForCap!), givenBytes: capBytes });
  const history = facts && voucherHistory({ ...facts, packageSeconds: packageSeconds(pkgForCap!), packageBytes: capBytes === null ? null : packageBytes(pkgForCap!), extraSeconds: voucher!.extraSeconds ?? 0, extraBytes: voucher!.extraBytes ?? 0, changes: voucher!.changes ?? [] });

  return {
    balance,
    history: history ?? [],
    // Another phone may take it now (allowed by the business, or after a logout), and whether that can be allowed.
    move: live ? { can: canMove({ ...live, moves: 0 }), until: moveOpen(live, now) ? new Date(live.moveUntilMs!).toISOString() : null, allowed: !!live.moveAllowed } : null,
    code: username,
    found: !!voucher || sessions.length > 0 || rows.length > 0,
    voucher: voucher && {
      packageName: voucher.packageName,
      // Bought and no longer in the list since then.
      removedAt: past?.removedAtMs ? new Date(past.removedAtMs).toISOString() : null,
      price: (pkg as { price?: string } | null)?.price ?? null,
      status: voucher.status,
      generatedAt: voucher.generatedAt,
      firstUsedAt: voucher.activatedAtMs ? new Date(voucher.activatedAtMs).toISOString() : voucher.usedAtMs ? new Date(voucher.usedAtMs).toISOString() : null,
      expiresAt: voucher.expiresAtMs ? new Date(voucher.expiresAtMs).toISOString() : null,
      boundMac: voucher.boundMac ?? null,
      phone: businessPhone(voucher),
      // Sign-in details: the code is the username; a password only for vouchers made with one.
      password: voucher.password ?? null,
      limitBy: voucherLimitBy(voucher),
      firstRouter: (() => {
        const ip = (voucher as { firstRouterIp?: string }).firstRouterIp;
        return ip ? routers.find((r) => r.ip === ip)?.name ?? ip : null;
      })(),
    },
    totals: {
      down,
      up,
      seconds: sessions.reduce((n, s) => n + s.seconds, 0),
      sessions: sessions.length,
      sites: sites.filter((s) => s.site !== UNNAMED && s.kind !== "updates").length,
      online: sessions.some((s) => s.online) || timeline.some((t) => t.online),
    },
    sessions: sessions.slice(0, 200),
    timeline: timeline.slice(-300),
    allowance,
    devices: phones,
    // Times the login page opened on its phones after they had signed in: does it come back by itself?
    opened: opened.slice(-20),
    // The speed its package allows right now (Mbps, 0 = no limit).
    limit,
    // This server's clock: a computer that runs minutes behind showed an online customer as off.
    now,
    // Finished, and not renewed yet: neither online nor off.
    finished: (voucher?.changes ?? []).filter((c) => c.was && c.at > c.was).map((c) => ({ from: c.was, to: c.at })),
    sites,
    // Per site per hour (newest first, capped): the page shows the sites of any hour and Today / 7 days.
    // One row per site per hour: a saved part and a not-yet-saved part of the same hour are added together.
    siteHours: [
      ...rows
        .reduce((m, r) => {
          const key = `${r.site}|${r.hour}`;
          const cur = m.get(key) ?? { site: r.site, kind: r.site === UNNAMED ? "unnamed" : siteKind(r.site), hour: r.hour, bytes: 0, minutes: 0 };
          cur.bytes += r.bytes_down + r.bytes_up;
          cur.minutes = Math.min(60, cur.minutes + r.minutes);
          return m.set(key, cur);
        }, new Map<string, { site: string; kind: string; hour: string; bytes: number; minutes: number }>())
        .values(),
    ]
      .sort((a, b) => b.hour.localeCompare(a.hour))
      .slice(0, 4000),
    hourly: [...byHour.entries()].map(([hour, v]) => ({ hour, ...v })).sort((a, b) => a.hour.localeCompare(b.hour)),
    tracking: siteTrackingStatus(tenantId),
  };
}
