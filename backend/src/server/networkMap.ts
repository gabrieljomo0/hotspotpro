// Network map: takes in the reports of the router and of MikroTik access points / links, keeps them in
// memory (they refill within a minute after a restart), and hands them to networkMapTree.ts to be worked out.
// Saved per business ("networkMap", by router ip): what the owner set for each device (by MAC), whether it was
// last on or off, and the latest times something went off or came back.

import { createHash } from "node:crypto";
import { featuresFor } from "./features";
import { type AddedDevice, buildNetworkMap, type DeviceKind, type DeviceReport, type LeaseRow, type LiveTable, type Neighbor, type NetworkMap, normMac, ownerSet, type Place, REPORT_FRESH_MS, SEEN_KEEP_MS } from "./networkMapTree";
import { beatOf, currentTenantId, forEachTenant, getState, getTenant, listAccounts, setState } from "./store";

export type RouterRow = Record<string, unknown> & { ip?: string; name?: string; provisioningToken?: string; vendor?: string };
export type MapEvent = { at: string; name: string; kind: DeviceKind; port: string; off: boolean };
type Saved = { places: Record<string, Record<string, Place>>; log: Record<string, MapEvent[]> };

const ROUTER_OFFLINE_MS = 5 * 60_000; // same as the offline alert
const OFF_CONFIRM_MS = 3 * 60_000; // off this long before it is written down
const MAX_LINES = 6000;

type G = { live: Map<string, LiveTable>; devices: Map<string, Map<string, DeviceReport>>; keys: Map<string, { tenantId: string; token: string }>; keysAt: number; offSince: Map<string, number> };
const g = globalThis as unknown as { __hpNetMap?: G };
const mem = (): G => (g.__hpNetMap ??= { live: new Map(), devices: new Map(), keys: new Map(), keysAt: 0, offSince: new Map() });

/** Collected for businesses that have the feature, and for the platform owner's own business while it is being tested. */
export function mapFeatureOn(tenantId = currentTenantId()): boolean {
  if (!tenantId) return false;
  if (featuresFor(tenantId).includes("network-map")) return true;
  const owner = getTenant(tenantId)?.ownerAccountId;
  return !!owner && listAccounts().some((a) => a.id === owner && a.role === "superadmin");
}

const PORT = /^[A-Za-z0-9 ._:/+@-]{1,40}$/;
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
    else if (f[0] === "q" && PORT.test(f[2] ?? "")) servers.set(f[1], f[2]);
    else {
      const mac = normMac(f[1]);
      if (!mac) continue;
      if (f[0] === "s") t.self.push(mac);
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
      else if (f[0] === "w" && PORT.test(f[2] ?? "")) r.wifi.set(mac, { iface: f[2], signal: /^-?\d{1,3}/.exec(f[3] ?? "")?.[0] ?? "" });
    }
  }
  return r.macs.length ? r : null;
}

const slot = (token: string) => `${currentTenantId()}|${token}`;

export function recordLive(token: string, body: string) {
  mem().live.set(slot(token), parseLive(body));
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
  return true;
}

export function routerList(): RouterRow[] {
  const value = getState("routers")?.value;
  return Array.isArray(value) ? (value as RouterRow[]).filter((r) => r && typeof r === "object") : [];
}
/** Only MikroTik routers check in and report their ports. */
export const mappable = (r: RouterRow) => !!r.provisioningToken && !!r.ip && r.vendor !== "Cloud" && r.vendor !== "Ruijie";
const saved = (): Saved => {
  const v = getState("networkMap")?.value;
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Partial<Saved>;
  return { places: o.places ?? {}, log: o.log ?? {} };
};

export type RouterMap = NetworkMap & { events: MapEvent[]; reportAt: string | null; routerOnline: boolean };

export function mapOf(router: RouterRow, now = Date.now()): RouterMap {
  const token = router.provisioningToken ?? "";
  const beat = token ? beatOf(token) : null;
  const routerOnline = !!beat && now - Date.parse(beat) <= ROUTER_OFFLINE_MS;
  const live = mem().live.get(slot(token)) ?? null;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const links = Array.isArray(router.ispLinks) ? (router.ispLinks as { interface?: string }[]).map((l) => str(l?.interface)).filter(Boolean) : [];
  const added = getState("accessPoints")?.value;
  const map = buildNetworkMap(
    {
      routerOnline,
      live,
      reports: [...(mem().devices.get(slot(token))?.values() ?? [])],
      neighbors: (Array.isArray(router.neighbors) ? router.neighbors : []) as Neighbor[],
      added: (Array.isArray(added) ? (added as (AddedDevice & { routerIp?: string })[]) : [])
        .filter((a) => a && a.routerIp === router.ip)
        .map((a) => ({ id: str(a.id), name: str(a.name), macAddress: str(a.macAddress), ipAddress: str(a.ipAddress), model: str(a.model) })),
      pings: (router.apStatus && typeof router.apStatus === "object" ? router.apStatus : {}) as Record<string, { online: boolean; lastSeenAt?: string }>,
      places: saved().places[router.ip ?? ""] ?? {},
      portNames: (Array.isArray(router.ports) ? router.ports : []).filter((p): p is string => typeof p === "string"),
      wanPorts: [...new Set([str(router.wanInterface) || "ether1", ...(str(router.multiWanMode) && str(router.multiWanMode) !== "Single WAN" ? links : [])])],
      adminPort: str(router.managementPort),
    },
    now,
  );
  return { ...map, events: saved().log[router.ip ?? ""] ?? [], reportAt: live ? new Date(live.at).toISOString() : null, routerOnline };
}

export type NetworkRow = { tenantId: string; business: string; ip: string; router: string; online: boolean; reporting: boolean; on: number; off: { name: string; kind: DeviceKind; port: string }[]; cut: number; people: number };
/** Super admin: every router of every business in one line each. */
export function platformNetwork(): NetworkRow[] {
  const out: NetworkRow[] = [];
  forEachTenant((tenant) => {
    for (const r of routerList().filter(mappable)) {
      const map = mapOf(r);
      out.push({
        tenantId: tenant.id, business: tenant.name, ip: r.ip!, router: r.name ?? r.ip!, online: map.routerOnline, reporting: !!map.reportAt,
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
  if ("alert" in change) p.alert = change.alert === true || undefined;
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
    const live = token ? m.live.get(slot(token)) : undefined;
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
      if (!h.user || h.bypassed || !heard.has(h.mac) || added.has(h.mac) || ownerSet(of[h.mac]) || of[h.mac]?.seen || reports.some((r) => r.macs.includes(h.mac))) continue;
      people.add(h.mac);
      if (!of[h.mac]?.person) { of[h.mac] = { person: true }; changed = true; }
    }
    // Forget what has not been heard for a week, unless you set something on it.
    for (const [mac, p] of Object.entries(of)) {
      if (ownerSet(p) || added.has(mac) || heard.has(mac) || (p.seen && now - Date.parse(p.seen.at) < SEEN_KEEP_MS)) continue;
      if (!reports.some((r) => r.macs.includes(mac))) { delete of[mac]; m.offSince.delete(`${slot(token)}|${mac}`); changed = true; }
    }
    for (const d of map.devices) {
      if (people.has(d.mac)) continue;
      const key = `${slot(token)}|${d.mac}`;
      if (d.state === "on") m.offSince.delete(key);
      const p = of[d.mac] ?? {};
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
