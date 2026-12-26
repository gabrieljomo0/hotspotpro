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
import { DATA_DIR, currentTenantId } from "./store";
import { supabaseEnabled } from "./supabaseRemote";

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
/** Phone → "router ip|access point ('' = the router itself)|band" → readings. */
type Person = { u: string; d: Record<string, Record<string, Series>> };
type DayDoc = { v: Record<string, Person> };
type Open = { tenantId: string; day: string; doc: DayDoc; loaded: boolean; dirty: boolean };
type G = { open: Map<string, Open>; last: Map<string, { at: number; signal: number; src: string }>; timer?: ReturnType<typeof setInterval>; prunedDay?: string };
const g = globalThis as unknown as { __hpSignal?: G };
const mem = (): G => (g.__hpSignal ??= { open: new Map(), last: new Map() });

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
/** About how far, and the range it is likely in (few walls: far end; many walls: near end). */
export function distanceOf(signal: number, band: Band): { about: number; from: number; to: number } {
  return { about: round(metres(signal, band, 3)), from: round(metres(signal, band, 3.6)), to: round(metres(signal, band, 2.5)) };
}
export type Zone = "near" | "middle" | "far";
export const zoneOf = (about: number): Zone => (about <= 10 ? "near" : about <= 25 ? "middle" : "far");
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
  for (const [key, p] of Object.entries(from.v ?? {})) {
    const cur = (into.v[key] ??= { u: p.u, d: {} });
    for (const [mac, srcs] of Object.entries(p.d)) for (const [src, s] of Object.entries(srcs)) for (let i = 0; i < s.length; i += 5) add((cur.d[mac] ??= {}), src, s.slice(i, i + 5));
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
  for (const k of m.last.keys()) if (k.startsWith(`${tenantId}|`)) m.last.delete(k);
  await remove(`id=like.${encodeURIComponent(`signal-*-${tenantId}`)}`, (id) => id.slice("signal-2026-12-25-".length) === tenantId);
}

// --- Reading back ---

/** Days of a business since a time, saved and not yet saved. `only`: one voucher, so little is read. */
async function daysOf(tenantId: string, since: number, now: number, only?: string): Promise<{ day: string; people: [string, Person][] }[]> {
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
    return { day, people: only ? (v[only] ? [[only, v[only]]] : []) : Object.entries(v) };
  });
}

export type Point = { t: number; avg: number; low: number; high: number; n: number; src: string };
function* pointsOf(day: string, srcs: Record<string, Series>): Generator<Point> {
  const base = Date.parse(day);
  for (const [src, s] of Object.entries(srcs)) for (let i = 0; i < s.length; i += 5) yield { t: base + s[i] * SLOT, avg: s[i + 1] / s[i + 2], n: s[i + 2], low: s[i + 3], high: s[i + 4], src };
}
const srcOf = (src: string) => { const [ip, ap, band] = src.split("|"); return { ip, ap, band: band as Band }; };
/** Heard by two at once (moving between them): the stronger one is the one in use. */
function strongest(points: Point[]): Point[] {
  const by = new Map<number, Point>();
  for (const p of points) { const cur = by.get(p.t); if (!cur || p.avg > cur.avg) by.set(p.t, p); }
  return [...by.values()].sort((a, b) => a.t - b.t);
}
const tenth = (n: number) => Math.round(n * 10) / 10;
/** Average of the readings and of the distances (each worked out with its own band). */
function summed(points: Point[]) {
  let n = 0, sum = 0, about = 0, from = 0, to = 0;
  for (const p of points) {
    const d = distanceOf(p.avg, srcOf(p.src).band);
    n += p.n; sum += p.avg * p.n; about += d.about * p.n; from += d.from * p.n; to += d.to * p.n;
  }
  return { avg: tenth(sum / n), distance: { about: round(about / n), from: round(from / n), to: round(to / n) } };
}

/** One voucher: every phone it was used on, with its signal over time. */
export async function signalOfVoucher(tenantId: string, user: string, since: number, now = Date.now()) {
  const key = keyOf(user);
  const phones = new Map<string, Point[]>();
  for (const { day, people } of await daysOf(tenantId, since, now, key)) for (const [, p] of people) for (const [mac, srcs] of Object.entries(p.d)) phones.set(mac, [...(phones.get(mac) ?? []), ...pointsOf(day, srcs)]);
  return [...phones].map(([mac, all]) => {
    const points = strongest(all.filter((p) => p.t >= since - SLOT));
    if (!points.length) return null;
    const live = mem().last.get(`${tenantId}|${key}|${mac}`);
    const fresh = live && now - live.at <= NOW_MS ? live : null;
    const s = fresh ? srcOf(fresh.src) : null;
    return {
      mac,
      now: fresh && s ? { signal: fresh.signal, strength: strengthOf(fresh.signal), distance: distanceOf(fresh.signal, s.band), at: fresh.at, router: s.ip, ap: s.ap } : null,
      ...summed(points),
      best: Math.max(...points.map((p) => p.high)),
      worst: Math.min(...points.map((p) => p.low)),
      points: points.map((p) => { const x = srcOf(p.src); return { t: p.t, avg: tenth(p.avg), low: p.low, high: p.high, m: distanceOf(p.avg, x.band).about, router: x.ip, ap: x.ap }; }),
    };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.points[b.points.length - 1].t - a.points[a.points.length - 1].t);
}

/** One router: how strong and how far its customers were, all together and one by one. */
export async function signalOfRouter(tenantId: string, routerIp: string, since: number, now = Date.now()) {
  type Phone = { user: string; mac: string; points: Point[] };
  const phones = new Map<string, Phone>();
  for (const { day, people } of await daysOf(tenantId, since, now)) for (const [key, p] of people) for (const [mac, srcs] of Object.entries(p.d)) {
    const mine = Object.fromEntries(Object.entries(srcs).filter(([src]) => srcOf(src).ip === routerIp));
    const id = `${key}|${mac}`;
    for (const pt of pointsOf(day, mine)) {
      if (pt.t < since - SLOT) continue;
      const cur = phones.get(id) ?? { user: p.u, mac, points: [] };
      cur.points.push(pt);
      phones.set(id, cur);
    }
  }
  const zones: Record<Zone, number> = { near: 0, middle: 0, far: 0 };
  const strengths: Record<Strength, number> = { strong: 0, good: 0, fair: 0, weak: 0 };
  // One point an hour, or one each five minutes for a single day.
  const step = now - since > 26 * 3_600_000 ? 3_600_000 : 15 * MINUTE;
  const line = new Map<number, { sum: number; far: number; n: number; low: number; high: number; people: Set<string> }>();
  const from = new Map<string, number>();
  const devices = [...phones].map(([id, ph]) => {
    const points = strongest(ph.points);
    const s = summed(points);
    const live = mem().last.get(`${tenantId}|${id}`);
    const fresh = live && now - live.at <= NOW_MS && srcOf(live.src).ip === routerIp ? live : null;
    const zone = zoneOf(s.distance.about), strength = strengthOf(s.avg);
    zones[zone] += 1;
    strengths[strength] += 1;
    for (const p of points) {
      const at = Math.floor(p.t / step) * step;
      const b = line.get(at) ?? { sum: 0, far: 0, n: 0, low: 0, high: -200, people: new Set<string>() };
      b.sum += p.avg * p.n; b.far += distanceOf(p.avg, srcOf(p.src).band).about * p.n; b.n += p.n; b.low = Math.min(b.low, p.avg); b.high = Math.max(b.high, p.avg); b.people.add(id);
      line.set(at, b);
    }
    const ap = srcOf(points[points.length - 1].src).ap;
    from.set(ap, (from.get(ap) ?? 0) + 1);
    return { user: ph.user, mac: ph.mac, ...s, zone, strength, now: fresh?.signal ?? null, lastSeen: fresh?.at ?? points[points.length - 1].t, ap, minutes: points.length * 5 };
  });
  const mean = (of: (d: (typeof devices)[number]) => number) => devices.reduce((n, d) => n + of(d), 0) / devices.length;
  return {
    phones: devices.length,
    // Each phone once, however long it stayed.
    avg: devices.length ? tenth(mean((d) => d.avg)) : null,
    distance: devices.length ? { about: round(mean((d) => d.distance.about)), from: round(mean((d) => d.distance.from)), to: round(mean((d) => d.distance.to)) } : null,
    zones, strengths, step,
    heardBy: [...from].map(([ap, count]) => ({ ap, count })).sort((a, b) => b.count - a.count),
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
