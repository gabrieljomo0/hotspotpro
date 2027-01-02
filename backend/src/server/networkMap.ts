// Network map: takes in the reports of the router and of MikroTik access points / links, keeps them in
// memory (they refill within a minute after a restart), and hands them to networkMapTree.ts to be worked out.
// Saved per business ("networkMap", by router ip): what the owner set for each device (by MAC), whether it was
// last on or off, and the latest times something went off or came back.

import { createHash } from "node:crypto";
import { isLoginGateway } from "./cloudGateway";
import { equipmentOf } from "./deviceMakers";
import { featureOn } from "./features";
import { type AddedDevice, buildNetworkMap, type DeviceKind, type DeviceReport, type Flow, type InOut, type LeaseRow, type LiveTable, type MapPerson, type Neighbor, type NetworkMap, normMac, ownerSet, type Place, REPORT_FRESH_MS, SEEN_KEEP_MS } from "./networkMapTree";
import { bindingsFor } from "./ipBindings";
import { type IspLink, linePorts, type LineState } from "./multiWan";
import { findVoucher } from "./packages";
import { OPEN_WINDOW_MS } from "./radius";
import { limitOf } from "./speedNow";
import { bandOf, noteDevices, noteNames, noteOnAir, notePlaces, noteSignals } from "./wifiSignal";
import { reaches } from "./wifiReach";
import { isFree } from "./saleRecords";
import { allSessions, beatOf, currentTenantId, forEachTenant, getState, setState } from "./store";

export type RouterRow = Record<string, unknown> & { ip?: string; name?: string; provisioningToken?: string; vendor?: string };
export type MapEvent = { at: string; name: string; kind: DeviceKind; port: string; off: boolean };
type Saved = { places: Record<string, Record<string, Place>>; log: Record<string, MapEvent[]> };

const ROUTER_OFFLINE_MS = 5 * 60_000; // same as the offline alert
const OFF_CONFIRM_MS = 3 * 60_000; // off this long before it is written down
const QUIET_KEEP_MS = 10 * 60_000; // a device found by its maker must stay this long before it is remembered
const MAX_LINES = 6000;

type G = { /** Router → when its customers were last put on their access points. */ placed?: Map<string, number>; /** Router → when its devices were last remembered. */ noted?: Map<string, number>; live: Map<string, LiveTable>; devices: Map<string, Map<string, DeviceReport>>; keys: Map<string, { tenantId: string; token: string }>; keysAt: number; offSince: Map<string, number>; /** Quiet devices: on since, and last seen on. */ quiet: Map<string, { since: number; last: number }> };
const g = globalThis as unknown as { __hpNetMap?: G };
const mem = (): G => (g.__hpNetMap ??= { live: new Map(), devices: new Map(), keys: new Map(), keysAt: 0, offSince: new Map(), quiet: new Map() });

/** Collected for businesses that have the feature, and for the platform owner's own business while it is being tested. */
export const mapFeatureOn = (tenantId = currentTenantId()): boolean => featureOn("network-map", tenantId);
/** Access points found by their maker, letting one skip the login page, own photos and tips. */
export const foundOn = (tenantId = currentTenantId()): boolean => featureOn("found-aps", tenantId);

const PORT = /^[A-Za-z0-9 ._:/+@-]{1,40}$/;
const COUNT = /^\d{1,18}$/;
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
/** A voucher or username can hold any printable text; only the separator cannot be in it. */
const USER = /^[^\u0000-\u001f|]{1,64}$/;
/** Text a device typed about itself: printable, short, never markup. */
const text = (s: string | undefined, max = 60) => (s ?? "").replace(/[^\p{L}\p{N} ._:/+@()'&-]/gu, "").trim().slice(0, max);
const rows = (body: string) => body.split(/\r?\n/).slice(0, MAX_LINES).map((l) => l.split("|"));

/** The router's half-minute report (see networkMapScripts.ts for the lines). */
export function parseLive(body: string, now = Date.now()): LiveTable {
  const t: LiveTable = { at: now, self: [], ports: [], hosts: new Map(), hot: [], leases: new Map() };
  const users = new Map<string, string>();
  const servers = new Map<string, string>();
  const on = new Map<string, string>();
  for (const f of rows(body)) {
    if (f[0] === "p" && PORT.test(f[1] ?? "") && t.ports.length < 80) t.ports.push({ name: f[1], up: f[2] === "1", rate: text(f[3], 12) });
    else if (f[0] === "r") t.wifi ??= new Map();
    else if ((f[0] === "n" || f[0] === "g") && PORT.test(f[1] ?? "")) {
      const ip = (f[2] ?? "").split(/[/%]/)[0];
      const net = (t.nets ??= new Map()).get(f[1]) ?? { ip: "", gateway: "" };
      if (IPV4.test(ip) && t.nets.size < 200) t.nets.set(f[1], f[0] === "n" ? { ...net, ip: net.ip || ip } : { ...net, gateway: ip });
    }
    else if (f[0] === "b" && PORT.test(f[1] ?? "") && COUNT.test(f[2] ?? "") && COUNT.test(f[3] ?? "")) (t.bytes ??= new Map()).set(f[1], { in: Number(f[2]), out: Number(f[3]) });
    else if (f[0] === "q" && PORT.test(f[2] ?? "")) servers.set(f[1], f[2]);
    else {
      const mac = normMac(f[1]);
      if (!mac) continue;
      if (f[0] === "s") t.self.push(mac);
      else if (f[0] === "u") { if (COUNT.test(f[2] ?? "") && COUNT.test(f[3] ?? "")) (t.used ??= new Map()).set(mac, { in: Number(f[2]), out: Number(f[3]) }); }
      else if (f[0] === "w") { if (PORT.test(f[2] ?? "")) (t.wifi ??= new Map()).set(mac, { iface: f[2], signal: /^-?\d{1,3}/.exec(f[3] ?? "")?.[0] ?? "", band: bandOf(f[4]) }); }
      else if (f[0] === "h" && PORT.test(f[2] ?? "")) t.hosts.set(mac, f[2]);
      else if (f[0] === "o" && !t.hot.some((h) => h.mac === mac)) {
        t.hot.push({ mac, ip: IPV4.test(f[2] ?? "") ? f[2] : "", user: "", bypassed: false });
        if (f[3]) on.set(mac, f[3]);
      } else if (f[0] === "a" && USER.test(f[2] ?? "")) {
        users.set(mac, f[2]);
        if (!t.hot.some((h) => h.mac === mac)) t.hot.push({ mac, ip: IPV4.test(f[3] ?? "") ? f[3] : "", user: "", bypassed: false });
      } else if (f[0] === "l") {
        const lease: LeaseRow = { mac, ip: IPV4.test(f[2] ?? "") ? f[2] : "", option82: `${f[3] ?? ""} ${f[4] ?? ""}`.slice(0, 200), host: text(f.slice(5).join(" "), 40) };
        t.leases.set(mac, lease);
      }
    }
  }
  const self = new Set(t.self);
  t.hot = t.hot.filter((h) => !self.has(h.mac));
  for (const h of t.hot) {
    h.user = users.get(h.mac) ?? "";
    // A hotspot straight on a port (no bridge): everyone of that hotspot is on that port.
    const iface = servers.get(on.get(h.mac) ?? "");
    if (!t.hosts.has(h.mac) && iface && !/bridge/i.test(iface)) t.hosts.set(h.mac, iface);
  }
  return t;
}

/** What a MikroTik access point or link says about itself. */
export function parseDevice(body: string, now = Date.now()): DeviceReport | null {
  const r: DeviceReport = { at: now, identity: "", model: "", macs: [], hosts: new Map(), wifi: new Map() };
  for (const f of rows(body)) {
    if (f[0] === "i") r.identity = text(f.slice(1).join(" "));
    else if (f[0] === "m") r.model = text(f.slice(1).join(" "));
    else {
      const mac = normMac(f[1]);
      if (!mac) continue;
      if (f[0] === "s" && r.macs.length < 40 && !r.macs.includes(mac)) r.macs.push(mac);
      else if (f[0] === "h" && PORT.test(f[2] ?? "")) r.hosts.set(mac, f[2]);
      else if (f[0] === "w" && PORT.test(f[2] ?? "")) r.wifi.set(mac, { iface: f[2], signal: /^-?\d{1,3}/.exec(f[3] ?? "")?.[0] ?? "", band: bandOf(f[4]) });
    }
  }
  return r.macs.length ? r : null;
}

const slot = (token: string) => `${currentTenantId()}|${token}`;

/** Two reports closer than this say nothing about the speed (one sent twice). */
const SPEED_MIN_MS = 5000;
/** How fast each port and each customer goes, from what was counted now and in the report before. */
export function measureSpeed(live: LiveTable, before: LiveTable | undefined) {
  if (!live.bytes && !live.used) return;
  live.countedAt = live.at;
  const ms = before?.countedAt ? live.at - before.countedAt : 0;
  if (!before?.countedAt || ms > REPORT_FRESH_MS) return;
  if (ms < SPEED_MIN_MS) { live.bytes = before.bytes; live.used = before.used; live.countedAt = before.countedAt; live.speed = before.speed; return; }
  const rate = (now?: Map<string, InOut>, was?: Map<string, InOut>) => {
    const out = new Map<string, InOut>();
    // Counted from zero again after a restart or a new sign-in: that one waits for the next report.
    for (const [k, n] of now ?? []) { const w = was?.get(k); if (w && n.in >= w.in && n.out >= w.out) out.set(k, { in: Math.round(((n.in - w.in) * 8000) / ms), out: Math.round(((n.out - w.out) * 8000) / ms) }); }
    return out;
  };
  live.speed = { ports: rate(live.bytes, before.bytes), people: rate(live.used, before.used) };
}

export function recordLive(token: string, body: string, now = Date.now()) {
  const live = parseLive(body, now);
  nameFromLogins(live, now);
  measureSpeed(live, mem().live.get(slot(token)));
  mem().live.set(slot(token), live);
  noteNames(live.hot.flatMap((h) => { const host = live.leases.get(h.mac)?.host; return h.user && host ? [{ mac: h.mac, user: h.user, host }] : []; }), now);
  if (live.wifi) keepSignals(token, "", live.wifi);
  keepPlaces(token);
  keepDevices(token, live, now);
}

/** A router that lists who is signed in without their names: the open cloud logins say which voucher each phone is on. */
function nameFromLogins(live: LiveTable, now: number) {
  if (!live.hot.length || live.hot.some((h) => h.user)) return;
  const open = new Map<string, { user: string; at: string }>();
  for (const s of allSessions()) {
    const mac = s.stoppedAt || s.simulated || now - Date.parse(s.updatedAt) > OPEN_WINDOW_MS ? "" : normMac(s.callingStation);
    if (mac && s.updatedAt > (open.get(mac)?.at ?? "")) open.set(mac, { user: s.username, at: s.updatedAt });
  }
  for (const h of live.hot) h.user = open.get(h.mac)?.user ?? "";
}

/** What one phone does right now, on whichever router of this business it is: its speed in bits a second. */
export function flowNow(mac: string, now = Date.now()): (Flow & { at: number }) | null {
  const mine = `${currentTenantId()}|`;
  for (const [key, live] of mem().live) {
    if (!key.startsWith(mine) || now - live.at > REPORT_FRESH_MS) continue;
    const s = live.speed?.people.get(mac);
    if (s) return { down: s.out, up: s.in, at: live.at };
  }
  return null;
}

/** Who is on this router's network in a report: the devices on its ports and on its hotspot, not the router itself. */
function devicesIn(live: LiveTable) {
  const own = new Set(live.self), hot = new Map(live.hot.map((h) => [h.mac, h]));
  return [...new Set([...hot.keys(), ...live.hosts.keys()])].filter((mac) => !own.has(mac)).map((mac) => {
    const lease = live.leases.get(mac);
    return { mac, ip: hot.get(mac)?.ip || lease?.ip || "", host: lease?.host ?? "", user: hot.get(mac)?.user ?? "" };
  });
}
/** Every five minutes: remember what is on the network, for the IP Binding page. */
function keepDevices(token: string, live: LiveTable, now: number) {
  const at = (mem().noted ??= new Map());
  if (now - (at.get(slot(token)) ?? 0) < 5 * 60_000) return;
  const router = routerList().find((r) => r.provisioningToken === token);
  if (!router?.ip) return;
  at.set(slot(token), now);
  noteDevices(router.ip, devicesIn(live), now);
}
/** On the network of this router now, by its latest report. */
export function devicesNow(token: string | undefined, now = Date.now()) {
  const live = token ? mem().live.get(slot(token)) : undefined;
  return live && now - live.at <= REPORT_FRESH_MS ? devicesIn(live) : [];
}

/** Once a minute: which access point each customer is on, whatever its make. */
function keepPlaces(token: string, now = Date.now()) {
  const m = mem();
  const at = (m.placed ??= new Map());
  if (now - (at.get(slot(token)) ?? 0) < 55_000) return;
  at.set(slot(token), now);
  const router = routerList().find((r) => r.provisioningToken === token);
  if (!router?.ip || !m.live.get(slot(token))?.hot.some((h) => h.user)) return;
  notePlaces(router.ip, mapOf(router, now).devices.filter((d) => d.kind === "ap").flatMap((d) => d.people.map((p) => ({ mac: p.mac, user: p.user, ap: d.name }))), now);
}

/** Signal of the phones that are signed in (the router knows who; an access point only hears a MAC address). */
function keepSignals(token: string, ap: string, wifi: Map<string, { signal: string; band?: "" | "2" | "5" | "6" }>) {
  const live = mem().live.get(slot(token));
  const ip = routerList().find((r) => r.provisioningToken === token)?.ip;
  if (!ip || !live || Date.now() - live.at > REPORT_FRESH_MS) return;
  const userOf = new Map(live.hot.filter((h) => h.user).map((h) => [h.mac, h.user]));
  noteOnAir(ip, ap, [...wifi].map(([mac, w]) => ({ mac, user: userOf.get(mac) ?? "", signal: Number(w.signal) || 0 })));
  noteSignals(ip, ap, [...wifi].flatMap(([mac, w]) => { const user = userOf.get(mac); return user && w.signal ? [{ mac, user, signal: Number(w.signal), band: w.band ?? "" }] : []; }));
}

/** Whether a router, or a MikroTik access point behind it, can say how strong a phone's signal is. */
export function wifiHeardAt(ip: string): { reporting: boolean; ownWifi: boolean; accessPoints: number } {
  const token = routerList().find((r) => r.ip === ip)?.provisioningToken ?? "";
  const live = mem().live.get(slot(token));
  const fresh = !!live && Date.now() - live.at < REPORT_FRESH_MS;
  return { reporting: fresh, ownWifi: fresh && !!live.wifi, accessPoints: [...(mem().devices.get(slot(token))?.values() ?? [])].filter((d) => d.wifi.size > 0 && Date.now() - d.at < REPORT_FRESH_MS).length };
}

/** The key inside the command for a MikroTik access point: it can only send this report, nothing else. */
export const deviceKey = (token: string) => createHash("sha256").update(`network-map|${token}`).digest("hex").slice(0, 40);

export function routerForDeviceKey(key: string): { tenantId: string; token: string } | null {
  const m = mem();
  const now = Date.now();
  if ((!m.keys.has(key) && now - m.keysAt > 10_000) || now - m.keysAt > 5 * 60_000) {
    m.keysAt = now;
    m.keys = new Map();
    forEachTenant((tenant) => {
      for (const r of routerList()) if (r.provisioningToken) m.keys.set(deviceKey(r.provisioningToken), { tenantId: tenant.id, token: r.provisioningToken });
    });
  }
  return m.keys.get(key) ?? null;
}

export function recordDevice(token: string, body: string): boolean {
  const report = parseDevice(body);
  if (!report) return false;
  const m = mem();
  const of = m.devices.get(slot(token)) ?? new Map<string, DeviceReport>();
  for (const [mac, r] of of) if (Date.now() - r.at > 10 * 60_000 || r.macs.some((x) => report.macs.includes(x))) of.delete(mac);
  if (of.size >= 200) return false;
  of.set(report.macs[0], report);
  m.devices.set(slot(token), of);
  keepSignals(token, report.identity || report.macs[0], report.wifi);
  return true;
}

export function routerList(): RouterRow[] {
  const value = getState("routers")?.value;
  return Array.isArray(value) ? (value as RouterRow[]).filter((r) => r && typeof r === "object") : [];
}
/** Every router and gateway. A MikroTik reports its ports; for the others the map comes from who signs in through them. */
export const mappable = (r: RouterRow) => !!r.provisioningToken && !!r.ip;
const saved = (): Saved => {
  const v = getState("networkMap")?.value;
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Partial<Saved>;
  return { places: o.places ?? {}, log: o.log ?? {} };
};

export type RouterMap = NetworkMap & { /** Make and model of the router, as it says itself; "" until it did. */ model: string; mode: string; lines: MapLine[]; /** The router's address towards the customers. */ lanIp: string; events: MapEvent[]; reportAt: string | null; routerOnline: boolean; /** The gateway does not report by itself: "online" means used lately. */ byLogins: boolean; /** A MikroTik: it can let a device skip the login page. */ canAllow: boolean };

const LOGIN_PORT = "Customers";
const WAN_PORT = "WAN";
const GATEWAY_ACTIVE_MS = 30 * 60_000; // the same as the virtual gateway's page
const AP_SERVING_MS = 15 * 60_000;
const BRAND: Record<string, string> = { omada: "TP-Link Omada", eap: "TP-Link", ruijie: "Ruijie", cudy: "Cudy", mikrotik: "MikroTik", unifi: "UniFi", grandstream: "Grandstream", openwrt: "OpenWrt" };

/** What a gateway that never reports is known to have on it: its sign-ins, written like a router's own report. */
function fromLogins(router: RouterRow, reports: DeviceReport[], now: number) {
  const recent = (iso: unknown, ms: number) => typeof iso === "string" && now - Date.parse(iso) < ms;
  const open = allSessions().filter((s) => s.gatewayIp === router.ip && !s.simulated && !s.stoppedAt && recent(s.updatedAt, OPEN_WINDOW_MS));
  const apSeen: Record<string, string> = {};
  const own = normMac(router.deviceMac); // an access point added by itself is the gateway on its own map
  for (const [mac, at] of Object.entries((router.apSeen && typeof router.apSeen === "object" ? router.apSeen : {}) as Record<string, string>)) if (normMac(mac) && normMac(mac) !== own) apSeen[normMac(mac)] = at;
  const live: LiveTable = { at: now, self: [], ports: [{ name: WAN_PORT, up: true, rate: "" }, { name: LOGIN_PORT, up: true, rate: "" }], hosts: new Map(), hot: [], leases: new Map() };
  for (const [mac, at] of Object.entries(apSeen)) if (recent(at, AP_SERVING_MS)) live.hosts.set(mac, LOGIN_PORT);
  for (const s of [...open].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const mac = normMac(s.callingStation) || s.username;
    if (live.hot.some((h) => h.mac === mac)) continue;
    live.hot.push({ mac, ip: s.framedIp ?? "", user: s.username, bypassed: false });
    if (!live.hosts.has(mac)) live.hosts.set(mac, LOGIN_PORT);
    if (s.apMac && s.apMac !== own) { live.hosts.set(s.apMac, LOGIN_PORT); live.leases.set(mac, { mac, ip: s.framedIp ?? "", host: "", option82: s.apMac }); }
  }
  const last = [router.lastActiveAt, router.lastPortalAt, ...open.map((s) => s.updatedAt), ...reports.map((r) => new Date(r.at).toISOString())].filter((x): x is string => typeof x === "string").sort().pop() ?? null;
  return { live, apSeen, last, online: open.length > 0 || recent(last, GATEWAY_ACTIVE_MS) };
}

/** One internet line on the map. `use`: share = carries customers with the others, main = carries them all, standby = waits for the main one to fail. */
export type MapLine = { port: string; label: string; state: LineState | "unused" | null; since: string | null; use: "share" | "main" | "standby" | null; /** Something is, or lately was, really connected: a line that is only written in the settings is not drawn. */ here: boolean; ip: string; gateway: string };
/** A line that stopped this long ago was taken away, not lost. */
const LINE_GONE_MS = 7 * 86_400_000;
/** The router repeats its line report every ten minutes. */
const LINES_FRESH_MS = 15 * 60_000;

/** Every internet line set under Multi-WAN, how the router last found it, and what it is used for right now. */
export function mapLines(router: RouterRow, routerOnline: boolean, live: LiveTable | null, now = Date.now()): { mode: string; lines: MapLine[] } {
  const row = router as Record<string, unknown>;
  const mode = typeof row.multiWanMode === "string" ? row.multiWanMode : "Single WAN";
  const links = (Array.isArray(row.ispLinks) ? row.ispLinks : []) as IspLink[];
  const heard = Array.isArray(row.lineStates) ? (row.lineStates as { port: string; state: LineState; since: string; worked?: boolean }[]) : [];
  const told = routerOnline && typeof row.lineStatesAt === "string" && now - Date.parse(row.lineStatesAt) < LINES_FRESH_MS ? heard : [];
  const fresh = routerOnline && live && now - live.at < REPORT_FRESH_MS ? live : null;
  const lines = linePorts(mode, links, typeof row.managementPort === "string" ? row.managementPort : "").map((port, i): MapLine => {
    const t = told.find((x) => x?.port === port);
    // A pulled cable is in the port report first.
    const dark = fresh?.ports.find((p) => p.name === port)?.up === false;
    const found = dark ? "cable" : t?.state ?? null;
    const lit = fresh?.ports.find((p) => p.name === port)?.up === true;
    const last = heard.find((x) => x?.port === port);
    const empty = dark || (!lit && (!last || last.state === "cable"));
    const lately = !!last?.worked && (last.state !== "cable" || !(now - Date.parse(last.since) > LINE_GONE_MS));
    const link = links.find((l) => l?.interface?.trim() === port);
    const net = fresh?.nets?.get(port);
    const fixed = link?.connectionType === "Static";
    return {
      port,
      label: text(String(link?.label ?? ""), 40) || `ISP ${i + 1}`,
      state: found === "cable" && !t?.worked ? "unused" : found,
      since: t && t.state === found ? t.since : null,
      use: null,
      here: !empty || lately,
      ip: net?.ip || (fixed ? String(link?.address ?? "").split("/")[0].trim() : ""),
      gateway: net?.gateway || (fixed ? String(link?.gateway ?? "").trim() : ""),
    };
  });
  // Nothing known yet, or nothing plugged in at all: the first one stands for the internet.
  if (lines.length && !lines.some((l) => l.here)) lines[0].here = true;
  const real = lines.filter((l) => l.here);
  // Until the router sends its addresses: the one it gave at its check-in.
  if (real.length === 1 && real[0].state === "up" && !real[0].ip && typeof row.wanAddress === "string") real[0].ip = row.wanAddress;
  const working = lines.filter((l) => l.state === "up");
  for (const l of working) l.use = mode.startsWith("Load Balancing") && working.length > 1 ? "share" : l === working[0] ? "main" : "standby";
  return { mode: real.length > 1 ? mode : "Single WAN", lines };
}

/** "MikroTik hAP ax S"; for another brand what was written when it was added. */
function modelOf(router: RouterRow, logins: boolean): string {
  const named = text(typeof router.hardwareModel === "string" ? router.hardwareModel : "", 40);
  const model = named === "Unknown" ? "" : named;
  const brand = !logins ? "MikroTik" : router.vendor === "Cloud" ? BRAND[String(router.cloudBrand ?? "")] ?? "" : text(router.vendor, 20);
  return model.toLowerCase().startsWith(brand.toLowerCase()) && model ? model : [brand, model].filter(Boolean).join(" ");
}

export function mapOf(router: RouterRow, now = Date.now()): RouterMap {
  const token = router.provisioningToken ?? "";
  const reports = [...(mem().devices.get(slot(token))?.values() ?? [])];
  const logins = isLoginGateway(router) ? fromLogins(router, reports, now) : null;
  const beat = token ? beatOf(token) : null;
  const routerOnline = logins ? logins.online : !!beat && now - Date.parse(beat) <= ROUTER_OFFLINE_MS;
  const live = logins ? logins.live : mem().live.get(slot(token)) ?? null;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const links = Array.isArray(router.ispLinks) ? (router.ispLinks as { interface?: string }[]).map((l) => str(l?.interface)).filter(Boolean) : [];
  const added = getState("accessPoints")?.value;
  const devices: AddedDevice[] = (Array.isArray(added) ? (added as (AddedDevice & { routerIp?: string })[]) : [])
    .filter((a) => a && a.routerIp === router.ip)
    .map((a) => ({ id: str(a.id), name: str(a.name), macAddress: str(a.macAddress), ipAddress: str(a.ipAddress), model: str(a.model) }));
  if (logins) {
    const has = (mac: string) => devices.some((d) => normMac(d.macAddress) === mac) || reports.some((r) => r.macs.includes(mac));
    for (const d of (Array.isArray(router.vgDevices) ? router.vgDevices : []) as Record<string, unknown>[]) {
      const mac = normMac(d?.macAddress);
      if (mac && !has(mac)) devices.push({ id: "", name: str(d.name), macAddress: mac, ipAddress: "", model: str(d.model), brand: BRAND[str(d.brand)] ?? "" });
    }
    for (const mac of Object.keys(logins.apSeen)) if (!has(mac)) devices.push({ id: "", name: `Access point ${mac.slice(-5)}`, macAddress: mac, ipAddress: "", model: "" });
  }
  const quiet = foundOn();
  const reach = reaches();
  const map = buildNetworkMap(
    {
      quiet,
      reach: (ap) => reach(router.ip ?? "", ap),
      ...(logins || !live ? {} : { resting: restingOn(live, now) }),
      onlineNow: onlineOn(router),
      routerOnline,
      live,
      reports,
      neighbors: (Array.isArray(router.neighbors) ? router.neighbors : []) as Neighbor[],
      added: devices,
      pings: (router.apStatus && typeof router.apStatus === "object" ? router.apStatus : {}) as Record<string, { online: boolean; lastSeenAt?: string }>,
      places: saved().places[router.ip ?? ""] ?? {},
      ...(logins ? { loginPort: LOGIN_PORT, apSeen: logins.apSeen } : {}),
      portNames: logins ? [WAN_PORT, LOGIN_PORT] : (Array.isArray(router.ports) ? router.ports : []).filter((p): p is string => typeof p === "string"),
      wanPorts: logins ? [WAN_PORT] : [...new Set([str(router.wanInterface) || "ether1", ...(str(router.multiWanMode) && str(router.multiWanMode) !== "Single WAN" ? links : [])])],
      adminPort: str(router.managementPort),
    },
    now,
  );
  nameBound(map, router.ip ?? "");
  namePay(map);
  const wan = logins ? { mode: "Single WAN", lines: [] } : mapLines(router, routerOnline, live, now);
  const nets = !logins && live && routerOnline && now - live.at < REPORT_FRESH_MS ? live.nets : undefined;
  for (const p of map.ports) p.ip = nets?.get(p.name)?.ip || undefined;
  const speed = !logins && live && routerOnline && now - live.at < REPORT_FRESH_MS ? live.speed : undefined;
  if (speed) {
    for (const p of map.ports) {
      const s = speed.ports.get(p.name);
      // Into an internet port is a download; into any other port is what customers send.
      if (s) p.flow = p.role === "internet" ? { down: s.in, up: s.out } : { down: s.out, up: s.in };
    }
    for (const x of [...map.ports, ...map.devices, ...map.shared, { people: map.unplaced }]) for (const p of x.people) { const s = speed.people.get(p.mac); if (s) p.flow = { down: s.out, up: s.in }; }
  }
  const lanIp = nets?.get("hotspotpro-bridge")?.ip ?? [...(nets ?? [])].find(([name]) => /bridge/i.test(name))?.[1].ip ?? "";
  return { ...map, ...wan, model: modelOf(router, !!logins), lanIp, events: saved().log[router.ip ?? ""] ?? [], reportAt: logins ? logins.last : live ? new Date(live.at).toISOString() : null, routerOnline, byLogins: !!logins, canAllow: !logins && quiet };
}

/** Who is online on this router, by the rule of Active Users: signed in, its phone has not left the Wi-Fi, not paused or blocked. */
function onlineOn(router: RouterRow): Map<string, { user: string; mac: string; ip: string }> {
  const out = new Map<string, { user: string; mac: string; ip: string }>();
  if (router.disconnected) return out;
  const names = (v: unknown) => (Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && !!u) : []);
  const vouchers = getState("vouchers")?.value;
  const held = new Set((Array.isArray(vouchers) ? (vouchers as { code?: string; hold?: string }[]) : []).filter((v) => v?.hold && v.code).map((v) => v.code!.toUpperCase()));
  const add = (user: string, mac = "", ip = "") => { if (!held.has(user.toUpperCase())) out.set(user.toUpperCase(), { user, mac, ip }); };
  const away = new Set(names(router.awayUsers).map((u) => u.toUpperCase()));
  for (const u of names(router.liveUsers)) if (!away.has(u.toUpperCase())) add(u);
  const rows = getState("activeUsers")?.value;
  for (const r of (Array.isArray(rows) ? rows : []) as { voucherUsername?: string; macAddress?: string; ipAddress?: string; routerIp?: string; status?: string }[]) {
    if (!r || typeof r.voucherUsername !== "string" || !r.voucherUsername || r.routerIp !== router.ip) continue;
    if (r.status !== "Offline" || out.has(r.voucherUsername.toUpperCase())) add(r.voucherUsername, normMac(r.macAddress), String(r.ipAddress ?? "").replace(/[^0-9.]/g, ""));
  }
  return out;
}

/**
 * Phones on the network whose session the router closed because they were quiet (screen off), with the voucher that is
 * still theirs. They are signed in as far as the customer can tell: no login page, online as soon as they are used.
 */
function restingOn(live: LiveTable, now: number): Map<string, string> {
  const here = new Set([...live.hot.filter((h) => !h.user).map((h) => h.mac), ...(live.wifi?.keys() ?? [])]);
  const out = new Map<string, string>();
  if (!here.size) return out;
  const last = new Map<string, { user: string; at: string; left: boolean }>();
  for (const s of allSessions()) {
    const mac = normMac(s.callingStation);
    if (here.has(mac) && s.updatedAt > (last.get(mac)?.at ?? "")) last.set(mac, { user: s.username, at: s.updatedAt, left: !!s.byCustomer });
  }
  for (const [mac, s] of last) {
    const v = s.left ? null : findVoucher(s.user);
    if (!v || v.hold || v.status === "Expired" || (v.expiresAtMs && v.expiresAtMs <= now) || (v.boundMac && normMac(v.boundMac) !== mac)) continue;
    out.set(mac, v.code);
  }
  return out;
}

/** Who paid for their internet and who has it free (a giveaway, a reward or a free trial). */
function namePay(map: NetworkMap) {
  const people = [...map.ports, ...map.devices, ...map.shared].flatMap((x) => x.people).concat(map.unplaced).filter((p) => p.user);
  if (!people.length) return;
  const wanted = new Set(people.map((p) => p.user.toLowerCase()));
  const pay = new Map<string, "paid" | "free">();
  const limits = new Map<string, MapPerson["limit"]>();
  const vouchers = getState("vouchers")?.value;
  for (const v of (Array.isArray(vouchers) ? vouchers : []) as Record<string, unknown>[]) {
    const code = typeof v?.code === "string" ? v.code.toLowerCase() : "";
    if (wanted.has(code)) { pay.set(code, isFree(v) ? "free" : "paid"); limits.set(code, limitOf(v as { code: string; packageName?: string }) ?? undefined); }
  }
  for (const p of people) { p.pay = pay.get(p.user.toLowerCase()); p.limit = limits.get(p.user.toLowerCase()); }
}

/** Devices that are not signed in and are in IP Binding. */
function nameBound(map: NetworkMap, routerIp: string) {
  const waiting = [...map.ports, ...map.devices, ...map.shared].flatMap((x) => x.waiting);
  if (!waiting.length) return;
  const bound = new Map(bindingsFor(routerIp).map((b) => [b.value, { name: b.name, type: b.type }]));
  for (const p of waiting) p.bound = bound.get(p.mac) ?? bound.get(p.ip);
}

export type NetworkRow = { tenantId: string; business: string; ip: string; router: string; online: boolean; reporting: boolean; byLogins: boolean; on: number; off: { name: string; kind: DeviceKind; port: string }[]; cut: number; people: number };
/** Super admin: every router of every business in one line each. */
export function platformNetwork(): NetworkRow[] {
  const out: NetworkRow[] = [];
  forEachTenant((tenant) => {
    for (const r of routerList().filter(mappable)) {
      const map = mapOf(r);
      out.push({
        tenantId: tenant.id, business: tenant.name, ip: r.ip!, router: r.name ?? r.ip!, online: map.routerOnline, reporting: !!map.reportAt, byLogins: map.byLogins,
        on: map.devices.filter((d) => d.state === "on").length,
        off: map.devices.filter((d) => d.state === "off").map((d) => ({ name: d.name, kind: d.kind, port: d.port })),
        cut: map.devices.filter((d) => d.state === "cut").length, people: map.online,
      });
    }
  });
  return out;
}

const KINDS: DeviceKind[] = ["ap", "link", "switch", "router", "other"];

/** Save what the owner set for one device. Null clears a setting (back to working it out). */
export function setPlace(router: RouterRow, macRaw: unknown, change: Record<string, unknown>): string | null {
  const map = mapOf(router);
  const mac = normMac(macRaw);
  const known = map.devices.some((d) => d.mac === mac);
  const all = saved();
  const of = { ...(all.places[router.ip ?? ""] ?? {}) };
  if (!mac || (!known && !of[mac])) return "That device is not on this map.";
  const p: Place = { ...of[mac] };
  if ("name" in change) p.name = text(String(change.name ?? ""), 60) || undefined;
  if ("kind" in change) p.kind = KINDS.find((k) => k === change.kind);
  if ("hidden" in change) p.hidden = change.hidden === true || undefined;
  if ("alert" in change) p.alert = change.alert === true ? true : map.devices.find((d) => d.mac === mac)?.kind === "ap" ? false : undefined;
  if (("ignore" in change || "allow" in change) && !foundOn()) return "This is not available yet.";
  if ("ignore" in change) p.ignore = change.ignore === true || undefined;
  if ("allow" in change) {
    if (isLoginGateway(router)) return "Set this in the gateway's own settings.";
    p.allow = change.allow === true || undefined;
  }
  if ("under" in change) {
    const under = change.under === "port" ? "port" : normMac(change.under) || undefined;
    if (under && under !== "port") {
      if (under === mac || !map.devices.some((d) => d.mac === under)) return "Pick another device on this map.";
      const parentOf = new Map(map.devices.map((d) => [d.mac, d.parent]));
      for (let x: string | null | undefined = under; x; x = parentOf.get(x)) if (x === mac) return "That device is itself connected through this one.";
    }
    p.under = under;
  }
  of[mac] = JSON.parse(JSON.stringify(p)) as Place;
  setState("networkMap", { ...all, places: { ...all.places, [router.ip ?? ""]: of } }, "server");
  return null;
}

/** Devices of this router that you let through without the login page. */
export const allowedMacs = (routerIp: unknown): string[] => !foundOn() ? [] : Object.entries(saved().places[String(routerIp ?? "")] ?? {}).filter(([mac, p]) => p.allow && !p.ignore && normMac(mac) === mac).map(([mac]) => mac);

export type DeviceChange = { router: RouterRow; mac: string; name: string; kind: DeviceKind; port: string; off: boolean; alert: boolean };

/**
 * Every minute, inside a business: which devices went off or came back since the last look. Off must hold for
 * three minutes, and a device cut off because something before it is off is not reported by itself.
 */
export function deviceChanges(now = Date.now()): DeviceChange[] {
  const m = mem();
  const out: DeviceChange[] = [];
  const all = saved();
  let dirty = false;
  const routers = routerList();
  // Routers that were deleted: forget their devices.
  const places = { ...all.places };
  const log = { ...all.log };
  for (const ip of [...Object.keys(places), ...Object.keys(log)]) if (!routers.some((r) => r.ip === ip)) { delete places[ip]; delete log[ip]; dirty = true; }
  for (const router of routers) {
    const token = router.provisioningToken;
    const byLogins = isLoginGateway(router);
    const live = !token ? undefined : byLogins ? fromLogins(router, [...(m.devices.get(slot(token))?.values() ?? [])], now).live : m.live.get(slot(token));
    if (!token || !router.ip) continue;
    const map = live && now - live.at <= REPORT_FRESH_MS ? mapOf(router, now) : null;
    if (!live || !map?.routerOnline) {
      // Nothing was watched meanwhile: after a power cut every device gets its three minutes to start again.
      for (const key of m.offSince.keys()) if (key.startsWith(`${slot(token)}|`)) m.offSince.delete(key);
      continue;
    }
    const of = { ...(places[router.ip] ?? {}) };
    let changed = false;
    // A laptop that announces itself stays a person after it signs out.
    const list = getState("accessPoints")?.value;
    const added = new Set((Array.isArray(list) ? (list as { macAddress?: string }[]) : []).map((a) => normMac(a?.macAddress)));
    const heard = new Set((Array.isArray(router.neighbors) ? (router.neighbors as Neighbor[]) : []).map((n) => normMac(n?.mac)));
    const reports = [...(m.devices.get(slot(token))?.values() ?? [])];
    const people = new Set<string>();
    for (const h of live.hot) {
      if (!h.user || h.bypassed || (!heard.has(h.mac) && !(foundOn() && equipmentOf(h.mac, live.leases.get(h.mac)?.host))) || added.has(h.mac) || ownerSet(of[h.mac]) || of[h.mac]?.seen || reports.some((r) => r.macs.includes(h.mac))) continue;
      people.add(h.mac);
      if (!of[h.mac]?.person) { of[h.mac] = { person: true }; changed = true; }
    }
    // Forget what has not been heard for a week, unless you set something on it.
    for (const [mac, p] of Object.entries(of)) {
      if (ownerSet(p) || p.ignore || (p.person && live.hosts.has(mac)) || added.has(mac) || heard.has(mac) || (p.seen && now - Date.parse(p.seen.at) < SEEN_KEEP_MS)) continue;
      if (!reports.some((r) => r.macs.includes(mac))) { delete of[mac]; m.offSince.delete(`${slot(token)}|${mac}`); changed = true; }
    }
    for (const d of map.devices) {
      if (people.has(d.mac)) continue;
      // On these gateways only a device that reports for itself can be known to be off.
      if (byLogins && !of[d.mac]?.seen && !reports.some((r) => r.macs.includes(d.mac))) continue;
      const key = `${slot(token)}|${d.mac}`;
      if (d.state === "on") m.offSince.delete(key);
      const p = of[d.mac] ?? {};
      let stay = m.quiet.get(key);
      if (d.found && d.state === "on") {
        stay = { since: stay && now - stay.last < OFF_CONFIRM_MS ? stay.since : now, last: now };
        m.quiet.set(key, stay);
        if (!p.seen && now - stay.since < QUIET_KEEP_MS) continue; // someone passing by, perhaps
      }
      let state = p.state;
      if (d.state === "on") state = "on";
      else if (d.state === "off") {
        const since = m.offSince.get(key) ?? now;
        m.offSince.set(key, since);
        if (now - since >= OFF_CONFIRM_MS) state = "off";
      }
      const lastPort = d.port || p.lastPort;
      // A removed device you hid shows again by itself once it is back.
      const hidden = d.state === "on" ? undefined : p.hidden;
      // Written once an hour while it reports, and once with the exact time when it goes off.
      const own = reports.find((r) => r.macs.includes(d.mac));
      let seen = p.seen;
      if (own && (!seen || own.identity !== seen.name || own.model !== seen.model || own.at - Date.parse(seen.at) > 3_600_000 || (state === "off" && p.state !== "off"))) {
        seen = { name: own.identity, model: own.model, macs: own.macs.slice(0, 12), at: new Date(own.at).toISOString() };
      }
      if (d.found && !own) {
        if (d.state === "on" && (!seen || now - Date.parse(seen.at) > 3_600_000)) seen = { name: d.model || `${d.brand} ${d.mac.slice(-5)}`, model: d.model, macs: [d.mac], at: new Date(now).toISOString(), brand: d.brand };
        else if (seen && state === "off" && p.state !== "off" && stay) seen = { ...seen, at: new Date(stay.last).toISOString() };
      }
      if (state === p.state && lastPort === p.lastPort && hidden === p.hidden && seen === p.seen) continue;
      if (state && p.state && state !== p.state) {
        out.push({ router, mac: d.mac, name: d.name, kind: d.kind, port: d.port, off: state === "off", alert: d.alert });
        log[router.ip] = [{ at: new Date(now).toISOString(), name: d.name, kind: d.kind, port: d.port, off: state === "off" }, ...(log[router.ip] ?? [])].slice(0, 30);
      }
      of[d.mac] = JSON.parse(JSON.stringify({ ...p, person: undefined, state, lastPort, hidden, seen })) as Place;
      changed = true;
    }
    if (changed) { places[router.ip] = of; dirty = true; }
  }
  if (dirty) setState("networkMap", { places, log }, "server");
  return out;
}
