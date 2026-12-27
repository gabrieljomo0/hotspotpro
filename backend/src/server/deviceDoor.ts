// "Open device page": the settings page of a device behind a router (an access point, a switch, a gateway of any
// make), opened from anywhere. It goes through the router's own secure connection (winboxRelay.ts), and every opened
// device gets an address of its own: https://<id>.<HOTSPOTPRO_DOOR_DOMAIN>. The website sends what comes in there to
// /door/<id>/… on this server (frontend/proxy.ts), and only the browser that opened it is let through.
//
// Nothing is kept: a restart, a quiet half hour or two hours closes it. The device still asks for its own password.

import crypto from "node:crypto";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import net from "node:net";
import tls from "node:tls";
import type { Duplex } from "node:stream";
import { mapOf, type RouterRow } from "./networkMap";
import { addAudit, currentTenantId, getState, jobsFor, queueJob, winboxPortOf, withTenant } from "./store";
import { relayControl, syncWinboxRelay, winboxRelayEnabled } from "./winboxRelay";

const QUIET_MS = 30 * 60_000;
const LONGEST_MS = 2 * 60 * 60_000;
const TICKET_MS = 2 * 60_000;
const MAX_DOORS = 200;
const MAX_EACH = 5; // devices one person has open at the same time
const JOB_WAIT_MS = Number(process.env.HOTSPOTPRO_DOOR_JOB_WAIT_MS || 90_000) || 90_000;
const COOKIE = "hpdoor";
const TAG = "HotspotPro device page";

/** "devices.example.com"; "" = not set up on this server. */
export const doorDomain = () => (process.env.HOTSPOTPRO_DOOR_DOMAIN || "").trim().replace(/^\*?\.+|\/+$/g, "").toLowerCase();
export const doorReady = () => !!doorDomain() && winboxRelayEnabled();
const addressOf = (id: string) => `${/^[^:]*localhost(:|$)/.test(doorDomain()) ? "http" : "https"}://${id}.${doorDomain()}`;

type Door = { id: string; tenant: string; who: string; token: string; mac: string; route: number; ip: string; name: string; secure: boolean; secret: string; tickets: Map<string, number>; openedAt: number; usedAt: number; agent: http.Agent };
const doors = new Map<string, Door>();
const random = (bytes: number) => crypto.randomBytes(bytes).toString("hex");

function close(door: Door) {
  doors.delete(door.id);
  door.agent.destroy();
}

const over = (d: Door, now: number) => now - d.usedAt > QUIET_MS || now - d.openedAt > LONGEST_MS;
/** The router it goes through still has remote access on, and is still this business's. */
const allowed = (d: Door) => withTenant(d.tenant, () => { const row = rowOf(d.token); return !!row && !!clientOf(row); });

export function sweepDoors(now = Date.now()) {
  for (const d of [...doors.values()]) if (over(d, now) || !allowed(d)) close(d);
  for (const [key, a] of attempts) if (now - a.at > 5 * 60_000) attempts.delete(key);
}
setInterval(() => sweepDoors(), 60_000).unref();

const rowOf = (token: string): RouterRow | undefined => {
  const rows = getState("routers")?.value;
  return Array.isArray(rows) ? (rows as RouterRow[]).find((r) => r && r.provisioningToken === token) : undefined;
};
/** Our own address inside the router's tunnel; "" when remote access is off or its tunnel is not there yet. */
export function clientOf(row: RouterRow): string {
  const conf = row.remoteAccessHold === true || typeof row.wireguardConfig !== "string" ? "" : row.wireguardConfig;
  const ip = conf.match(/^\s*Address\s*=\s*(\d+\.\d+\.\d+\.\d+)/im)?.[1] ?? "";
  return conf.includes("[Interface]") ? (net.isIPv4(ip) ? ip : "192.168.216.2") : "";
}

/** An address on somebody's own network. Never the internet, this server, or our side of the tunnel. */
export const homeAddress = (ip: string) => net.isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) && !ip.startsWith("192.168.216.");

/**
 * The device answers us through the router. Two things can stand in the way: it does not know the way back (so the
 * router speaks to it in its own name), and the hotspot's login wall, which holds back whoever is not signed in.
 */
export function doorScript(client: string): string {
  return [
    `:do { /ip firewall nat remove [find where comment="${TAG}" src-address!="${client}"] } on-error={ }`,
    `:if ([:len [/ip firewall nat find where comment="${TAG}"]] = 0) do={ /ip firewall nat add chain=srcnat action=masquerade src-address=${client} comment="${TAG}" }`,
    `:do { /ip hotspot walled-garden ip remove [find where comment="${TAG}"] } on-error={ }`,
    `:do { /ip hotspot walled-garden ip add action=accept dst-address=${client} comment="${TAG}" } on-error={ }`,
  ].join("\n");
}

class Silent extends Error {
  constructor(public who: "router" | "device" | "relay") { super(who); }
}

/** A connection to the device, through the relay and the router's tunnel. */
function reach(route: number, ip: string, port: 80 | 443): Promise<Duplex> {
  const at = new URL(relayControl());
  return new Promise((resolve, reject) => {
    const req = http.request({ host: at.hostname, port: at.port, method: "CONNECT", path: `${ip}:${port}`, headers: { "X-Route": String(route) }, agent: false });
    const slow = setTimeout(() => req.destroy(new Error("slow")), 60_000);
    req.on("connect", (res, socket, head) => {
      clearTimeout(slow);
      if (res.statusCode === 200) { if (head.length) socket.unshift(head); return resolve(socket); }
      socket.destroy();
      const who = res.headers["x-failed"];
      reject(new Silent(who === "router" || who === "device" ? who : "relay"));
    });
    req.on("error", () => { clearTimeout(slow); reject(new Silent("relay")); });
    req.end();
  });
}

async function connect(d: Pick<Door, "route" | "ip" | "secure">): Promise<Duplex> {
  const socket = await reach(d.route, d.ip, d.secure ? 443 : 80);
  if (!d.secure) return socket;
  // These pages sign their own certificate, often in an old way. The road to the router is already secured by the tunnel.
  return new Promise((resolve, reject) => {
    const s = tls.connect({ socket: socket as net.Socket, rejectUnauthorized: false, minVersion: "TLSv1", ciphers: "DEFAULT@SECLEVEL=0" });
    s.once("secureConnect", () => resolve(s));
    s.once("error", () => { socket.destroy(); reject(new Silent("device")); });
  });
}

function agentFor(d: Omit<Door, "agent">): http.Agent {
  const agent = new http.Agent({ keepAlive: true, keepAliveMsecs: 5000, maxSockets: 8, maxFreeSockets: 4, timeout: 60_000 });
  (agent as unknown as { createConnection: (o: unknown, done: (e: Error | null, s?: Duplex) => void) => void }).createConnection = (_o, done) => {
    connect(d).then((s) => done(null, s), (e: Error) => done(e));
  };
  return agent;
}

// ---- opening ------------------------------------------------------------------------

export type Opening = { state: "opening"; step: string } | { state: "ready"; url: string } | { state: "failed"; message: string };
type Attempt = { at: number; step: string; door?: Door; failed?: string };
const attempts = new Map<string, Attempt>();

/** Asked again every two seconds by the page until it is ready or it failed. */
export function openDevice(router: RouterRow, mac: string, who: string): Opening {
  const tenant = currentTenantId() ?? "", token = router.provisioningToken ?? "";
  const key = `${tenant}|${who}|${token}|${mac}`;
  const going = attempts.get(key);
  if (going && !going.failed && !going.door) return { state: "opening", step: going.step };
  if (going) attempts.delete(key);
  if (going?.failed) return { state: "failed", message: going.failed };
  const device = mapOf(router).devices.find((d) => d.mac === mac);
  if (!device) return { state: "failed", message: "That device is not on the map any more." };
  const ready = going?.door ?? [...doors.values()].find((d) => d.tenant === tenant && d.who === who && d.token === token && d.mac === mac && d.ip === device.ip);
  if (ready && doors.has(ready.id) && !over(ready, Date.now())) return { state: "ready", url: ticketFor(ready) };

  const ip = device.ip ?? "";
  if (!homeAddress(ip)) return { state: "failed", message: "The address of this device is not known yet. It is filled in when the router reports it, or type it on the Access Points page." };
  const client = clientOf(router);
  const route = winboxPortOf(token);
  if (router.remoteAccessHold === true) return { state: "failed", message: "Remote access is off for this router. Switch it on first, on the router's page." };
  if (!client || !route) return { state: "failed", message: "The router has not set up its secure connection yet. Keep it online for a few minutes, then try again." };
  const attempt: Attempt = { at: Date.now(), step: "Connecting to the router…" };
  attempts.set(key, attempt);
  void withTenant(tenant, () => prepare(attempt, { tenant, who, token, mac, route, ip, name: device.name }, client));
  return { state: "opening", step: attempt.step };
}

/** Its page on port 80, else 443; null when the device does not answer on either. */
async function find(route: number, ip: string): Promise<{ secure: boolean } | null> {
  for (const port of [80, 443] as const) {
    try {
      (await reach(route, ip, port)).destroy();
      return { secure: port === 443 };
    } catch (error) {
      if (!(error instanceof Silent) || error.who !== "device") throw error;
    }
  }
  return null;
}

async function prepare(a: Attempt, d: Pick<Door, "tenant" | "who" | "token" | "mac" | "route" | "ip" | "name">, client: string) {
  const inside = <T>(run: () => T) => withTenant(d.tenant, run);
  try {
    if (!(await syncWinboxRelay())) throw new Silent("relay");
    let page = await find(d.route, d.ip);
    if (!page) {
      a.step = "The router is letting us through…";
      const job = inside(() => queueJob(d.token, doorScript(client), "server:device-page"));
      const end = Date.now() + JOB_WAIT_MS;
      let status: string = job.status;
      while ((status === "queued" || status === "sent") && Date.now() < end) {
        await new Promise((r) => setTimeout(r, 1000));
        status = inside(() => jobsFor(d.token).find((j) => j.id === job.id)?.status ?? "failed");
      }
      if (status !== "ok") { a.failed = status === "failed" ? "The router could not open the way to this device. Look at its Logs tab for the reason." : "The router did not pick up the command in time. Check that it is online, then try again."; return; }
      a.step = `Connecting to ${d.name}…`;
      for (let i = 0; i < 2 && !page; i += 1) page = await find(d.route, d.ip);
    }
    if (!page) { a.failed = `${d.name} (${d.ip}) did not answer. It may be off, have no settings page, or only allow it from its own Wi-Fi.`; return; }
    const mine = [...doors.values()].filter((x) => x.tenant === d.tenant && x.who === d.who).sort((x, y) => x.usedAt - y.usedAt);
    while (mine.length >= MAX_EACH) close(mine.shift()!);
    if (doors.size >= MAX_DOORS) close([...doors.values()].sort((x, y) => x.usedAt - y.usedAt)[0]);
    const now = Date.now();
    const door = { ...d, id: random(8), secure: page.secure, secret: random(24), tickets: new Map<string, number>(), openedAt: now, usedAt: now } as Door;
    door.agent = agentFor(door);
    doors.set(door.id, door);
    a.door = door;
    a.at = now;
    inside(() => addAudit({ type: "router-command", text: `${d.who} opened the settings page of ${d.name} (${d.ip})`, tenantId: d.tenant, actor: d.who }));
  } catch (error) {
    const who = error instanceof Silent ? error.who : "relay";
    a.failed = who === "router" ? "The router did not answer through its secure connection. Check that it is online with remote access on, then try again." : "The connection could not be made right now. Try again in a minute.";
    if (!(error instanceof Silent)) console.warn("[device page]", error instanceof Error ? error.message : error);
  }
}

/** A link that opens it once, in the next two minutes. */
function ticketFor(door: Door): string {
  const now = Date.now();
  for (const [t, until] of door.tickets) if (until < now) door.tickets.delete(t);
  while (door.tickets.size >= 5) door.tickets.delete(door.tickets.keys().next().value!);
  const ticket = random(24);
  door.tickets.set(ticket, now + TICKET_MS);
  return `${addressOf(door.id)}/__hotspotpro/open?t=${ticket}`;
}

// ---- what the browser asks for ------------------------------------------------------

const HOP = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection", "te", "trailer", "transfer-encoding", "upgrade"]);
/** Who is asking, and how it came here, is not the device's business. */
const NOT_SENT = /^(x-|fly-|cf-|via$|forwarded$|cdn-|host$|cookie$|origin$|referer$|sec-fetch-|sec-ch-|baggage$|traceparent$|tracestate$|expect$)/;
const KEEP = new Set(["x-requested-with", "x-csrf-token", "x-xsrf-token", "x-csrftoken", "x-auth-token", "x-access-token"]);
const NOT_BACK = /^(strict-transport-security|content-security-policy|content-security-policy-report-only|alt-svc|cdn-cache-control|vercel-cdn-cache-control|public-key-pins)$/;

function say(res: ServerResponse, status: number, title: string, text: string) {
  const safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:28rem;margin:18vh auto;padding:0 1.25rem;color:#1c1b19;background:#fdfcf9"><h1 style="font-size:1.25rem;margin:0 0 .5rem">${safe(title)}</h1><p style="margin:0">${safe(text)}</p>`);
}

const cookiesOf = (req: IncomingMessage) => (req.headers.cookie ?? "").split(";").map((c) => c.trim()).filter(Boolean);
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Answers /door/<id>/…; false when the request is not for a device. */
export function handleDoor(req: IncomingMessage, res: ServerResponse): boolean {
  const m = (req.url ?? "").match(/^\/door\/([a-z0-9]{1,40})(\/.*)?$/s);
  if (!m) return false;
  const path = m[2] || "/";
  const door = doors.get(m[1]);
  const now = Date.now();
  if (!door || over(door, now) || !allowed(door)) {
    if (door) close(door);
    say(res, 410, "This page has closed", "It closes by itself after a while. Open the device again from the network map in HotspotPro.");
    return true;
  }
  if (path.startsWith("/__hotspotpro/open")) {
    const ticket = new URL(path, "http://x").searchParams.get("t") ?? "";
    const until = door.tickets.get(ticket) ?? 0;
    door.tickets.delete(ticket);
    if (until < now) { say(res, 403, "This link was already used", "Open the device again from the network map in HotspotPro."); return true; }
    const secure = addressOf(door.id).startsWith("https:") ? "; Secure" : "";
    res.writeHead(303, { Location: "/", "Set-Cookie": `${COOKIE}=${door.secret}; Path=/; HttpOnly; SameSite=Lax${secure}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    res.end();
    return true;
  }
  const shown = cookiesOf(req).filter((c) => c.startsWith(`${COOKIE}=`)).map((c) => c.slice(COOKIE.length + 1));
  if (!shown.some((s) => same(s, door.secret))) {
    say(res, 403, "This page is not open here", "Open the device from the network map in HotspotPro, in this browser.");
    return true;
  }
  door.usedAt = now;
  forward(door, path, req, res, true);
  return true;
}

function forward(door: Door, path: string, req: IncomingMessage, res: ServerResponse, again: boolean) {
  const here = `${door.secure ? "https" : "http"}://${door.ip}`;
  const headers: Record<string, string | string[]> = { host: door.ip };
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !HOP.has(k) && (KEEP.has(k) || !NOT_SENT.test(k))) headers[k] = v;
  if (req.headers["transfer-encoding"]) headers["transfer-encoding"] = "chunked";
  const cookies = cookiesOf(req).filter((c) => !/^(hpdoor|hotspotpro_[a-z_]*)=/.test(c));
  if (cookies.length) headers.cookie = cookies.join("; ");
  if (req.headers.origin) headers.origin = here;
  if (req.headers.referer) { try { const r = new URL(req.headers.referer); headers.referer = here + r.pathname + r.search; } catch { /* leave it out */ } }

  const bare = req.method === "GET" || req.method === "HEAD";
  const up = http.request({ agent: door.agent, host: door.ip, method: req.method, path, headers, insecureHTTPParser: true });
  up.setTimeout(60_000, () => up.destroy(new Silent("device")));
  up.on("response", (back) => {
    const out: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(back.headers)) if (v !== undefined && !HOP.has(k) && !NOT_BACK.test(k)) out[k] = v;
    if (typeof out.location === "string") out.location = locationHere(door, path, out.location);
    // The device's cookies stay on this address.
    if (back.headers["set-cookie"]) out["set-cookie"] = back.headers["set-cookie"].filter((c) => !/^\s*(hpdoor|hotspotpro_)/i.test(c)).map((c) => c.replace(/;\s*domain=[^;]*/gi, ""));
    out["cdn-cache-control"] = "no-store";
    out["vercel-cdn-cache-control"] = "no-store";
    out["x-robots-tag"] = "noindex";
    try { res.writeHead(back.statusCode ?? 502, out); } catch { back.destroy(); say(res, 502, "The device answered in a way we cannot show", "Open it on its own Wi-Fi instead."); return; }
    back.pipe(res);
    back.on("error", () => res.destroy());
  });
  up.on("error", (error) => {
    if (res.headersSent) { res.destroy(); return; }
    // A connection that was kept open and that the device had just closed: once more on a new one.
    if (again && bare && up.reusedSocket) { forward(door, path, req, res, false); return; }
    const router = error instanceof Silent && error.who !== "device";
    say(res, 502, router ? "The router does not answer" : `${door.name} does not answer`, router ? "Check that it is online, then load this page again." : "It may be restarting. Wait a minute, then load this page again.");
  });
  res.on("close", () => { if (!res.writableFinished) up.destroy(); });
  if (bare) up.end();
  else req.pipe(up);
}

/** "http://10.5.50.7/login" becomes "/login"; to its https side (or back) and we follow it there. */
function locationHere(door: Door, path: string, to: string): string {
  try {
    const base = `${door.secure ? "https" : "http"}://${door.ip}`;
    const url = new URL(to, base + path);
    if (url.hostname !== door.ip || (url.port && url.port !== "80" && url.port !== "443")) return to;
    const secure = url.protocol === "https:";
    // Only the ones not in use: this answer is still on its way.
    if (secure !== door.secure) { door.secure = secure; for (const list of Object.values(door.agent.freeSockets)) for (const s of [...(list ?? [])]) s.destroy(); }
    return url.pathname + url.search + url.hash;
  } catch {
    return to;
  }
}
