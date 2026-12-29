// A small RADIUS server (RFC 2865 / 2866) so MikroTik hotspot routers can ask
// "may this voucher get online, and for how long / how much / how fast?".
//
//  - Access-Request  (UDP 1812): PAP or CHAP login with the voucher code (and
//    password for "credentials" vouchers). The first successful login starts
//    the voucher's clock. The reply carries Session-Timeout (time left),
//    Mikrotik-Total-Limit (data left) and Mikrotik-Rate-Limit (speed), so the
//    ROUTER itself cuts the user off when time or data run out.
//  - Accounting      (UDP 1813): start / interim / stop records add up the
//    data a voucher has used, and keep the dashboard's Active Users in step.
//
// Shared secret: HOTSPOTPRO_RADIUS_SECRET, or a random one created once
// (shown in the router setup script). Ports: HOTSPOTPRO_RADIUS_PORT (1812),
// HOTSPOTPRO_RADIUS_ACCT_PORT (1813); set HOTSPOTPRO_RADIUS=off to disable.

import { countPurchase } from "./loyalty";
import { loggedOut, moveOpen, moveTo, stillHere } from "./voucherMove";
import { noteEnded, noteRouterSource, noteStarted } from "./siteUsage";
import { dataText } from "./dataSize";
import crypto from "node:crypto";
import dgram from "node:dgram";
import {
  type RadiusSession,
  addUsage, allSessions, getSession, nasKeyOf, noteNas, saveSession, secretFor, sessionsFor,
} from "./store";
import {
  type Pkg, type Vch, deviceRule, normalizeMac, rosRate, findPackageByName, findVoucher, list, packageSeconds, voucherBytes, voucherDataCap, voucherSeconds, HOLD_MESSAGE, updateVoucher, voucherLimitBy, voucherUsesCalendar, slowSpeed, voucherStopBytes, packageIsOff, PACKAGE_OFF_MESSAGE,
  businessPhone,
} from "./packages";
import { currentTenantId, forEachTenant, getState, getTenant, listTenants, setState, tenantsForVoucher, withTenant } from "./store";
import { radiusRouter, siteIsOff } from "./control";
import { limited } from "./limit";
import { routerLocked } from "./accessGate";
import { profileName } from "./localUsers";
import { isAway } from "./fastPush";
import { usedUpReleaseScript } from "./hotspotLogout";
import { swapRefusal, swapTakeOver } from "./swap";
import { queueJob } from "./store";
import { apNamer } from "./connectedTo";
import { type Band, noteSignals } from "./wifiSignal";
import { accessPointMac, gatewayOf, macOf, noteCloudRadius } from "./cloudGateway";

export const ACCESS_REQUEST = 1, ACCESS_ACCEPT = 2, ACCESS_REJECT = 3, ACCT_REQUEST = 4, ACCT_RESPONSE = 5;
const A = {
  UserName: 1, UserPassword: 2, ChapPassword: 3, NasIp: 4, FramedIp: 8, ReplyMessage: 18, VendorSpecific: 26,
  SessionTimeout: 27, CalledStation: 30, CallingStation: 31, NasIdentifier: 32, AcctStatusType: 40, AcctInputOctets: 42, AcctOutputOctets: 43,
  AcctSessionId: 44, AcctSessionTime: 46, AcctTerminateCause: 49, AcctInputGiga: 52, AcctOutputGiga: 53, ChapChallenge: 60,
  /** RFC 2869 — required by modern RouterOS (`require-message-auth`). Wrong/missing → bad-replies, voucher bounce. */
  MessageAuthenticator: 80,
  /** Some access points write the phone's signal here ("… RSSI: -63 / Channel: 44"). */
  ConnectInfo: 77,
  AcctInterim: 85,
  /** Overrides HotSpot profile shared-users (MikroTik RADIUS docs). */
  PortLimit: 62,
};
const MIKROTIK = 14988;
/** Vendor types from MikroTik RADIUS dictionary (help.mikrotik.com RADIUS page). */
const MT = {
  Group: 3, // HotSpot → user profile name
  RateLimit: 8,
  TotalLimit: 17,
  TotalLimitGiga: 18,
};

export function radiusSecret() {
  return process.env.HOTSPOTPRO_RADIUS_SECRET || secretFor("radius", () => crypto.randomBytes(12).toString("hex"));
}

/**
 * Cloud / RADIUS login only when explicitly enabled.
 * Hosted APIs (e.g. Render) usually cannot receive UDP 1812/1813, so the default
 * must keep vouchers and user profiles on the MikroTik itself.
 * Set HOTSPOTPRO_RADIUS=on on a VPS / Fly.io (or any host that exposes UDP 1812/1813).
 */
export function radiusCloudEnabled() {
  return process.env.HOTSPOTPRO_RADIUS === "on";
}

/**
 * Bind UDP 1812/1813 on this process.
 * Set HOTSPOTPRO_RADIUS_LISTEN=off on hosts that cannot receive public UDP (e.g. Render)
 * while HOTSPOTPRO_RADIUS=on so portal/scripts still use Cloud RADIUS. Pair with
 * `scripts/radius-edge.mjs` (or Fly/Docker) that listens on HOTSPOTPRO_RADIUS_HOST.
 */
export function radiusListenEnabled() {
  if (process.env.HOTSPOTPRO_RADIUS === "off") return false;
  if (process.env.HOTSPOTPRO_RADIUS_LISTEN === "off") return false;
  return true;
}

/** Public IP (preferred) or hostname MikroTik /radius should use. */
export function radiusPublicHost(fallbackHostname?: string) {
  const fromEnv = (process.env.HOTSPOTPRO_RADIUS_HOST || "").trim();
  if (fromEnv) return fromEnv;
  return (fallbackHostname || "").trim();
}

export function radiusPorts() {
  return {
    authPort: Number(process.env.HOTSPOTPRO_RADIUS_PORT || 1812),
    acctPort: Number(process.env.HOTSPOTPRO_RADIUS_ACCT_PORT || 1813),
  };
}

/** Where the UDP sockets bind. Fly.io requires fly-global-services for public UDP. */
export function radiusBindHost() {
  const forced = (process.env.HOTSPOTPRO_RADIUS_BIND || "").trim();
  if (forced) return forced;
  if (process.env.FLY_APP_NAME) return "fly-global-services";
  return "0.0.0.0";
}

// ---- packet encoding -------------------------------------------------------------

export type Attr = { type: number; value: Buffer };
export type Packet = { code: number; id: number; auth: Buffer; attrs: Attr[] };

export function parsePacket(msg: Buffer): Packet | null {
  if (msg.length < 20) return null;
  const length = msg.readUInt16BE(2);
  if (length < 20 || length > msg.length) return null;
  const attrs: Attr[] = [];
  let i = 20;
  while (i + 2 <= length) {
    const type = msg[i], len = msg[i + 1];
    if (len < 2 || i + len > length) return null;
    attrs.push({ type, value: msg.subarray(i + 2, i + len) });
    i += len;
  }
  return { code: msg[0], id: msg[1], auth: msg.subarray(4, 20), attrs };
}

const attr = (type: number, value: Buffer | string | number) => {
  const v = typeof value === "number" ? Buffer.from([(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]) : Buffer.from(value);
  return { type, value: v.subarray(0, 253) } as Attr;
};
const vsa = (vendorId: number, vtype: number, value: Buffer | string | number) => {
  const v = attr(vtype, value);
  const inner = Buffer.concat([Buffer.from([v.type, v.value.length + 2]), v.value]);
  const vendor = Buffer.alloc(4);
  vendor.writeUInt32BE(vendorId);
  return { type: A.VendorSpecific, value: Buffer.concat([vendor, inner]) } as Attr;
};
const mikrotik = (vtype: number, value: Buffer | string | number) => vsa(MIKROTIK, vtype, value);
/** WISPr (vendor 14122) and ChilliSpot (14559): speed and data limits that Omada, Ruijie, Grandstream and CoovaChilli read. */
const WISPR = 14122, CHILLI = 14559;
const isChilliRequest = (p: Packet) => p.attrs.some((a) => a.type === A.VendorSpecific && a.value.length >= 4 && a.value.readUInt32BE(0) === CHILLI);
const isMikrotikRequest = (p: Packet) => p.attrs.some((a) => a.type === A.VendorSpecific && a.value.length >= 4 && a.value.readUInt32BE(0) === MIKROTIK);
/** "5000k" → bits per second. */
const rateBits = (part: string | undefined) => {
  const m = String(part ?? "").trim().match(/^(\d+(?:\.\d+)?)([kKmMgG]?)$/);
  if (!m) return 0;
  const mult = { "": 1, k: 1e3, m: 1e6, g: 1e9 }[m[2].toLowerCase() as "" | "k" | "m" | "g"];
  return Math.round(Number(m[1]) * mult);
};

function encodeAttrs(attrs: Attr[]) {
  return Buffer.concat(attrs.map((a) => Buffer.concat([Buffer.from([a.type, a.value.length + 2]), a.value])));
}

/**
 * Build Access-Accept / Access-Reject with Message-Authenticator (attr 80).
 * RouterOS 7.15+ defaults require-message-auth=yes-for-request-resp; without a valid
 * HMAC the router increments bad-replies and the captive portal bounces the voucher.
 * See https://help.mikrotik.com/docs/spaces/ROS/pages/328097/RADIUS
 */
export function buildResponse(code: number, request: Packet, attrs: Attr[], secret: string) {
  const withoutMa = attrs.filter((a) => a.type !== A.MessageAuthenticator);
  const maPlaceholder = { type: A.MessageAuthenticator, value: Buffer.alloc(16) } as Attr;
  const withMa = [...withoutMa, maPlaceholder];
  const body = encodeAttrs(withMa);
  const length = 20 + body.length;
  // HMAC-MD5 over the packet with Request Authenticator and zeroed Message-Authenticator.
  const forHmac = Buffer.alloc(length);
  forHmac[0] = code;
  forHmac[1] = request.id;
  forHmac.writeUInt16BE(length, 2);
  request.auth.copy(forHmac, 4);
  body.copy(forHmac, 20);
  const hmac = crypto.createHmac("md5", secret).update(forHmac).digest();
  hmac.copy(body, body.length - 16);

  const header = Buffer.alloc(20);
  header[0] = code;
  header[1] = request.id;
  header.writeUInt16BE(length, 2);
  request.auth.copy(header, 4);
  const auth = crypto.createHash("md5").update(header).update(body).update(secret).digest();
  auth.copy(header, 4);
  return Buffer.concat([header, body]);
}

const get = (p: Packet, type: number) => p.attrs.find((a) => a.type === type)?.value;
const text = (b?: Buffer) => (b ? b.toString("utf8") : "");

function decodePap(encrypted: Buffer, auth: Buffer, secret: string) {
  const out: Buffer[] = [];
  let prev = auth;
  for (let i = 0; i < encrypted.length; i += 16) {
    const block = encrypted.subarray(i, i + 16);
    const key = crypto.createHash("md5").update(secret).update(prev).digest();
    out.push(Buffer.from(block.map((byte, n) => byte ^ key[n])));
    prev = block;
  }
  return Buffer.concat(out).toString("utf8").replace(/\0+$/, "");
}

// ---- who may log in -----------------------------------------------------------------

export type Decision =
  | { ok: true; seconds: number; bytesLeft: number | null; rate: string; interim: number; devices: number; group: string }
  | { ok: false; reason: string };

/** This close to its end when the router closes the session, a voucher counts as finished. */
const END_SLACK_S = 5;
export const OPEN_WINDOW_MS = 20 * 60 * 1000; // a session not heard from for 20 min no longer counts as "online"

export function usedBytes(username: string) {
  return sessionsFor(username).reduce((sum, s) => sum + s.bytesIn + s.bytesOut, 0);
}

/** Time spent online so far (what a "while online" voucher has used up). */
export function usedSeconds(voucher: { code: string; secondsUsed?: number }) {
  return Math.max(voucher.secondsUsed ?? 0, sessionsFor(voucher.code).reduce((sum, s) => sum + (Number(s.seconds) || 0), 0));
}

export function openSessions(username: string, now = Date.now()) {
  return sessionsFor(username).filter((s) => !s.stoppedAt && now - Date.parse(s.updatedAt) < OPEN_WINDOW_MS);
}

export function decide(
  voucher: Vch | null,
  proof: (candidates: string[]) => boolean,
  station: string | undefined,
  now = Date.now(),
): Decision {
  if (!voucher) return { ok: false, reason: "Invalid voucher code." };
  const candidates = voucher.password ? [voucher.password] : [voucher.code, ""];
  if (!proof(candidates)) return { ok: false, reason: "Invalid voucher code or password." };
  if (voucher.hold) return { ok: false, reason: HOLD_MESSAGE[voucher.hold] };
  if (voucher.status === "Expired") return { ok: false, reason: "This voucher has expired." };
  const limitBy = voucherLimitBy(voucher);
  const calendar = voucherUsesCalendar(voucher);
  if (calendar && voucher.expiresAtMs && voucher.expiresAtMs <= now) return { ok: false, reason: "This voucher has expired." };

  const macOf = (value: string | undefined) => (value || "").toLowerCase().replace(/[^a-f0-9]/g, "");
  const bound = macOf(voucher.boundMac);
  const here = macOf(station);
  const rule = deviceRule(findPackageByName(voucher.packageName), (voucher as { devices?: number }).devices);
  // "First device" vouchers belong to the first phone. Nobody else can use that code.
  if (rule.mode === "first" && (voucher.status === "Used" || !!voucher.activatedAtMs) && bound && here && bound !== here && !moveOpen(voucher, now)) {
    return { ok: false, reason: "This voucher has already been used." };
  }
  if (rule.mode === "first" && (voucher.status === "Used" || !!voucher.activatedAtMs) && bound && !here) {
    return { ok: false, reason: "This voucher has already been used." };
  }

  // "Swap": one device at a time; the voucher moves only when the device that has it is offline.
  if (rule.mode === "switch") {
    const refusal = swapRefusal(voucher, station, now);
    if (refusal) return { ok: false, reason: refusal };
  }

  const pkg: Pkg | null = findPackageByName(voucher.packageName);
  // Package deleted on the site (customers not kept): the voucher no longer works.
  if (!pkg) return { ok: false, reason: "This voucher is no longer valid: its package was removed." };
  if (packageIsOff(pkg)) return { ok: false, reason: PACKAGE_OFF_MESSAGE };
  const total = voucherSeconds(voucher, pkg);
  const expires = calendar ? voucher.expiresAtMs ?? now + total * 1000 : now + (limitBy === "data" ? 30 * 86400 : total) * 1000;
  // "While online": each sign-in gets what is left, not the whole time again.
  const spent = !calendar && limitBy !== "data" ? usedSeconds(voucher) : 0;
  if (spent > 0 && spent >= total) return { ok: false, reason: "Your time is finished." };
  const seconds = Math.max(1, Math.floor((expires - now) / 1000) - spent);

  const cap = limitBy === "days" ? null : voucherBytes(voucher, pkg);
  const used = Math.max(usedBytes(voucher.code), voucher.bytesUsed ?? 0);
  const slow = slowSpeed(voucher, pkg);
  if (cap !== null && used >= cap && !slow) return { ok: false, reason: "Your data is finished." };
  // The router ends the session at the limit and the phone signs in again by itself: slow from then on. The router's
  // last count can come a little short, so a few leftovers count as finished.
  const slowNow = !!slow && cap !== null && cap - used < 1_000_000;

  // The voucher's own device limit (set when it was made) wins over the package's.
  // "switch": the new phone is let in (limit 2) and the profile's on-login signs the old one out.
  const devices = rule.mode === "switch" ? 2 : rule.devices;
  // A one-phone voucher that moved: what is left of the old phone's session does not keep the new phone out.
  const open = openSessions(voucher.code, now).filter((s) => !(rule.mode === "first" && bound && here) || macOf(s.callingStation) === here);
  const alreadyThisDevice = !!station && open.some((s) => s.callingStation === station);
  if (rule.mode !== "switch" && !alreadyThisDevice && open.length >= devices) {
    return { ok: false, reason: `This voucher is already in use on ${devices} device${devices === 1 ? "" : "s"}.` };
  }

  const mbps = rosRate;
  return {
    ok: true,
    seconds,
    bytesLeft: cap === null || slowNow ? null : cap - used,
    rate: slowNow ? `${mbps(slow.up)}/${mbps(slow.down)}` : `${mbps(pkg.uploadMbps)}/${mbps(pkg.downloadMbps)}`,
    interim: 30,
    devices,
    // Mikrotik-Group → HotSpot user profile (must exist on router via packageProfileLines).
    group: profileName(pkg, voucher.packageName || "default"),
  };
}

/** First successful login starts the clock and locks the voucher to that phone. */
function activate(voucher: Vch, station?: string, now = Date.now()) {
  if (voucher.activatedAtMs && station && deviceRule(findPackageByName(voucher.packageName), (voucher as { devices?: number }).devices).mode === "switch") {
    swapTakeOver(voucher, station);
    return;
  }
  if (voucher.activatedAtMs) {
    if (voucher.boundMac && station && normalizeMac(voucher.boundMac) !== normalizeMac(station)) { if (moveOpen(voucher, now)) moveTo(voucher, station); }
    else if (voucher.boundMac && station) stillHere(voucher);
    if (!voucher.boundMac && station) updateVoucher(voucher.code, { boundMac: station });
    return;
  }
  const pkg = findPackageByName(voucher.packageName);
  const seconds = pkg ? voucherSeconds(voucher, pkg) : 24 * 3600;
  const calendar = voucherUsesCalendar(voucher);
  updateVoucher(voucher.code, {
    activatedAtMs: now,
    ...(calendar ? { expiresAtMs: now + seconds * 1000 } : {}),
    status: "Used",
    usedAtMs: voucher.usedAtMs ?? now,
    ...(station ? { boundMac: station } : {}),
  });
}

// ---- dashboard "Active Users" kept in step ---------------------------------------------

type ActiveRow = Record<string, unknown> & { voucherUsername?: string; macAddress?: string };

function fmtDuration(sec: number) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

/**
 * The router's id on the site (its row's ip, e.g. "linked-…") for a RADIUS request: matched by the
 * NAS-Identifier (the router's name) or the address it sends from. The check-in tags Active Users
 * with that id; tagging RADIUS rows with the raw source address listed every voucher twice.
 */
export function siteRouterIp(source: string, nasIdentifier?: string): string {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return source;
  const id = (nasIdentifier ?? "").trim().toLowerCase();
  const rows = value as { ip?: string; name?: string; routerIdentity?: string; wanAddress?: string }[];
  const hit =
    (id && rows.find((r) => r && (String(r.name ?? "").trim().toLowerCase() === id || String(r.routerIdentity ?? "").trim().toLowerCase() === id))) ||
    rows.find((r) => r && r.wanAddress === source);
  return hit && hit.ip ? hit.ip : source;
}

function syncActiveUser(session: RadiusSession, online: boolean) {
  const rows = list<ActiveRow>("activeUsers");
  const voucher = findVoucher(session.username);
  const mac = session.callingStation ?? "";
  const name = session.username.toLowerCase();
  // One row per voucher and device: also replaces the check-in's row for it (which may have no MAC).
  const without = rows.filter(
    (r) => !(String(r.voucherUsername ?? "").toLowerCase() === name && (!r.macAddress || !mac || r.macAddress === mac)),
  );
  if (!online) {
    // Paused or blocked by the owner: signed out, but still listed so it can be undone.
    if (voucher?.hold) {
      setState("activeUsers", rows.map((r) => (String(r.voucherUsername ?? "").toLowerCase() === name ? { ...r, status: "Offline" } : r)), "server");
      return;
    }
    if (without.length !== rows.length) setState("activeUsers", without, "server");
    return;
  }
  const pkg = voucher ? findPackageByName(voucher.packageName) : null;
  const cap = voucher ? voucherDataCap(voucher, pkg) : null;
  const noTime = !!voucher && voucherLimitBy(voucher) === "data";
  const used = usedBytes(session.username);
  // RADIUS: Acct-Output-Octets = sent TO the customer (download), Acct-Input-Octets = FROM them (upload).
  const all = sessionsFor(session.username);
  const bytesDown = all.reduce((sum, s) => sum + s.bytesOut, 0);
  const bytesUp = all.reduce((sum, s) => sum + s.bytesIn, 0);
  const left = voucher?.expiresAtMs ? Math.max(0, Math.floor((voucher.expiresAtMs - Date.now()) / 1000)) : 0;
  const routerIp = session.gatewayIp ?? siteRouterIp(session.routerIp, session.nasIdentifier);
  const row: ActiveRow = {
    phone: businessPhone(voucher) ?? "—",
    package: voucher?.packageName ?? "Unknown",
    accessType: "Hotspot",
    voucherUsername: session.username,
    voucherPassword: voucher?.password ?? "",
    duration: noTime ? "Unlimited time" : pkg ? fmtDuration(packageSeconds(pkg)) : "—",
    timeSpent: fmtDuration(session.seconds),
    timeLeft: noTime ? "Unlimited time" : fmtDuration(left),
    dataUsed: dataText(used),
    dataLeft: cap === null ? "Unlimited" : dataText(Math.max(0, cap - used)),
    expiresAt: voucher?.expiresAtMs ? new Date(voucher.expiresAtMs).toISOString().slice(0, 16).replace("T", " ") : "—",
    status: isAway(routerIp, session.username) ? "Offline" : "Active",
    macAddress: mac,
    ipAddress: session.framedIp ?? "",
    bytesDown,
    bytesUp,
    routerIp,
    lastSeenMs: Date.now(),
  };
  setState("activeUsers", [row, ...without], "server");
}

// ---- request handling ----------------------------------------------------------------------

/** Which businesses have a voucher with this code? (Codes are random; a clash between two businesses is possible but rare.) */
function businessesWithVoucher(name: string) {
  const found: { id: string; suspended: boolean }[] = [];
  for (const id of tenantsForVoucher(name)) {
    const tenant = getTenant(id);
    if (tenant) found.push({ id: tenant.id, suspended: tenant.status === "suspended" });
  }
  return found;
}

const LOOPBACK = /^(127\.|0\.0\.0\.0|::1$)/;

/** Remember the address a router actually sends RADIUS from, so usage and Disconnect match it after the first session. */
function rememberRouterAddress(source: string, identifier?: string) {
  if (!identifier || !source || LOOPBACK.test(source)) return;
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  const id = identifier.trim().toLowerCase();
  const same = (value as { name?: string; routerIdentity?: string; provisioningToken?: string }[]).filter((r) => r && [r.name, r.routerIdentity].some((n) => String(n ?? "").trim().toLowerCase() === id));
  for (const r of same) if (r.provisioningToken) noteRouterSource(r.provisioningToken, source);
  let changed = false;
  const next = value.map((row) => {
    if (!row || typeof row !== "object") return row;
    const name = String((row as { name?: string }).name ?? "").trim().toLowerCase();
    if (name !== id) return row;
    if ((row as { wanAddress?: string }).wanAddress === source) return row;
    changed = true;
    return { ...(row as Record<string, unknown>), wanAddress: source };
  });
  if (changed) setState("routers", next, "radius");
}

export function handleAccess(request: Packet, source: string, secret: string): Buffer {
  const name = text(get(request, A.UserName)).trim();
  const station = text(get(request, A.CallingStation)) || undefined;
  const reject = (reason: string) => buildResponse(ACCESS_REJECT, request, [attr(A.ReplyMessage, reason)], secret);

  const pap = get(request, A.UserPassword);
  const chap = get(request, A.ChapPassword);
  const proof = (candidates: string[]) => {
    if (pap) return candidates.some((c) => decodePap(pap, request.auth, secret) === c);
    if (chap && chap.length === 17) {
      const challenge = get(request, A.ChapChallenge) ?? request.auth;
      return candidates.some((c) =>
        crypto.createHash("md5").update(chap.subarray(0, 1)).update(c).update(challenge).digest().equals(chap.subarray(1)),
      );
    }
    return false;
  };

  // RADIUS packets don't say which business they belong to, so find the business that issued this voucher.
  const owners = name ? businessesWithVoucher(name) : [];
  if (owners.length === 0) return reject("Invalid voucher code.");
  const owner =
    owners.length === 1
      ? owners[0]
      : owners.find((o) => withTenant(o.id, () => decide(findVoucher(name), proof, station).ok)) ?? owners[0];
  if (owner.suspended) return reject("This service is currently suspended. Contact the provider.");
  return withTenant(owner.id, () => serveAccess(request, source, secret, name, station, proof, reject));
}

function serveAccess(
  request: Packet, source: string, secret: string, name: string, station: string | undefined,
  proof: (candidates: string[]) => boolean, reject: (reason: string) => Buffer,
): Buffer {
  // Internet switched off for this whole router: nobody new gets online through it.
  const nasIpRaw = get(request, A.NasIp);
  const nasId = text(get(request, A.NasIdentifier)).trim() || undefined;
  const called = text(get(request, A.CalledStation)) || undefined;
  const gatewayIp = gatewayOf({ source, identifier: nasId, called, username: name });
  const router = (gatewayIp ? list<{ ip: string; disconnected?: boolean; siteId?: string | null }>("routers").find((r) => r?.ip === gatewayIp) : null) ?? radiusRouter(source, nasId, nasIpRaw?.length === 4 ? [...nasIpRaw].join(".") : undefined);
  // Not paid: only this router is closed, the business's other routers go on.
  if (routerLocked(router?.ip)) return reject("This network is locked until online access is renewed.");
  if (router && (router.disconnected || siteIsOff(router))) return reject("Internet is switched off on this router.");

  const voucher = name ? findVoucher(name) : null;
  const decision = decide(voucher, proof, station);
  if (!decision.ok) return reject(decision.reason);

  activate(voucher!, station);
  countPurchase(voucher!.code, station, router?.ip);
  // Attributes per MikroTik RADIUS docs (help.mikrotik.com …/RADIUS):
  // Session-Timeout, Acct-Interim-Interval, Port-Limit, Mikrotik-Rate-Limit,
  // Mikrotik-Total-Limit(+Gigawords), Mikrotik-Group (HotSpot profile name).
  const attrs: Attr[] = [
    attr(A.SessionTimeout, decision.seconds),
    attr(A.AcctInterim, decision.interim),
    attr(A.PortLimit, decision.devices),
    mikrotik(MT.RateLimit, decision.rate),
    mikrotik(MT.Group, decision.group),
  ];
  if (decision.bytesLeft !== null) {
    const bytes = Math.max(1, decision.bytesLeft);
    attrs.push(mikrotik(MT.TotalLimit, bytes % 2 ** 32));
    attrs.push(mikrotik(MT.TotalLimitGiga, Math.floor(bytes / 2 ** 32)));
  }
  if (!isMikrotikRequest(request)) {
    // Not a MikroTik (a cloud gateway's access point): the same limits in attributes it understands.
    const [up, down] = decision.rate.split("/").map(rateBits);
    if (down > 0) attrs.push(vsa(WISPR, 8, down), vsa(CHILLI, 5, Math.max(1, Math.round(down / 1000))));
    if (up > 0) attrs.push(vsa(WISPR, 7, up), vsa(CHILLI, 4, Math.max(1, Math.round(up / 1000))));
    if (decision.bytesLeft !== null) {
      const bytes = Math.max(1, decision.bytesLeft);
      // More than 4 GB does not fit in one number: CoovaChilli (Cudy, OpenWrt) takes the rest in a second one. Others get the most that fits.
      if (isChilliRequest(request)) attrs.push(vsa(CHILLI, 3, bytes % 2 ** 32), vsa(CHILLI, 23, Math.floor(bytes / 2 ** 32)));
      else attrs.push(vsa(CHILLI, 3, Math.min(2 ** 32 - 1, bytes)));
    }
  }
  noteCloudRadius(accessPointMac(gatewayIp, nasId, called), nasId, gatewayIp, source);
  attrs.push(attr(A.ReplyMessage, "Welcome"));
  void source;
  return buildResponse(ACCESS_ACCEPT, request, attrs, secret);
}

/** The phone's signal, when an access point writes it. Only a real level (below zero): some write "above the noise" instead. */
export function signalIn(info: string): { signal: number; band: Band } | null {
  const signal = Number(/(?:RSSI|signal)\s*[:=]?\s*(-\d{2,3})\b/i.exec(info)?.[1]);
  if (!signal) return null;
  const channel = Number(/channel\s*[:=]?\s*(\d{1,3})\b/i.exec(info)?.[1]);
  return { signal, band: channel >= 1 && channel <= 14 ? "2" : channel >= 32 ? "5" : "" };
}

export function handleAccounting(request: Packet, source: string): void {
  const sessionId = text(get(request, A.AcctSessionId));
  const user = text(get(request, A.UserName)).trim();
  if (!sessionId || !user) return;
  // The voucher's business owns the session. Fall back to a scan only when the code is already gone
  // (the customer is still online) so a stop record is not dropped.
  const key = `${source}|${sessionId}`;
  const owners = businessesWithVoucher(user);
  let tenantId: string | null = null;
  if (owners.length === 1) tenantId = owners[0].id;
  else if (owners.length > 1) tenantId = owners.find((o) => withTenant(o.id, () => !!getSession(key)))?.id ?? owners[0].id;
  if (!tenantId) {
    forEachTenant((t) => { if (!tenantId && getSession(key)) tenantId = t.id; }, { includeSuspended: true });
  }
  if (!tenantId || !getTenant(tenantId)) return; // unknown voucher and no known session: not ours to record
  withTenant(tenantId, () => recordAccounting(request, source));
}

function recordAccounting(request: Packet, source: string): void {
  const status = get(request, A.AcctStatusType)?.readUInt32BE(0);
  const id = text(get(request, A.AcctSessionId));
  const username = text(get(request, A.UserName)).trim();
  if (!id || !username) return;
  const int = (t: number) => get(request, t)?.readUInt32BE(0) ?? 0;
  const bytesIn = int(A.AcctInputOctets) + int(A.AcctInputGiga) * 2 ** 32;
  const bytesOut = int(A.AcctOutputOctets) + int(A.AcctOutputGiga) * 2 ** 32;
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const key = `${source}|${id}`;
  const previous = getSession(key);
  const nasIdentifier = text(get(request, A.NasIdentifier)).trim() || undefined;
  const nasIpAttr = get(request, A.NasIp);
  const nasIp = nasIpAttr?.length === 4 ? [...nasIpAttr].join(".") : undefined;
  const called = text(get(request, A.CalledStation)) || undefined;
  const gatewayIp = gatewayOf({ source, identifier: nasIdentifier, called, username }) ?? previous?.gatewayIp;
  const apMac = accessPointMac(gatewayIp, nasIdentifier, called);
  const session: RadiusSession = {
    id: key,
    ...(gatewayIp ? { gatewayIp, apMac: apMac || previous?.apMac } : {}),
    username,
    routerIp: source,
    nasIdentifier,
    nasIp,
    startedAt: previous?.startedAt ?? now,
    updatedAt: now,
    bytesIn: status === 1 ? previous?.bytesIn ?? 0 : bytesIn,
    bytesOut: status === 1 ? previous?.bytesOut ?? 0 : bytesOut,
    seconds: int(A.AcctSessionTime),
    callingStation: text(get(request, A.CallingStation)) || previous?.callingStation,
    framedIp: get(request, A.FramedIp)?.length === 4 ? [...get(request, A.FramedIp)!].join(".") : previous?.framedIp,
  };
  if (status === 2) {
    session.stoppedAt = now;
    // 1 = the customer pressed Log out. Any other reason (quiet, out of range, restarted) is not their choice.
    if (int(A.AcctTerminateCause) === 1) session.byCustomer = true;
  }

  // Per-router data usage: how much was used since the last record of this session, added to the current hour.
  // (A counter that went DOWN means the router restarted the session, so the new value is all new data.)
  const prevIn = previous?.bytesIn ?? 0, prevOut = previous?.bytesOut ?? 0;
  const dIn = session.bytesIn >= prevIn ? session.bytesIn - prevIn : session.bytesIn;
  const dOut = session.bytesOut >= prevOut ? session.bytesOut - prevOut : session.bytesOut;
  const nasKey = nasKeyOf(source, nasIdentifier);
  noteCloudRadius(apMac, nasIdentifier, gatewayIp ?? null, source);
  noteNas(nasKey, { source, identifier: nasIdentifier, ip: nasIp, lastSeen: now });
  rememberRouterAddress(source, nasIdentifier);
  addUsage(nasKey, nowMs, dOut, dIn, previous ? 0 : 1);
  const elapsed = previous ? Math.max(0, (nowMs - Date.parse(previous.updatedAt)) / 1000) : 0;
  if (previous && elapsed >= 1 && status !== 1) {
    session.rateDown = dOut / elapsed;
    session.rateUp = dIn / elapsed;
  } else if (previous) {
    session.rateDown = previous.rateDown;
    session.rateUp = previous.rateUp;
  }
  if (status === 2) { session.rateDown = 0; session.rateUp = 0; }
  saveSession(session);
  const heard = signalIn(text(get(request, A.ConnectInfo)));
  const phone = macOf(session.callingStation);
  if (heard && phone && status !== 2) noteSignals(gatewayIp ?? (siteRouterIp(source, nasIdentifier) || source), session.apMac ? apNamer()(session.apMac) : "", [{ mac: phone, user: username, ...heard }], nowMs);

  if (status === 1 || status === 3) syncActiveUser(session, true);
  const businessId = currentTenantId();
  if (businessId && phone && status !== 2) noteStarted(businessId, username, phone);
  if (businessId && phone && status === 2) noteEnded(businessId, username, phone, nowMs);
  if (status === 2) {
    syncActiveUser(session, false);
    const used = usedBytes(username);
    const voucher = findVoucher(username);
    if (voucher && session.byCustomer) loggedOut(voucher, session.callingStation, nowMs);
    if (voucher) {
      const pkg = findPackageByName(voucher.packageName);
      const cap = voucherStopBytes(voucher, pkg);
      const online = !voucherUsesCalendar(voucher) && voucherLimitBy(voucher) !== "data";
      const spent = online ? usedSeconds(voucher) : 0;
      const timeSpent = online && !!pkg && spent >= voucherSeconds(voucher, pkg);
      updateVoucher(username, { bytesUsed: used, ...(online ? { secondsUsed: spent } : {}), ...((cap !== null && used >= cap) || timeSpent ? { status: "Expired" as const } : {}) });
      // Used up (data or time): clear the phone's cookie and drop it off the Wi-Fi, so the portal
      // pops up by itself when it reconnects instead of the customer forgetting the network.
      // The router counts in whole seconds and can close the session a moment before the end by our clock, or with a
      // few leftovers of data. That is the end too; without this the phone stayed on the Wi-Fi with no login page.
      const timeUp = timeSpent || (online && !!pkg && voucherSeconds(voucher, pkg) - spent <= END_SLACK_S) || (!!voucher.expiresAtMs && voucher.expiresAtMs - Date.now() <= END_SLACK_S * 1000);
      if ((cap !== null && cap - used < Math.min(1_000_000, cap / 20)) || timeUp || voucher.status === "Expired") {
        const ip = siteRouterIp(source, nasIdentifier);
        const row = (getState("routers")?.value as { ip?: string; provisioningToken?: string }[] | undefined)?.find((r) => r?.ip === ip);
        if (row?.provisioningToken) queueJob(row.provisioningToken, usedUpReleaseScript(username, session.callingStation ?? ""), "server:used-up");
      }
    }
  }
}

// ---- UDP server ------------------------------------------------------------------------------

type Holder = { auth?: dgram.Socket; acct?: dgram.Socket };
const g = globalThis as unknown as { __hotspotproRadius?: Holder };

export function startRadius() {
  // Listen for UDP unless listen is off. Scripts/portal use cloud mode when HOTSPOTPRO_RADIUS=on.
  if (g.__hotspotproRadius || !radiusListenEnabled()) return;
  const holder: Holder = (g.__hotspotproRadius = {});
  const { authPort, acctPort } = radiusPorts();
  const secret = radiusSecret();
  const bindHost = radiusBindHost();

  function open(kind: "auth" | "acct", port: number) {
    const socket = dgram.createSocket("udp4");
    socket.on("error", (error) => {
      console.error(`[hotspotpro] RADIUS ${kind} could not start on UDP ${port} (${bindHost}): ${(error as Error).message}`);
      socket.close();
    });
    socket.on("message", (msg, rinfo) => {
      try {
        const packet = parsePacket(msg);
        if (!packet) return;
        if (kind === "auth" && packet.code === ACCESS_REQUEST) {
          // One router shares one source address for every customer, so the cap is per router, not per phone.
          if (limited(`radius|${rinfo.address}`, 200, 10_000)) {
            socket.send(buildResponse(ACCESS_REJECT, packet, [attr(A.ReplyMessage, "Too many attempts. Wait a moment.")], secret), rinfo.port, rinfo.address);
            return;
          }
          socket.send(handleAccess(packet, rinfo.address, secret), rinfo.port, rinfo.address);
        } else if (kind === "acct" && packet.code === ACCT_REQUEST) {
          // Verify the Request Authenticator so strangers can't forge usage records.
          const zeroed = Buffer.from(msg.subarray(0, msg.readUInt16BE(2)));
          Buffer.alloc(16).copy(zeroed, 4);
          const expected = crypto.createHash("md5").update(zeroed).update(secret).digest();
          if (!expected.equals(packet.auth)) return;
          handleAccounting(packet, rinfo.address);
          socket.send(buildResponse(ACCT_RESPONSE, packet, [], secret), rinfo.port, rinfo.address);
        }
      } catch (error) {
        console.error("[hotspotpro] RADIUS error:", error);
      }
    });
    socket.on("listening", () => console.log(`[hotspotpro] RADIUS ${kind} listening on ${bindHost}:${port}/udp`));
    socket.bind(port, bindHost);
    holder[kind] = socket;
  }
  open("auth", authPort);
  open("acct", acctPort);
}

export function liveSessionCount() {
  return forEachTenant(
    () => allSessions().filter((s) => !s.simulated && !s.stoppedAt && Date.now() - Date.parse(s.updatedAt) < OPEN_WINDOW_MS).length,
    { includeSuspended: true },
  ).reduce((a, b) => a + b, 0);
}
void listTenants;
