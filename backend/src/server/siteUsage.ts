// Sites visited per voucher.
//
//   router report (every minute, /api/provision/<token>/sites): who is online (voucher, device address, MAC)
//                                                             + the router's DNS cache (name → address)
//   traffic flows (NetFlow v5, netflow.ts):                     device address ↔ remote address, bytes, time
//
// A flow from a device address is matched to the voucher online at that address on that router, and the
// remote address to the name the router looked up for it. The result is added up per voucher, per site,
// per hour (data down / up and the minutes with traffic) and saved: in Supabase when the live database
// is there (table hotspotpro_site_usage), otherwise in a file next to the database.

import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, addSpellBytes, getState, withTenant } from "./store";
import { mainDomain, sharedName, siteName } from "./siteNames";
import { loginNames } from "./routeros";
import { SITE_ADDRESS, OLD_SITE_ADDRESS } from "./siteAddress";
import { supabaseEnabled } from "./supabaseRemote";

export const siteTrackingEnabled = () => process.env.HOTSPOTPRO_SITES !== "off";
export const flowPort = () => Number(process.env.HOTSPOTPRO_FLOW_PORT || 2055);
/** Where routers send traffic flows: the server's public IPv4 (the RADIUS address). */
export function flowTargetHost(): string | null {
  const host = (process.env.HOTSPOTPRO_FLOW_HOST || process.env.HOTSPOTPRO_RADIUS_HOST || "").trim();
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) ? host : null;
}

const HOUR = 3600_000;
const MINUTE = 60_000;
const CLIENT_TTL = 4 * MINUTE; // a device not in the last reports is not matched any more
const DNS_TTL = 3 * HOUR;
const SAME_TIME = 5 * MINUTE; // names this close together share an address; an older one has moved away from it
const NAME_WAIT = 2.5 * MINUTE; // two more reports
const WAITING_MAX = 5000;
/** Our own pages (the login page, this site): the customer is signing in, not visiting. */
const OWN = "";
const KEEP_DAYS = 90;
export const UNNAMED = "Unnamed (no site name)";

type Client = { user: string; mac: string; at: number; /** Who had this address just before, and until when. */ before?: { user: string; until: number } };
type RouterView = {
  tenantId: string;
  token: string;
  routerName: string;
  /** Device address → who is online there. */
  clients: Map<string, Client>;
  /** Address → the sites looked up at it (from the router's DNS cache), with when each was last in it. */
  dns: Map<string, Map<string, number>>;
  /** Traffic with an address no name is known for yet: the name often comes with the next report. */
  waiting: { user: string; remote: string; f: Flow; up: boolean; at: number }[];
  /** Voucher → site → bytes that were surely with it: settles an address that carries several sites. */
  sure: Map<string, Map<string, number>>;
  seenAt: number;
  /** "protocol|remote address|remote port|own port" → who opened it (see recordFlows). */
  opened: Map<string, { user: string; at: number }>;
  /** Last time a download was reported straight to a device's own address. */
  directAt: number;
  /** What the router says about sending traffic: on, and to how many places. Unknown: an older check-in. */
  sending?: { on: boolean; targets: number };
  /** Last time traffic records came from its address. */
  flowAt?: number;
};

export type SiteRow = {
  tenant_id: string; username: string; site: string; hour: string;
  bytes_down: number; bytes_up: number; minutes: number; first_seen: string; last_seen: string;
};
export type SeenRow = { tenant_id: string; username: string; mac: string; ip: string; router: string; first_seen: string; last_seen: string };

type G = {
  routers: Map<string, RouterView>; // key: the router's token
  /** Public address → the routers that called from it (token → when). A router with two ISPs has two. */
  sources: Map<string, Map<string, number>>;
  /** Flows that could not be placed yet, by the address they came from. */
  late: Map<string, Flow[]>;
  counts: { formats: Record<string, number>; flows: number; credited: number; translated: number; noRouter: number; loggedAt: number };
  pending: Map<string, SiteRow>;
  minutes: Map<string, Set<number>>;
  seen: Map<string, SeenRow>;
  /** Phones that were signed out: "business|voucher|phone" → when. */
  ended?: Map<string, number>;
  timer?: NodeJS.Timeout;
  lastPrune?: number;
  /** When Supabase said the tables are missing (supabase/site-usage.sql not run yet). */
  noTables?: number;
};
const g = globalThis as unknown as { __hpSites?: G };
function state(): G {
  if (!g.__hpSites) g.__hpSites = fresh();
  return g.__hpSites;
}
const fresh = (): G => ({
  routers: new Map(), sources: new Map(), late: new Map(), pending: new Map(), minutes: new Map(), seen: new Map(),
  counts: { formats: {}, flows: 0, credited: 0, translated: 0, noRouter: 0, loggedAt: Date.now() },
});

const SOURCE_TTL = 24 * HOUR;
const OPENED_TTL = 10 * MINUTE;
const LATE_TTL = 3 * MINUTE;
const LATE_MAX = 3000;

/** A router called from this public address (web or RADIUS). Its flows may come from any address it uses. */
export function noteRouterSource(token: string, source: string, now = Date.now()) {
  if (!token || !IPV4.test(source)) return;
  const s = state();
  const of = s.sources.get(source) ?? new Map<string, number>();
  of.set(token, now);
  s.sources.set(source, of);
  if (s.sources.size > 5000) for (const [ip, tokens] of s.sources) if ([...tokens.values()].every((at) => now - at > SOURCE_TTL)) s.sources.delete(ip);
}

/** The routers (their tokens) that called from this public address in the last day. */
export const routersCallingFrom = (source: string, now = Date.now()) => [...(state().sources.get(source) ?? [])].filter(([, at]) => now - at < SOURCE_TTL).map(([token]) => token);

/** A packet arrived on the flow port, in this NetFlow version (5, 9, 10 = IPFIX; anything else is not a router's). */
export function notePacket(version: number) {
  const c = state().counts;
  const v = version === 5 || version === 9 || version === 10 ? `v${version}` : "other";
  c.formats[v] = (c.formats[v] ?? 0) + 1;
  logCounts();
}

/** Every five minutes, one line with totals only: enough to see whether routers' traffic is being placed. */
function logCounts(now = Date.now()) {
  const c = state().counts;
  if (now - c.loggedAt < 5 * MINUTE) return;
  const formats = Object.entries(c.formats).map(([v, n]) => `${n} ${v}`).join(", ") || "no";
  console.log(`[hotspotpro] traffic flows: ${formats} packets, ${c.flows} flows, ${c.credited} credited (${c.translated} by connection), ${c.noRouter} from an unknown address`);
  const views = [...state().routers.values()].filter((v) => now - v.seenAt < 5 * MINUTE);
  if (views.length) console.log(`[hotspotpro] traffic flows: ${views.length} routers reporting, ${views.filter((v) => v.sending?.on && v.sending.targets > 0).length} set to send traffic, ${views.filter((v) => now - (v.flowAt ?? 0) < 5 * MINUTE).length} sending it`);
  state().counts = { ...fresh().counts, loggedAt: now };
}

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const MAC = /^[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}$/;
const USER = /^[A-Za-z0-9_.@-]{1,64}$/;
const HOST = /^[A-Za-z0-9_.-]{1,253}$/;

/** The router's minute report. `source` is the public address it called from. */
export function recordRouterReport(input: { tenantId: string; token: string; routerName: string; source: string; body: string; now?: number; /** The names of the router's own login page. */ loginNames?: string[] }) {
  const now = input.now ?? Date.now();
  const s = state();
  const view: RouterView = s.routers.get(input.token) ?? { tenantId: input.tenantId, token: input.token, routerName: input.routerName, clients: new Map(), dns: new Map(), waiting: [], sure: new Map(), seenAt: now, opened: new Map(), directAt: 0 };
  view.tenantId = input.tenantId;
  view.token = input.token;
  view.routerName = input.routerName;
  view.seenAt = now;
  const amp = input.body.indexOf("&d=");
  const head = amp >= 0 ? input.body.slice(0, amp) : input.body;
  const sending = /&f=([a-z]+)(?:,(\d+))?$/.exec(head);
  if (sending) view.sending = { on: sending[1] === "true" || sending[1] === "yes", targets: Number(sending[2] ?? 0) };
  const users = head.replace(/&f=[^&]*$/, "").replace(/^u=/, "");
  const dns = amp >= 0 ? input.body.slice(amp + 3) : "";
  let clients = 0;
  for (const part of users.split(";")) {
    const [user, ip, mac] = part.split("|").map((x) => decodeURIComponent(x || "").trim());
    if (!user || !USER.test(user) || !IPV4.test(ip ?? "")) continue;
    const old = view.clients.get(ip), oldEnd = old && old.user !== user ? s.ended?.get(`${input.tenantId}|${old.user}|${old.mac}`) : undefined;
    const before = old?.user === user ? old.before : oldEnd ? { user: old!.user, until: oldEnd } : undefined;
    view.clients.set(ip, { user, mac: MAC.test(mac ?? "") ? mac.toUpperCase() : "", at: now, ...(before ? { before } : {}) });
    clients += 1;
    const seenKey = `${input.tenantId}|${user}|${mac || ip}`;
    const prev = s.seen.get(seenKey);
    s.seen.set(seenKey, {
      tenant_id: input.tenantId, username: user, mac: MAC.test(mac ?? "") ? mac.toUpperCase() : "", ip, router: input.routerName,
      first_seen: prev?.first_seen ?? new Date(now).toISOString(), last_seen: new Date(now).toISOString(),
    });
  }
  // CNAME first so A records can be credited to the name that was asked for.
  const cname = new Map<string, string>(); // target → asked
  const aRecords: [string, string][] = [];
  for (const part of dns.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = decodeURIComponent(part.slice(0, eq)).trim().toLowerCase().replace(/\.$/, "");
    const data = decodeURIComponent(part.slice(eq + 1)).trim().toLowerCase().replace(/\.$/, "");
    if (!HOST.test(name) || !data) continue;
    if (IPV4.test(data)) aRecords.push([name, data]);
    else if (HOST.test(data)) cname.set(data, name);
  }
  for (const [name, ip] of aRecords) {
    let asked = name;
    for (let hops = 0; hops < 5 && cname.has(asked); hops += 1) asked = cname.get(asked)!;
    const site = ownHost(asked, input.loginNames) ? OWN : siteName(asked);
    view.dns.set(ip, (view.dns.get(ip) ?? new Map<string, number>()).set(site, now));
  }
  for (const [ip, c] of view.clients) if (now - c.at > CLIENT_TTL) view.clients.delete(ip);
  for (const [ip, names] of view.dns) {
    for (const [site, at] of names) if (now - at > DNS_TTL) names.delete(site);
    if (!names.size) view.dns.delete(ip);
  }
  if (view.sure.size > 5000) view.sure.clear();
  if (view.dns.size > 20000) view.dns.clear();
  for (const [k, o] of view.opened) if (now - o.at > OPENED_TTL) view.opened.delete(k);
  s.routers.set(input.token, view);
  settle(view, now);
  noteRouterSource(input.token, input.source, now);
  logCounts();
  ensureFlushing();
  return { clients, names: aRecords.length };
}

const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return ""; } };
const ownHost = (host: string, login?: string[]) => !!login?.includes(host) || [SITE_ADDRESS, OLD_SITE_ADDRESS, process.env.HOTSPOTPRO_PUBLIC_URL || ""].some((u) => hostOf(u) === host);
/** The router itself, or another device in the shop: not the internet. */
const PRIVATE = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|127\.|169\.254\.|2(?:2[4-9]|[3-5]\d)\.)/;

/** The site behind an address for this voucher. undefined: no name known (yet). */
function siteAt(view: RouterView, user: string, remote: string, bytes: number): string | undefined {
  const names = view.dns.get(remote);
  if (!names?.size) return undefined;
  const newest = Math.max(...names.values());
  const sites = [...names].filter(([, at]) => newest - at <= SAME_TIME).map(([site]) => site);
  const mine = view.sure.get(user) ?? new Map<string, number>();
  if (sites.length === 1) {
    if (sites[0] !== OWN) view.sure.set(user, mine.set(sites[0], (mine.get(sites[0]) ?? 0) + bytes));
    return sites[0];
  }
  // Several sites at one address: the one this voucher is known to use, else nobody can tell.
  const used = sites.filter((x) => mine.has(x)).sort((a, b) => mine.get(b)! - mine.get(a)!)[0];
  return used ?? sharedName(sites) ?? UNNAMED;
}

/** Traffic that waited for a name: counted under it now, or without one when it has waited long enough. */
function settle(view: RouterView, now: number, all = false) {
  view.waiting = view.waiting.filter((w) => {
    const site = siteAt(view, w.user, w.remote, w.f.bytes) ?? (all || now - w.at > NAME_WAIT ? UNNAMED : undefined);
    if (site === undefined) return true;
    if (site !== OWN) add(view.tenantId, w.user, site, w.f, w.up);
    return false;
  });
}
/** Before the server stops: what still waits is counted, so nothing is lost. */
export function settleNames() {
  for (const view of state().routers.values()) settle(view, Date.now(), true);
}
/** What still waits for a name, as rows: it is already used data, so the pages count it. */
function waitingRows(tenantId: string, username?: string): SiteRow[] {
  const rows: SiteRow[] = [];
  for (const view of state().routers.values()) if (view.tenantId === tenantId) for (const { user, f, up } of view.waiting) if (!username || user === username) {
    const last = Math.max(f.first, f.last);
    rows.push({ tenant_id: tenantId, username: user, site: UNNAMED, hour: new Date(Math.floor(last / HOUR) * HOUR).toISOString(), bytes_down: up ? 0 : f.bytes, bytes_up: up ? f.bytes : 0, minutes: 0, first_seen: new Date(f.first).toISOString(), last_seen: new Date(last).toISOString() });
  }
  return rows;
}

/**
 * Saved rows as they are shown: times written one way (the database writes them differently, and one hour counted as
 * two), today's names for sites saved under an older one, and our own login page left out.
 */
function shown(tenantId: string, rows: SiteRow[]): SiteRow[] {
  const routers = withTenant(tenantId, () => getState("routers")?.value);
  const own = new Set([mainDomain(hostOf(SITE_ADDRESS)), ...(Array.isArray(routers) ? (routers as { name?: string; dnsName?: string }[]) : []).flatMap((r) => loginNames(String(r?.name ?? ""), r?.dnsName).map(mainDomain))]);
  const iso = (t: string) => new Date(t).toISOString();
  return rows.filter((r) => !own.has(r.site)).map((r) => ({
    ...r, site: /^[a-z0-9.-]+\.[a-z]+$/.test(r.site) ? siteName(r.site) : r.site, hour: iso(r.hour), first_seen: iso(r.first_seen), last_seen: iso(r.last_seen),
    bytes_down: Number(r.bytes_down), bytes_up: Number(r.bytes_up), minutes: Number(r.minutes),
  }));
}

export type Flow = { src: string; dst: string; bytes: number; first: number; last: number; sport?: number; dport?: number; proto?: number };

/** The router closes its books on a voucher a moment before the last of its traffic is reported. */
const END_SLACK = 5_000;
/** A phone was signed out: what it still sends (the login page, the phone's own services) is not this voucher's. */
export function noteEnded(tenantId: string, user: string, mac: string, at = Date.now()) {
  const s = state(), ended = (s.ended ??= new Map());
  ended.set(`${tenantId}|${user}|${mac.toUpperCase()}`, at);
  if (ended.size > 20_000) for (const [k, t] of ended) if (at - t > HOUR) ended.delete(k);
}
export function noteStarted(tenantId: string, user: string, mac: string) {
  state().ended?.delete(`${tenantId}|${user}|${mac.toUpperCase()}`);
}
/** The voucher a device's traffic of this moment belongs to, or null when it was signed out. */
function userAt(view: RouterView, c: Client, at: number): string | null {
  if (c.before && at <= c.before.until + END_SLACK) return c.before.user;
  const end = c.mac ? state().ended?.get(`${view.tenantId}|${c.user}|${c.mac}`) : undefined;
  return end !== undefined && at > end + END_SLACK ? null : c.user;
}

type Hit = { view: RouterView; user: string; remote: string; up: boolean; translated?: boolean };

/**
 * Whose traffic is this flow, among the routers behind one public address? Two shops behind the same address can
 * both have a 10.5.50.20: when more than one fits, it is left out rather than shown on the wrong voucher.
 */
function whose(views: RouterView[], f: Flow, now: number): Hit | null {
  const hits: Hit[] = [];
  for (const view of views) {
    const from = view.clients.get(f.src);
    const to = from ? undefined : view.clients.get(f.dst);
    const user = from || to ? userAt(view, (from ?? to)!, Math.max(f.first, f.last)) : null;
    if (user) hits.push({ view, user, remote: from ? f.dst : f.src, up: !!from });
  }
  if (hits.length) return hits.length === 1 ? hits[0] : null;
  // A download can be reported to the router's own ISP address (before it is translated back to the device). The
  // device is then known from the connection it opened: same site, same ports. Not used where downloads are
  // reported to the device itself, or they would count twice.
  if (!f.sport || !f.dport) return null;
  for (const view of views) {
    if (now - view.directAt < HOUR) continue;
    const o = view.opened.get(`${f.proto}|${f.src}|${f.sport}|${f.dport}`);
    if (o && now - o.at < OPENED_TTL) hits.push({ view, user: o.user, remote: f.src, up: false, translated: true });
  }
  return hits.length === 1 ? hits[0] : null;
}

/** Traffic flows from one router (`exporter` = the address its packets came from). */
export function recordFlows(exporter: string, flows: Flow[], now = Date.now()) {
  const s = state();
  s.counts.flows += flows.length;
  const views: RouterView[] = [];
  for (const [token, at] of s.sources.get(exporter) ?? []) {
    const view = now - at < SOURCE_TTL ? s.routers.get(token) : undefined;
    if (view) { view.flowAt = now; views.push(view); }
  }
  if (!views.length) s.counts.noRouter += flows.length;
  logCounts(now);
  if (!views.length) return 0;
  let used = 0;
  const perUser = new Map<string, { view: RouterView; user: string; bytes: number; at: number }>();
  const take = (f: Flow): boolean => {
    const hit = whose(views, f, now);
    if (!hit) return false;
    const { view, user, remote, up } = hit;
    if (PRIVATE.test(remote)) return true;
    if (up && f.sport && f.dport && view.opened.size < 50_000) view.opened.set(`${f.proto}|${f.dst}|${f.dport}|${f.sport}`, { user, at: now });
    if (!up && !hit.translated) view.directAt = now;
    if (hit.translated) s.counts.translated += 1;
    const site = siteAt(view, user, remote, f.bytes) ?? (view.waiting.length < WAITING_MAX ? undefined : UNNAMED);
    if (site === undefined) view.waiting.push({ user, remote, f, up, at: now });
    else if (site !== OWN) add(view.tenantId, user, site, f, up);
    const key = `${view.token}|${user}`;
    const u = perUser.get(key) ?? { view, user, bytes: 0, at: 0 };
    u.bytes += f.bytes;
    u.at = Math.max(u.at, f.first, f.last);
    perUser.set(key, u);
    used += 1;
    return true;
  };
  // Those waiting from before are tried again after the new ones: the connection may only be known now.
  const waiting = (s.late.get(exporter) ?? []).filter((f) => now - Math.max(f.first, f.last) < LATE_TTL);
  const later = flows.filter((f) => f.bytes > 0 && !take(f));
  const still = [...waiting, ...later].filter((f) => f.sport && f.dport && !take(f));
  if (still.length) s.late.set(exporter, still.slice(-LATE_MAX));
  else s.late.delete(exporter);
  s.counts.credited += used;
  // The same data, counted into each voucher's current on/off stretch.
  for (const u of perUser.values()) {
    try {
      withTenant(u.view.tenantId, () => addSpellBytes(u.user, u.bytes, u.at || now));
    } catch {
      /* the stretch total is extra; the site rows above are already counted */
    }
  }
  return used;
}

function add(tenantId: string, user: string, site: string, f: Flow, up: boolean) {
  const s = state();
  const last = Math.max(f.first, f.last);
  const hourMs = Math.floor(last / HOUR) * HOUR;
  const key = `${tenantId}|${user}|${site}|${hourMs}`;
  const row = s.pending.get(key) ?? {
    tenant_id: tenantId, username: user, site, hour: new Date(hourMs).toISOString(),
    bytes_down: 0, bytes_up: 0, minutes: 0, first_seen: new Date(f.first).toISOString(), last_seen: new Date(last).toISOString(),
  };
  if (up) row.bytes_up += f.bytes;
  else row.bytes_down += f.bytes;
  if (new Date(f.first).toISOString() < row.first_seen) row.first_seen = new Date(f.first).toISOString();
  if (new Date(last).toISOString() > row.last_seen) row.last_seen = new Date(last).toISOString();
  // Minutes with traffic on this site (each minute counted once per hour).
  const counted = s.minutes.get(key) ?? new Set<number>();
  for (let m = Math.floor(Math.max(f.first, hourMs) / MINUTE); m <= Math.floor(last / MINUTE) && counted.size < 60; m += 1) {
    if (!counted.has(m)) {
      counted.add(m);
      row.minutes += 1;
    }
  }
  s.minutes.set(key, counted);
  s.pending.set(key, row);
}

// ---- saving ------------------------------------------------------------------------------------------

const FILE = () => path.join(DATA_DIR, "site-usage.json");
type FileDb = { sites: Record<string, SiteRow>; seen: Record<string, SeenRow> };
function readFile(): FileDb {
  try {
    return JSON.parse(fs.readFileSync(FILE(), "utf8")) as FileDb;
  } catch {
    return { sites: {}, seen: {} };
  }
}

function supabase(pathAndQuery: string, init?: RequestInit) {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return fetch(`${url}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
}

/** Write what was added since the last save. Rows are added to (not replaced), so restarts lose at most a minute. */
export async function flushSiteUsage() {
  const s = state();
  for (const view of s.routers.values()) settle(view, Date.now());
  const sites = [...s.pending.values()];
  const seen = [...s.seen.values()];
  s.pending.clear();
  s.seen.clear();
  const hourNow = Math.floor(Date.now() / HOUR) * HOUR;
  for (const key of s.minutes.keys()) if (Number(key.slice(key.lastIndexOf("|") + 1)) < hourNow - HOUR) s.minutes.delete(key);
  if (!sites.length && !seen.length) return;
  if (useSupabase()) {
    const r = await supabase("rpc/hp_add_site_usage", { method: "POST", body: JSON.stringify({ sites, seen }) }).catch((e) => e as Error);
    if (r instanceof Error || !r.ok) {
      const detail = r instanceof Error ? r.message : `${r.status} ${await r.text()}`;
      if (!(r instanceof Error) && r.status === 404) {
        // The tables are not there yet (supabase/site-usage.sql not run): keep it in a file meanwhile.
        s.noTables = Date.now();
        console.warn("[hotspotpro] site usage tables are missing in Supabase (run supabase/site-usage.sql); saving to a file meanwhile");
        writeFile(sites, seen);
      } else {
        console.error("[hotspotpro] could not save site usage:", detail);
        // Put it back for the next try (added to anything new), unless a long outage has piled up too much.
        if (s.pending.size < 50_000) for (const row of sites) mergePending(row);
        for (const row of seen) s.seen.set(`${row.tenant_id}|${row.username}|${row.mac || row.ip}`, row);
      }
    }
  } else {
    writeFile(sites, seen);
  }
  // Once a day, forget usage older than KEEP_DAYS.
  if (useSupabase() && (!s.lastPrune || Date.now() - s.lastPrune > 86400_000)) {
    s.lastPrune = Date.now();
    const cutoff = new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString();
    await supabase(`hotspotpro_site_usage?hour=lt.${encodeURIComponent(cutoff)}`, { method: "DELETE" }).catch(() => undefined);
  }
}

/** Supabase, unless its tables were found missing in the last hour. */
function useSupabase() {
  const s = state();
  return supabaseEnabled() && (!s.noTables || Date.now() - s.noTables > HOUR);
}

function writeFile(sites: SiteRow[], seen: SeenRow[]) {
  {
    const db = readFile();
    for (const row of sites) {
      const key = `${row.tenant_id}|${row.username}|${row.site}|${row.hour}`;
      const old = db.sites[key];
      db.sites[key] = old
        ? { ...old, bytes_down: old.bytes_down + row.bytes_down, bytes_up: old.bytes_up + row.bytes_up, minutes: Math.min(60, old.minutes + row.minutes), first_seen: old.first_seen < row.first_seen ? old.first_seen : row.first_seen, last_seen: old.last_seen > row.last_seen ? old.last_seen : row.last_seen }
        : row;
    }
    for (const row of seen) {
      const key = `${row.tenant_id}|${row.username}|${row.mac || row.ip}`;
      const old = db.seen[key];
      db.seen[key] = old ? { ...row, first_seen: old.first_seen } : row;
    }
    const cutoff = new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString();
    for (const [k, v] of Object.entries(db.sites)) if (v.hour < cutoff) delete db.sites[k];
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE(), JSON.stringify(db));
  }
}

function mergePending(row: SiteRow) {
  const s = state();
  const key = `${row.tenant_id}|${row.username}|${row.site}|${Date.parse(row.hour)}`;
  const cur = s.pending.get(key);
  if (!cur) s.pending.set(key, row);
  else {
    cur.bytes_down += row.bytes_down;
    cur.bytes_up += row.bytes_up;
    cur.minutes = Math.min(60, cur.minutes + row.minutes);
  }
}

function ensureFlushing() {
  const s = state();
  if (s.timer) return;
  s.timer = setInterval(() => void flushSiteUsage().catch((e) => console.error("[hotspotpro] site usage:", e)), MINUTE);
  s.timer.unref?.();
}

/** Everything saved (plus not yet saved) for one voucher. */
export async function siteUsageFor(tenantId: string, username: string): Promise<{ sites: SiteRow[]; seen: SeenRow[] }> {
  let sites: SiteRow[] = [];
  let seen: SeenRow[] = [];
  if (supabaseEnabled()) {
    const q = `tenant_id=eq.${encodeURIComponent(tenantId)}&username=eq.${encodeURIComponent(username)}`;
    const [a, b] = await Promise.all([
      supabase(`hotspotpro_site_usage?${q}&order=hour.desc&limit=20000`).catch(() => null),
      supabase(`hotspotpro_voucher_devices?${q}&order=last_seen.desc&limit=200`).catch(() => null),
    ]);
    if (a?.ok) sites = (await a.json()) as SiteRow[];
    if (b?.ok) seen = (await b.json()) as SeenRow[];
  }
  // The file: the only store without Supabase, and the stand-in while its tables are missing.
  const db = readFile();
  sites.push(...Object.values(db.sites).filter((r) => r.tenant_id === tenantId && r.username === username));
  seen.push(...Object.values(db.seen).filter((r) => r.tenant_id === tenantId && r.username === username));
  const s = state();
  for (const row of s.pending.values()) if (row.tenant_id === tenantId && row.username === username) sites.push({ ...row });
  sites.push(...waitingRows(tenantId, username));
  for (const row of s.seen.values()) if (row.tenant_id === tenantId && row.username === username) seen.push({ ...row });
  return { sites: shown(tenantId, sites), seen };
}

/** Everything saved (plus not yet saved) for a whole business since a time: for Traffic analytics. */
export async function siteUsageForTenant(tenantId: string, sinceIso: string): Promise<{ sites: SiteRow[]; seen: SeenRow[] }> {
  let sites: SiteRow[] = [];
  let seen: SeenRow[] = [];
  if (supabaseEnabled()) {
    const t = `tenant_id=eq.${encodeURIComponent(tenantId)}`;
    const [a, b] = await Promise.all([
      supabase(`hotspotpro_site_usage?${t}&hour=gte.${encodeURIComponent(sinceIso)}&order=hour.desc&limit=50000`).catch(() => null),
      supabase(`hotspotpro_voucher_devices?${t}&last_seen=gte.${encodeURIComponent(sinceIso)}&order=last_seen.desc&limit=5000`).catch(() => null),
    ]);
    if (a?.ok) sites = (await a.json()) as SiteRow[];
    if (b?.ok) seen = (await b.json()) as SeenRow[];
  }
  const db = readFile();
  sites.push(...Object.values(db.sites).filter((r) => r.tenant_id === tenantId && r.hour >= sinceIso));
  seen.push(...Object.values(db.seen).filter((r) => r.tenant_id === tenantId && r.last_seen >= sinceIso));
  const s = state();
  for (const row of s.pending.values()) if (row.tenant_id === tenantId && row.hour >= sinceIso) sites.push({ ...row });
  sites.push(...waitingRows(tenantId).filter((r) => r.hour >= sinceIso));
  for (const row of s.seen.values()) if (row.tenant_id === tenantId) seen.push({ ...row });
  return { sites: shown(tenantId, sites), seen };
}

/** Forget the sites visited in one business (it was cleared or deleted). */
export async function forgetSiteUsage(tenantId: string) {
  const s = state();
  for (const map of [s.pending, s.seen]) for (const [key, row] of map) if (row.tenant_id === tenantId) map.delete(key);
  for (const view of s.routers.values()) if (view.tenantId === tenantId) { view.waiting = []; view.sure.clear(); }
  if (useSupabase()) {
    const t = `tenant_id=eq.${encodeURIComponent(tenantId)}`;
    const answers = await Promise.all([supabase(`hotspotpro_site_usage?${t}`, { method: "DELETE" }), supabase(`hotspotpro_voucher_devices?${t}`, { method: "DELETE" })]);
    const bad = answers.find((r) => !r.ok && r.status !== 404); // 404: the tables were never made
    if (bad) throw new Error(`not deleted (${bad.status})`);
  }
  if (!fs.existsSync(FILE())) return;
  const db = readFile();
  for (const map of [db.sites, db.seen]) for (const [key, row] of Object.entries(map)) if (row.tenant_id === tenantId) delete map[key];
  fs.writeFileSync(FILE(), JSON.stringify(db));
}

/** For the dashboard: is this router reporting, and are its flows arriving? */
export function siteTrackingStatus(tenantId: string) {
  const out: { router: string; lastReport: string; online: number; names: number; sending: boolean | null; lastTraffic: string | null }[] = [];
  for (const v of state().routers.values()) {
    if (v.tenantId !== tenantId) continue;
    out.push({ router: v.routerName, lastReport: new Date(v.seenAt).toISOString(), online: v.clients.size, names: v.dns.size, sending: v.sending ? v.sending.on && v.sending.targets > 0 : null, lastTraffic: v.flowAt ? new Date(v.flowAt).toISOString() : null });
  }
  return out;
}

/** Tests only. */
export function resetSiteUsageForTests() {
  g.__hpSites = fresh();
}
