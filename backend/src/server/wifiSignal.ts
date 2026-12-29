// Wi-Fi signal of every signed-in phone, kept over time.
//
// The router (and MikroTik access points added to the network map) say every half minute how strongly they hear each
// phone. That is added up per voucher, per phone, per five minutes. One small record per business per day is kept
// for KEEP_DAYS beside the database (table hotspotpro_db, id "signal-<day>-<business>"), never inside it, so saving
// the database stays as quick as before. Without Supabase the same records are files.
//
// Distance cannot be measured, only worked out from the signal: walls, a pocket or a weak phone look like distance.
// So it is always given with the range it is likely to be in.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, currentTenantId, withTenant } from "./store";
import { supabaseEnabled } from "./supabaseRemote";
import { type ReachOf, reaches } from "./wifiReach";

const MINUTE = 60_000;
const SLOT = 5 * MINUTE;
const DAY = 86_400_000;
export const KEEP_DAYS = 30;
const SAVE_EVERY = 3 * MINUTE;
const NOW_MS = 3 * MINUTE; // a reading this fresh is "now"
const MAX_PEOPLE = 5000; // per business per day

export type Reading = { mac: string; user: string; signal: number; band: Band };
export type Band = "" | "2" | "5" | "6";
/** Flat, five numbers for each five minutes: slot of the day, sum, how many, weakest, strongest. */
type Series = number[];
/** Phone → router ip → its lost connections, flat, three numbers each: second of the day it went, seconds away, last signal before. */
type Drops = Record<string, Record<string, number[]>>;
/** Phone → "router ip|access point ('' = the router itself)|band" → readings. */
type Person = { u: string; d: Record<string, Record<string, Series>>; n?: Record<string, DeviceName>; b?: Drops; /** Times the login page opened: phone → flat, two numbers each: second of the day, 1 when the phone opened it by itself. */ o?: Record<string, number[]>; /** Which access point it was on, of any make: phone → "router ip|access point" → minutes, and the last one (minute of the day). */ p?: Record<string, Record<string, [number, number]>> };
/** What a phone calls itself on the network (host), and what its browser says it is (model). */
export type DeviceName = { host?: string; model?: string };
/** Anything seen on a router's network, signed in or not: "address|router ip" → what it calls itself, its address, the last minute of the day. */
type Seen = { h?: string; i?: string; t: number };
type DayDoc = { v: Record<string, Person>; k?: Record<string, Seen> };
type Open = { tenantId: string; day: string; doc: DayDoc; loaded: boolean; dirty: boolean };
/** Who was on the Wi-Fi of one router and its access points, to notice who falls off and comes back. */
type Air = { phones: Map<string, { at: number; src: string; user: string; signal: number; missed: boolean }>; heard: Map<string, number> };
type G = { open: Map<string, Open>; air: Map<string, Air>; last: Map<string, { at: number; signal: number; src: string }>; timer?: ReturnType<typeof setInterval>; prunedDay?: string };
const g = globalThis as unknown as { __hpSignal?: G };
const mem = (): G => (g.__hpSignal ??= { open: new Map(), air: new Map(), last: new Map() });

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const idOf = (day: string, tenantId: string) => `signal-${day}-${tenantId}`;
/** Names the voucher in a stored record without its code being part of an address. */
const keyOf = (user: string) => `u${createHash("sha256").update(user.toLowerCase()).digest("hex").slice(0, 20)}`;

/** "2ghz-ax" → "2". Anything else: not known. */
export const bandOf = (s: unknown): Band => (/^([256])\s?ghz/i.exec(String(s ?? ""))?.[1] ?? "") as Band;

// --- Distance ---

/** Signal of an ordinary phone one metre away, as the router hears it. 5 GHz fades faster. */
const AT_ONE_METRE: Record<Band, number> = { "2": -35, "": -38, "5": -42, "6": -44 };
const metres = (signal: number, band: Band, fade: number) => 10 ** ((AT_ONE_METRE[band] - signal) / (10 * fade));
const round = (m: number) => (m < 10 ? Math.max(1, Math.round(m)) : m < 50 ? Math.round(m) : Math.round(m / 5) * 5);
/** The weakest signal most phones still work with: that is where the reach of an access point ends. */
const AT_THE_END = -88;
/**
 * About how far, and the range it is likely in (few walls: far end; many walls: near end). `reach`: how far the business
 * says this Wi-Fi goes; not set, it is taken for an indoor one of about 60 m.
 */
export function distanceOf(signal: number, band: Band, reach?: number): { about: number; from: number; to: number } {
  if (reach) {
    const fade = (AT_ONE_METRE[band] - AT_THE_END) / (10 * Math.log10(reach));
    const m = (f: number, most: number) => round(Math.min(reach * most, metres(signal, band, f)));
    return { about: m(fade, 1.2), from: m(fade * 1.2, 1.2), to: m(fade / 1.2, 1.5) };
  }
  return { about: round(metres(signal, band, 3)), from: round(metres(signal, band, 3.6)), to: round(metres(signal, band, 2.5)) };
}
export type Zone = "near" | "middle" | "far" | "beyond";
export const zoneOf = (about: number): Zone => (about <= 10 ? "near" : about <= 25 ? "middle" : about <= 100 ? "far" : "beyond");
const noZones = (): Record<Zone, number> => ({ near: 0, middle: 0, far: 0, beyond: 0 });
export type Strength = "strong" | "good" | "fair" | "weak";
export const strengthOf = (exact: number): Strength => { const signal = Math.round(exact); return signal >= -60 ? "strong" : signal >= -67 ? "good" : signal >= -75 ? "fair" : "weak"; };

// --- Writing down ---

function openDay(tenantId: string, day: string): Open {
  const m = mem();
  const id = idOf(day, tenantId);
  let o = m.open.get(id);
  if (!o) m.open.set(id, (o = { tenantId, day, doc: { v: {} }, loaded: false, dirty: false }));
  return o;
}

/** Phones heard by a router (`ap` "") or by one of its access points. Called inside the business it belongs to. */
export function noteSignals(routerIp: string, ap: string, readings: Reading[], now = Date.now()) {
  const tenantId = currentTenantId();
  if (!tenantId || !routerIp || !readings.length) return;
  const o = openDay(tenantId, dayOf(now));
  const slot = Math.floor((now % DAY) / SLOT);
  for (const r of readings) {
    // 0 or a positive number is a radio that has not measured yet.
    if (!r.user || !r.mac || !(r.signal < 0 && r.signal > -120)) continue;
    const key = keyOf(r.user);
    if (!o.doc.v[key] && Object.keys(o.doc.v).length >= MAX_PEOPLE) continue;
    const src = `${routerIp}|${ap.replace(/\|/g, " ")}|${r.band}`;
    add(((o.doc.v[key] ??= { u: r.user, d: {} }).d[r.mac] ??= {}), src, [slot, r.signal, 1, r.signal, r.signal]);
    mem().last.set(`${tenantId}|${key}|${r.mac}`, { at: now, signal: r.signal, src });
    o.dirty = true;
  }
  start();
}

/** Away longer than this is leaving, not a lost connection. */
export const DROP_MAX_MS = 10 * MINUTE;
const MAX_DROPS = 200; // per phone per day
/** A report this long may have been cut off by the router, so a phone missing from it says nothing. */
const FULL_REPORT = 200;

/**
 * Everyone on the Wi-Fi of a router (`ap` "") or of one of its access points, signed in or not. A phone that is
 * missing from at least one report and is back within ten minutes lost its connection. One that was heard by
 * another access point meanwhile only moved. A late or missing report counts for nobody.
 */
export function noteOnAir(routerIp: string, ap: string, on: { mac: string; user: string; signal: number }[], now = Date.now()) {
  const tenantId = currentTenantId();
  if (!tenantId || !routerIp) return;
  const m = mem();
  const id = `${tenantId}|${routerIp}`;
  let air = m.air.get(id);
  if (!air) m.air.set(id, (air = { phones: new Map(), heard: new Map() }));
  const before = air.heard.get(ap) ?? 0;
  const here = new Set(on.map((p) => p.mac));
  if (on.length < FULL_REPORT) for (const [mac, p] of air.phones) if (p.src === ap && !here.has(mac)) p.missed = true;
  for (const p of on) {
    const was = air.phones.get(p.mac);
    const user = p.user || was?.user || "";
    // Came back elsewhere: only if that one had also reported without it since.
    if (was?.missed && user && now - was.at <= DROP_MAX_MS && (was.src === ap || before > was.at)) {
      const o = openDay(tenantId, dayOf(now));
      const key = keyOf(user);
      if (o.doc.v[key] || Object.keys(o.doc.v).length < MAX_PEOPLE) {
        const list = (((o.doc.v[key] ??= { u: user, d: {} }).b ??= {})[p.mac] ??= {});
        const mine = (list[routerIp] ??= []);
        if (mine.length < MAX_DROPS * 3) { mine.push(Math.round((was.at - Date.parse(o.day)) / 1000), Math.round((now - was.at) / 1000), was.signal); o.dirty = true; start(); }
      }
    }
    air.phones.set(p.mac, { at: now, src: ap, user, signal: p.signal < 0 ? p.signal : was?.signal ?? 0, missed: false });
  }
  air.heard.set(ap, now);
  for (const [mac, p] of air.phones) if (now - p.at > DROP_MAX_MS) air.phones.delete(mac);
}

/** Which access point each signed-in phone is on, as worked out by the network map: also those that report no signal. */
export function notePlaces(routerIp: string, on: { mac: string; user: string; ap: string }[], now = Date.now()) {
  const tenantId = currentTenantId();
  if (!tenantId || !routerIp || !on.length) return;
  const o = openDay(tenantId, dayOf(now));
  const minute = Math.floor((now % DAY) / MINUTE);
  for (const p of on) {
    if (!p.user || !p.mac || !p.ap) continue;
    const key = keyOf(p.user);
    if (!o.doc.v[key] && Object.keys(o.doc.v).length >= MAX_PEOPLE) continue;
    const of = (((o.doc.v[key] ??= { u: p.user, d: {} }).p ??= {})[p.mac] ??= {});
    const cur = (of[`${routerIp}|${p.ap.replace(/\|/g, " ")}`] ??= [0, -1]);
    if (cur[1] === minute) continue;
    cur[0] += 1; cur[1] = minute; o.dirty = true;
  }
  start();
}

/** What the phones on these vouchers call themselves. Never guessed: only what the phone itself said. */
export function noteNames(on: ({ mac: string; user: string } & DeviceName)[], now = Date.now()) {
  const tenantId = currentTenantId();
  if (!tenantId || !on.length) return;
  const o = openDay(tenantId, dayOf(now));
  for (const { mac, user, host, model } of on) {
    if (!user || !mac || (!host && !model)) continue;
    const key = keyOf(user);
    if (!o.doc.v[key] && Object.keys(o.doc.v).length >= MAX_PEOPLE) continue;
    const of = ((o.doc.v[key] ??= { u: user, d: {} }).n ??= {});
    const was = of[mac];
    if ((!host || was?.host === host) && (!model || was?.model === model)) continue;
    of[mac] = { ...was, ...(host ? { host } : {}), ...(model ? { model } : {}) };
    o.dirty = true;
  }
  start();
}

const MAX_DEVICES = 3000; // per business per day
/** Everything on a router's network now, so a device can be picked later when it is no longer there. */
export function noteDevices(routerIp: string, on: { mac: string; ip: string; host: string }[], now = Date.now()) {
  const tenantId = currentTenantId();
  if (!tenantId || !routerIp || !on.length) return;
  const o = openDay(tenantId, dayOf(now));
  const all = (o.doc.k ??= {});
  let many = Object.keys(all).length;
  for (const d of on) {
    const key = `${d.mac}|${routerIp}`, was = all[key];
    if (!was && (many += 1) > MAX_DEVICES) break;
    all[key] = { ...was, ...(d.host ? { h: d.host } : {}), ...(d.ip ? { i: d.ip } : {}), t: Math.floor((now % DAY) / MINUTE) };
  }
  o.dirty = true;
  start();
}

export type KnownDevice = { mac: string; ip: string; name: string; last: number };
/** Every device seen on one router in the last KEEP_DAYS, latest first: also phones that only signed in with a voucher. */
export async function devicesSeen(tenantId: string, routerIp: string, now = Date.now()): Promise<KnownDevice[]> {
  const out = new Map<string, KnownDevice & { model: string }>();
  const at = (mac: string, last: number) => {
    const d = out.get(mac) ?? { mac, ip: "", name: "", model: "", last: 0 };
    d.last = Math.max(d.last, last);
    out.set(mac, d);
    return d;
  };
  for (const { day, people, known } of await daysOf(tenantId, now - KEEP_DAYS * DAY, now)) {
    const from = Date.parse(day);
    for (const [, p] of people) for (const [mac, srcs] of Object.entries(p.d)) {
      for (const [src, s] of Object.entries(srcs)) if (src.split("|")[0] === routerIp && s.length) at(mac, from + s[s.length - 5] * SLOT);
      const d = out.get(mac), n = p.n?.[mac];
      if (d && n) { d.name = n.host || d.name; d.model = n.model || d.model; }
    }
    for (const [key, s] of Object.entries(known)) {
      const cut = key.indexOf("|");
      if (key.slice(cut + 1) !== routerIp) continue;
      const d = at(key.slice(0, cut), from + s.t * MINUTE);
      d.name = s.h || d.name; d.ip = s.i || d.ip;
    }
  }
  return [...out.values()].map(({ model, ...d }) => ({ ...d, name: d.name || model })).sort((a, b) => b.last - a.last);
}

const MAX_OPENED = 50; // per phone per day
/** The login page opened on a phone; `user`: the last voucher it had. */
export function noteOpened(mac: string, user: string, popUp: boolean, now = Date.now()) {
  const tenantId = currentTenantId();
  if (!tenantId) return;
  const o = openDay(tenantId, dayOf(now)), key = keyOf(user);
  if (!o.doc.v[key] && Object.keys(o.doc.v).length >= MAX_PEOPLE) return;
  const times = (((o.doc.v[key] ??= { u: user, d: {} }).o ??= {})[mac] ??= []);
  const second = Math.floor((now % DAY) / 1000);
  // Loaded again within the same half minute is the same opening.
  if (times.length && second - times[times.length - 2] < 30) return;
  times.push(second, popUp ? 1 : 0);
  if (times.length > MAX_OPENED * 2) times.splice(0, 2);
  o.dirty = true;
  start();
}
/** When the login page opened on this voucher's phones, oldest first. */
export async function openedOf(tenantId: string, user: string, since: number, now = Date.now()): Promise<{ at: number; mac: string; popUp: boolean }[]> {
  const out: { at: number; mac: string; popUp: boolean }[] = [];
  for (const { day, people } of await daysOf(tenantId, since, now, keyOf(user))) for (const [, p] of people) for (const [mac, t] of Object.entries(p.o ?? {})) for (let i = 0; i < t.length; i += 2) out.push({ at: Date.parse(day) + t[i] * 1000, mac, popUp: t[i + 1] === 1 });
  return out.filter((x) => x.at >= since).sort((a, b) => a.at - b.at);
}

/** Phone → what it called itself, latest first. */
export async function namesOfVoucher(tenantId: string, user: string, since: number, now = Date.now()): Promise<Map<string, DeviceName>> {
  const out = new Map<string, DeviceName>();
  for (const { people } of await daysOf(tenantId, since, now, keyOf(user))) for (const [, p] of people) for (const [mac, n] of Object.entries(p.n ?? {})) out.set(mac, { ...out.get(mac), ...n });
  return out;
}

/** The access points these vouchers' phones were on since a time (whole days). */
export async function placesOfVouchers(tenantId: string, users: string[], since: number, now = Date.now()) {
  const wanted = new Set(users.map(keyOf));
  const out = new Map<string, { user: string; mac: string; router: string; ap: string; minutes: number; last: number }>();
  for (const { day, people } of await daysOf(tenantId, since, now, users.length === 1 ? keyOf(users[0]) : undefined)) for (const [key, p] of people) if (wanted.has(key)) for (const [mac, at] of Object.entries(p.p ?? {})) for (const [src, [minutes, last]] of Object.entries(at)) {
    const [router, ap] = src.split("|");
    const cur = out.get(`${key}|${mac}|${src}`) ?? { user: p.u, mac, router, ap, minutes: 0, last: 0 };
    cur.minutes += minutes; cur.last = Date.parse(day) + last * MINUTE;
    out.set(`${key}|${mac}|${src}`, cur);
  }
  return [...out.values()];
}

function add(of: Record<string, Series>, src: string, [slot, sum, n, low, high]: number[]) {
  const s = (of[src] ??= []);
  let i = s.length - 5;
  while (i >= 0 && s[i] > slot) i -= 5;
  if (i >= 0 && s[i] === slot) {
    s[i + 1] += sum; s[i + 2] += n;
    s[i + 3] = Math.min(s[i + 3], low); s[i + 4] = Math.max(s[i + 4], high);
  } else s.splice(i + 5, 0, slot, sum, n, low, high);
}

/** What was saved before a restart, added to what came in since. */
function merge(into: DayDoc, from: DayDoc) {
  for (const [key, s] of Object.entries(from.k ?? {})) { const cur = (into.k ??= {})[key]; into.k[key] = { ...s, ...cur, t: Math.max(s.t, cur?.t ?? 0) }; }
  for (const [key, p] of Object.entries(from.v ?? {})) {
    const cur = (into.v[key] ??= { u: p.u, d: {} });
    for (const [mac, srcs] of Object.entries(p.d)) for (const [src, s] of Object.entries(srcs)) for (let i = 0; i < s.length; i += 5) add((cur.d[mac] ??= {}), src, s.slice(i, i + 5));
    for (const [mac, at] of Object.entries(p.p ?? {})) for (const [src, [n, last]] of Object.entries(at)) { const c = (((cur.p ??= {})[mac] ??= {})[src] ??= [0, -1]); c[0] += n; c[1] = Math.max(c[1], last); }
    for (const [mac, n] of Object.entries(p.n ?? {})) (cur.n ??= {})[mac] = { ...n, ...cur.n[mac] };
    for (const [mac, t] of Object.entries(p.o ?? {})) (cur.o ??= {})[mac] = [...t, ...(cur.o[mac] ?? [])];
    for (const [mac, routers] of Object.entries(p.b ?? {})) for (const [ip, s] of Object.entries(routers)) { const at = ((cur.b ??= {})[mac] ??= {}); at[ip] = [...s, ...(at[ip] ?? [])]; }
  }
}

// --- Keeping ---

const FILES = () => path.join(DATA_DIR, "signal");
const DOC_ID = /^signal-\d{4}-\d{2}-\d{2}-[A-Za-z0-9_-]+$/;
const fileOf = (id: string) => path.join(FILES(), `${id}.json`);
function db(query: string, init?: RequestInit) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return fetch(`${(process.env.SUPABASE_URL || "").replace(/\/+$/, "")}/rest/v1/hotspotpro_db${query}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
}

/** The saved record. Null: there is none. Throws when it cannot be read, so it is never written over. */
async function read(id: string): Promise<DayDoc | null> {
  if (supabaseEnabled()) {
    const r = await db(`?id=eq.${encodeURIComponent(id)}&select=body`);
    if (!r.ok) throw new Error(`could not read ${r.status}`);
    return ((await r.json()) as { body: DayDoc }[])[0]?.body ?? null;
  }
  if (!DOC_ID.test(id) || !fs.existsSync(fileOf(id))) return null;
  return JSON.parse(fs.readFileSync(fileOf(id), "utf8")) as DayDoc;
}

async function write(id: string, body: DayDoc) {
  if (supabaseEnabled()) {
    const r = await db("", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ id, body, updated_at: new Date().toISOString() }) });
    if (!r.ok) throw new Error(`could not save ${r.status}`);
  } else if (DOC_ID.test(id)) {
    fs.mkdirSync(FILES(), { recursive: true });
    fs.writeFileSync(fileOf(id), JSON.stringify(body));
  }
}

let flushing: Promise<void> | null = null;
export function flushSignals(now = Date.now()): Promise<void> {
  return (flushing ??= flush(now).finally(() => { flushing = null; }));
}
async function flush(now: number) {
  const m = mem();
  for (const [id, o] of m.open) {
    try {
      if (!o.loaded) {
        const old = await read(id);
        if (m.open.get(id) !== o) continue; // forgotten meanwhile
        if (old) merge(o.doc, old);
        o.loaded = true;
      }
      if (o.dirty) {
        o.dirty = false;
        try { await write(id, o.doc); } catch (e) { o.dirty = true; throw e; }
        // Cleared while it was being saved: take it away again.
        if (m.open.get(id) !== o) await remove(`id=eq.${encodeURIComponent(id)}`, (x) => x === id);
      }
      if (!o.dirty && o.day < dayOf(now)) m.open.delete(id);
    } catch (e) {
      console.error("[hotspotpro] wifi signal:", (e as Error).message);
    }
  }
  for (const [k, l] of m.last) if (now - l.at > NOW_MS) m.last.delete(k);
  if (m.prunedDay !== dayOf(now)) {
    m.prunedDay = dayOf(now);
    const cutoff = `signal-${dayOf(now - KEEP_DAYS * DAY)}`;
    await remove(`and=(id.like.signal-*,id.lt.${cutoff})`, (id) => id < cutoff).catch((e: Error) => console.error("[hotspotpro] wifi signal:", e.message));
  }
}

async function remove(query: string, which: (id: string) => boolean) {
  if (supabaseEnabled()) {
    const r = await db(`?${query}`, { method: "DELETE" });
    if (!r.ok) throw new Error(`could not delete ${r.status}`);
  } else if (fs.existsSync(FILES())) {
    for (const f of fs.readdirSync(FILES())) if (DOC_ID.test(f.replace(/\.json$/, "")) && which(f.replace(/\.json$/, ""))) fs.unlinkSync(path.join(FILES(), f));
  }
}

function start() {
  const m = mem();
  if (m.timer) return;
  m.timer = setInterval(() => void flushSignals(), SAVE_EVERY);
  m.timer.unref?.();
}

/** Forget one business (it was cleared or deleted). */
export async function forgetSignals(tenantId: string) {
  const m = mem();
  for (const [id, o] of m.open) if (o.tenantId === tenantId) m.open.delete(id);
  for (const kept of [m.last, m.air]) for (const k of kept.keys()) if (k.startsWith(`${tenantId}|`)) kept.delete(k);
  await remove(`id=like.${encodeURIComponent(`signal-*-${tenantId}`)}`, (id) => id.slice("signal-2026-12-25-".length) === tenantId);
}

// --- Reading back ---

/** Days of a business since a time, saved and not yet saved. `only`: one voucher, so little is read. */
async function daysOf(tenantId: string, since: number, now: number, only?: string): Promise<{ day: string; people: [string, Person][]; known: Record<string, Seen> }[]> {
  const out = new Map<string, DayDoc>();
  const from = Math.max(since, now - KEEP_DAYS * DAY);
  const days: string[] = [];
  for (let t = Date.parse(dayOf(from)); t <= now; t += DAY) days.push(dayOf(t));
  const m = mem();
  const missing = days.filter((d) => !m.open.get(idOf(d, tenantId))?.loaded);
  if (missing.length && supabaseEnabled()) {
    const r = await db(`?id=in.(${missing.map((d) => encodeURIComponent(`"${idOf(d, tenantId)}"`)).join(",")})&select=${only ? `id,p:body->v->${only}` : "id,body"}`);
    if (!r.ok) throw new Error(`could not read ${r.status}`);
    for (const row of (await r.json()) as { id: string; body?: DayDoc; p?: Person | null }[]) out.set(row.id.slice(7, 17), only ? { v: row.p ? { [only]: row.p } : {} } : row.body ?? { v: {} });
  } else for (const d of missing) { const doc = await read(idOf(d, tenantId)); if (doc) out.set(d, doc); }
  for (const d of days) {
    const o = m.open.get(idOf(d, tenantId));
    if (!o) continue;
    const doc = out.get(d) ?? { v: {} };
    // Read before it was loaded: the two parts are added together, in a copy.
    if (!o.loaded) merge(doc, o.doc);
    out.set(d, o.loaded ? o.doc : doc);
  }
  return days.filter((d) => out.has(d)).map((day) => {
    const v = out.get(day)!.v;
    return { day, people: only ? (v[only] ? [[only, v[only]]] : []) : Object.entries(v), known: out.get(day)!.k ?? {} };
  });
}

export type Point = { t: number; avg: number; low: number; high: number; n: number; src: string };
function* pointsOf(day: string, srcs: Record<string, Series>): Generator<Point> {
  const base = Date.parse(day);
  for (const [src, s] of Object.entries(srcs)) for (let i = 0; i < s.length; i += 5) yield { t: base + s[i] * SLOT, avg: s[i + 1] / s[i + 2], n: s[i + 2], low: s[i + 3], high: s[i + 4], src };
}
export type Drop = { t: number; seconds: number; signal: number };
function dropsOf(day: string, p: Person, mac: string, since: number, routerIp?: string): Drop[] {
  const base = Date.parse(day), out: Drop[] = [];
  for (const [ip, s] of Object.entries(p.b?.[mac] ?? {})) if (!routerIp || ip === routerIp) for (let i = 0; i < s.length; i += 3) if (base + s[i] * 1000 >= since) out.push({ t: base + s[i] * 1000, seconds: s[i + 1], signal: s[i + 2] });
  return out;
}
const srcOf = (src: string) => { const [ip, ap, band] = src.split("|"); return { ip, ap, band: band as Band }; };
/** Heard by two at once (moving between them): the stronger one is the one in use. */
function strongest(points: Point[]): Point[] {
  const by = new Map<number, Point>();
  for (const p of points) { const cur = by.get(p.t); if (!cur || p.avg > cur.avg) by.set(p.t, p); }
  return [...by.values()].sort((a, b) => a.t - b.t);
}
const tenth = (n: number) => Math.round(n * 10) / 10;
/** The distance of a reading, by the band and the access point it came from. */
type Far = (signal: number, src: string) => { about: number; from: number; to: number };
const farBy = (reach: ReachOf): Far => (signal, src) => { const { ip, ap, band } = srcOf(src); return distanceOf(signal, band, reach(ip, ap)); };
/** Average of the readings and of the distances (each worked out with its own band). */
function summed(points: Point[], far: Far) {
  let n = 0, sum = 0, about = 0, from = 0, to = 0;
  for (const p of points) {
    const d = far(p.avg, p.src);
    n += p.n; sum += p.avg * p.n; about += d.about * p.n; from += d.from * p.n; to += d.to * p.n;
  }
  return { avg: tenth(sum / n), distance: { about: round(about / n), from: round(from / n), to: round(to / n) } };
}

/** How much of the time it was near, at a middle distance and far. */
function zoneShares(points: Point[], far: Far): Record<Zone, number> {
  const z = noZones();
  for (const p of points) z[zoneOf(far(p.avg, p.src).about)] += 1;
  return z;
}

/** One voucher: every phone it was used on, with its signal over time. */
export async function signalOfVoucher(tenantId: string, user: string, since: number, now = Date.now()) {
  const key = keyOf(user);
  const far = farBy(withTenant(tenantId, reaches));
  const phones = new Map<string, Point[]>();
  const drops = new Map<string, Drop[]>();
  for (const { day, people } of await daysOf(tenantId, since, now, key)) for (const [, p] of people) for (const [mac, srcs] of Object.entries(p.d)) {
    phones.set(mac, [...(phones.get(mac) ?? []), ...pointsOf(day, srcs)]);
    drops.set(mac, [...(drops.get(mac) ?? []), ...dropsOf(day, p, mac, since)]);
  }
  return [...phones].map(([mac, all]) => {
    const points = strongest(all.filter((p) => p.t >= since - SLOT));
    if (!points.length) return null;
    const live = mem().last.get(`${tenantId}|${key}|${mac}`);
    const fresh = live && now - live.at <= NOW_MS ? live : null;
    const s = fresh ? srcOf(fresh.src) : null;
    return {
      mac,
      now: fresh && s ? { signal: fresh.signal, strength: strengthOf(fresh.signal), distance: far(fresh.signal, fresh.src), at: fresh.at, router: s.ip, ap: s.ap } : null,
      ...summed(points, far),
      best: Math.max(...points.map((p) => p.high)),
      worst: Math.min(...points.map((p) => p.low)),
      zones: zoneShares(points, far),
      drops: (drops.get(mac) ?? []).sort((a, b) => a.t - b.t),
      points: points.map((p) => { const x = srcOf(p.src); return { t: p.t, avg: tenth(p.avg), low: p.low, high: p.high, m: far(p.avg, p.src).about, router: x.ip, ap: x.ap }; }),
    };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.points[b.points.length - 1].t - a.points[a.points.length - 1].t);
}

/** One router: how strong and how far its customers were, all together and one by one. */
export const signalOfRouter = (tenantId: string, routerIp: string, since: number, now = Date.now()) => signalOfMany(tenantId, { routerIp }, since, now);
/** Some vouchers, a batch: the same, on whatever router they were used. */
export const signalOfVouchers = (tenantId: string, users: string[], since: number, now = Date.now()) => signalOfMany(tenantId, { users }, since, now);

async function signalOfMany(tenantId: string, only: { routerIp?: string; users?: string[] }, since: number, now: number) {
  type Phone = { user: string; mac: string; points: Point[]; drops: Drop[] };
  const { routerIp } = only;
  const far = farBy(withTenant(tenantId, reaches));
  const wanted = only.users && new Set(only.users.map(keyOf));
  const phones = new Map<string, Phone>();
  for (const { day, people } of await daysOf(tenantId, since, now)) for (const [key, p] of people) if (!wanted || wanted.has(key)) for (const [mac, srcs] of Object.entries(p.d)) {
    const mine = routerIp ? Object.fromEntries(Object.entries(srcs).filter(([src]) => srcOf(src).ip === routerIp)) : srcs;
    const id = `${key}|${mac}`;
    for (const pt of pointsOf(day, mine)) {
      if (pt.t < since - SLOT) continue;
      const cur = phones.get(id) ?? { user: p.u, mac, points: [], drops: [] };
      cur.points.push(pt);
      phones.set(id, cur);
    }
    phones.get(id)?.drops.push(...dropsOf(day, p, mac, since, routerIp));
  }
  const zones = noZones();
  const strengths: Record<Strength, number> = { strong: 0, good: 0, fair: 0, weak: 0 };
  // One point an hour, or one each five minutes for a single day.
  const step = now - since > 26 * 3_600_000 ? 3_600_000 : 15 * MINUTE;
  const line = new Map<number, { sum: number; far: number; n: number; low: number; high: number; people: Set<string> }>();
  // Each access point (or the router itself): the phones that were mostly on it.
  const places = new Map<string, { router: string; ap: string; phones: number; sum: number; zones: Record<Zone, number>; drops: number }>();
  const devices = [...phones].map(([id, ph]) => {
    const points = strongest(ph.points);
    const s = summed(points, far);
    const live = mem().last.get(`${tenantId}|${id}`);
    const fresh = live && now - live.at <= NOW_MS && (!routerIp || srcOf(live.src).ip === routerIp) ? live : null;
    const zone = zoneOf(s.distance.about), strength = strengthOf(s.avg);
    zones[zone] += 1;
    strengths[strength] += 1;
    for (const p of points) {
      const at = Math.floor(p.t / step) * step;
      const b = line.get(at) ?? { sum: 0, far: 0, n: 0, low: 0, high: -200, people: new Set<string>() };
      b.sum += p.avg * p.n; b.far += far(p.avg, p.src).about * p.n; b.n += p.n; b.low = Math.min(b.low, p.avg); b.high = Math.max(b.high, p.avg); b.people.add(id);
      line.set(at, b);
    }
    const times = new Map<string, number>();
    for (const p of points) { const { ip, ap } = srcOf(p.src); times.set(`${ip}|${ap}`, (times.get(`${ip}|${ap}`) ?? 0) + 1); }
    const [most] = [...times].sort((a, b) => b[1] - a[1])[0];
    const [router, ap] = most.split("|");
    const place = places.get(most) ?? { router, ap, phones: 0, sum: 0, zones: noZones(), drops: 0 };
    place.phones += 1; place.sum += s.avg; place.zones[zone] += 1; place.drops += ph.drops.length;
    places.set(most, place);
    return { user: ph.user, mac: ph.mac, ...s, zone, strength, now: fresh?.signal ?? null, lastSeen: fresh?.at ?? points[points.length - 1].t, router, ap, drops: ph.drops.length, minutes: points.length * 5 };
  });
  const mean = (of: (d: (typeof devices)[number]) => number) => devices.reduce((n, d) => n + of(d), 0) / devices.length;
  return {
    phones: devices.length,
    // Each phone once, however long it stayed.
    avg: devices.length ? tenth(mean((d) => d.avg)) : null,
    distance: devices.length ? { about: round(mean((d) => d.distance.about)), from: round(mean((d) => d.distance.from)), to: round(mean((d) => d.distance.to)) } : null,
    zones, strengths, step,
    places: [...places.values()].map(({ sum, ...p }) => ({ ...p, avg: tenth(sum / p.phones) })).sort((a, b) => b.phones - a.phones),
    drops: devices.reduce((n, d) => n + d.drops, 0),
    /** Phones that lost the connection at least once. */
    dropped: devices.filter((d) => d.drops > 0).length,
    line: [...line].sort((a, b) => a[0] - b[0]).map(([t, b]) => ({ t, avg: tenth(b.sum / b.n), low: tenth(b.low), high: tenth(b.high), m: round(b.far / b.n), people: b.people.size })),
    devices: devices.sort((a, b) => a.avg - b.avg).slice(0, 500),
  };
}

/** Tests only. */
export function resetSignalsForTests() {
  const m = mem();
  if (m.timer) clearInterval(m.timer);
  g.__hpSignal = undefined;
}
