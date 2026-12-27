// Cloud Gateway: access points that run the hotspot login themselves, with HotspotPro as their
// gateway in the cloud, so no MikroTik is needed on the site.
//
// A cloud gateway is a row in the router list with vendor "Cloud" and a brand:
//   omada   - TP-Link Omada controller: External Portal Server + External RADIUS Server.
//   openwrt - OpenWrt / CoovaChilli: uamserver = the portal, RADIUS = HotspotPro.
//   other   - any brand whose captive portal takes an external page and RADIUS
//             (Grandstream, Tanaza, …): the page posts username/password to its login address.
// A TP-Link or Cudy device added on the Routers page works the same way, with its own vendor on the row.
// Cudy's captive portal is CoovaChilli underneath ("UAM server"), so it logs in like openwrt.
// Customers open HotspotPro's portal (packages, payment, vouchers), the access point asks HotspotPro
// RADIUS whether the voucher may get online, and sends usage back by RADIUS accounting.
//
// It never checks in like a MikroTik, so "alive" comes from what it does: a customer opening the
// login page through it (lastPortalAt) and RADIUS requests from its access points (apSeen by MAC).

import crypto from "node:crypto";
import { currentTenantId, getState, LOGIN_VENDORS, setState } from "./store";

type Row = Record<string, unknown>;
export const CLOUD_BRANDS = ["omada", "openwrt", "other"] as const;
export type CloudBrand = (typeof CLOUD_BRANDS)[number];

export const isCloudRow = (row: unknown): boolean => !!row && typeof row === "object" && (row as Row).vendor === "Cloud";

/** A device that is not run by our MikroTik setup (Ruijie, TP-Link, Cudy, or a cloud gateway): all it tells us is who signs in through it. */
export const isLoginGateway = (row: unknown): boolean => !!row && typeof row === "object" && LOGIN_VENDORS.has(String((row as Row).vendor ?? ""));

const GATEWAY_ACTIVE_MS = 30 * 60_000;
/** In use: a customer signed in or used data through it in the last 30 minutes. */
export const gatewayInUse = (row: Row, now = Date.now()) => typeof row.lastActiveAt === "string" && now - Date.parse(row.lastActiveAt) < GATEWAY_ACTIVE_MS;

/** AA:BB:CC:DD:EE:FF from any common spelling; "" if there is no MAC in it. */
export function macOf(raw: string | undefined): string {
  const m = String(raw ?? "").match(/([0-9a-f]{2}[:-]?){5}[0-9a-f]{2}/i);
  if (!m) return "";
  const hex = m[0].replace(/[^0-9a-f]/gi, "").toUpperCase();
  return hex.length === 12 ? hex.match(/../g)!.join(":") : "";
}

const QUIET_MS = 60_000; // write at most once a minute per gateway

function update(match: (row: Row) => boolean, change: (row: Row) => Row | null) {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  let changed = false;
  const next = (value as Row[]).map((row) => {
    if (!isLoginGateway(row) || !match(row)) return row;
    const out = change(row);
    if (!out) return row;
    changed = true;
    return out;
  });
  if (changed) setState("routers", next, "server");
}

const fresh = (iso: unknown, now: number) => typeof iso === "string" && now - Date.parse(iso) < QUIET_MS;

/** A customer opened the login page through this gateway (the portal was asked for its packages). */
export function notePortalHit(token: string, now = Date.now()) {
  update((row) => row.provisioningToken === token, (row) =>
    fresh(row.lastPortalAt, now) ? null : { ...row, lastPortalAt: new Date(now).toISOString(), lastActiveAt: new Date(now).toISOString() },
  );
}

// The login page knows which gateway a customer is on; the RADIUS request that follows often does not say.
const LOGIN_KEEP_MS = 24 * 3600_000;
const g = globalThis as unknown as { __hpGatewayLogins?: Map<string, { ip: string; at: number }> };
const logins = (g.__hpGatewayLogins ??= new Map());

export function noteGatewayLogin(code: string, ip: string, now = Date.now()) {
  const key = `${currentTenantId()}|${code.trim().toLowerCase()}`;
  logins.delete(key); // newest last
  logins.set(key, { ip, at: now });
  for (const [k, v] of logins) { if (logins.size <= 20_000 && now - v.at < LOGIN_KEEP_MS) break; logins.delete(k); }
}

const devicesOf = (row: Row) => (Array.isArray(row.vgDevices) ? (row.vgDevices as Row[]) : []).filter((d) => d && typeof d === "object");
/** The device of a virtual gateway that uses this NAS ID. Devices set up one by one are given their own (see VirtualGatewaySteps). */
const deviceNamed = (row: Row, nasId: string | undefined) => {
  const id = String(nasId ?? "").trim().toLowerCase();
  return id ? devicesOf(row).find((d) => String(d.id ?? "").toLowerCase() === id) : undefined;
};

/**
 * The MAC address an access point is known by here. A device can report another of its addresses than the one on its
 * label (each of its radios has its own), so its NAS ID decides first; then the row itself, when it is one device alone.
 */
export function accessPointMac(gatewayIp: string | null | undefined, nasId: string | undefined, called: string | undefined): string {
  const seen = macOf(called);
  const rows = getState("routers")?.value;
  const row = gatewayIp && Array.isArray(rows) ? (rows as Row[]).find((r) => r?.ip === gatewayIp) : undefined;
  if (!row) return seen;
  const named = deviceNamed(row, nasId);
  if (named) return macOf(String(named.macAddress ?? "")) || seen;
  const alone = row.vendor === "Cudy" || (row.vendor === "TP-Link" && row.deviceKind === "standalone");
  return (alone && macOf(String(row.deviceMac ?? ""))) || seen;
}

/** Which gateway (its row's ip) a RADIUS request came through; null when it is a MikroTik of ours or cannot be told. */
export function gatewayOf(q: { source: string; identifier?: string; called?: string; username?: string }, now = Date.now()): string | null {
  const value = getState("routers")?.value;
  const rows = Array.isArray(value) ? (value as Row[]).filter((r) => r && typeof r === "object") : [];
  const gateways = rows.filter(isLoginGateway);
  if (!gateways.length) return null;
  const same = (v: unknown, id: string) => String(v ?? "").trim().toLowerCase() === id;
  const id = String(q.identifier ?? "").trim().toLowerCase();
  if (id) {
    const named = gateways.find((r) => same(r.name, id) || same(r.cloudCode, id) || same(r.serialNumber, id) || !!deviceNamed(r, id));
    if (named) return String(named.ip);
    if (rows.some((r) => !isLoginGateway(r) && (same(r.name, id) || same(r.routerIdentity, id)))) return null;
  }
  const mac = macOf(q.called);
  if (mac) {
    const self = gateways.find((r) => macOf(String(r.deviceMac ?? "")) === mac);
    if (self) return String(self.ip);
    const holder = gateways.find((r) => Array.isArray(r.vgDevices) && (r.vgDevices as Row[]).some((d) => d && macOf(String(d.macAddress ?? "")) === mac));
    if (holder) return String(holder.ip);
    const aps = getState("accessPoints")?.value;
    const ap = Array.isArray(aps) ? (aps as Row[]).find((a) => a && macOf(String(a.macAddress ?? "")) === mac) : undefined;
    if (ap && gateways.some((r) => r.ip === ap.routerIp)) return String(ap.routerIp);
  }
  const login = logins.get(`${currentTenantId()}|${String(q.username ?? "").trim().toLowerCase()}`);
  if (login && now - login.at < LOGIN_KEEP_MS && gateways.some((r) => r.ip === login.ip)) return login.ip;
  // The address it was last heard from, if nothing else is behind that address.
  const there = rows.filter((r) => r.wanAddress && r.wanAddress === q.source);
  return there.length === 1 && isLoginGateway(there[0]) ? String(there[0].ip) : null;
}

const SEEN_KEEP_MS = 30 * 86_400_000;
const LOCAL = /^(127\.|0\.0\.0\.0|::1$)/;

/**
 * A RADIUS request (login or usage) in the current business: match it to a cloud gateway by the
 * access point's MAC (Called-Station-Id, set on the AP list) or by NAS-Identifier = the gateway's
 * name or code, and mark that access point / gateway as active.
 */
export function noteCloudRadius(calledStation: string | undefined, nasIdentifier: string | undefined, gatewayIp: string | null = null, source = "", now = Date.now()) {
  const routers = getState("routers")?.value;
  if (!Array.isArray(routers) || !(routers as Row[]).some(isLoginGateway)) return;
  const apMac = macOf(calledStation);
  const nas = String(nasIdentifier ?? "").trim().toLowerCase();
  const aps = (getState("accessPoints")?.value ?? []) as Row[];
  const listed = apMac ? aps.find((a) => a && macOf(String(a.macAddress ?? "")) === apMac) : undefined;
  // Devices plugged into a virtual gateway are kept on the gateway itself (vgDevices).
  const owner = apMac
    ? (routers as Row[]).find((g) => isLoginGateway(g) && Array.isArray(g.vgDevices) && (g.vgDevices as Row[]).some((d) => d && macOf(String(d.macAddress ?? "")) === apMac))
    : undefined;
  const ap = owner ? { routerIp: owner.ip } : listed;
  const stamp = new Date(now).toISOString();
  update(
    (row) => gatewayIp ? row.ip === gatewayIp :
      (!!ap && ap.routerIp === row.ip) ||
      (!!nas && (String(row.name ?? "").trim().toLowerCase() === nas || String(row.cloudCode ?? "").toLowerCase() === nas)),
    (row) => {
      const seen = { ...((row.apSeen && typeof row.apSeen === "object" ? row.apSeen : {}) as Record<string, string>) };
      // An access point nobody added is kept too: the network map shows it as found.
      const apKey = apMac;
      const moved = !!gatewayIp && !!source && !LOCAL.test(source) && row.wanAddress !== source;
      // It asked our login server, so its setup is finished.
      const first = !isCloudRow(row) && row.provisioningStatus !== "Provisioned";
      if (!first && !moved && fresh(row.lastActiveAt, now) && (!apKey || fresh(seen[apKey], now))) return null;
      for (const [mac, at] of Object.entries(seen)) if (!(now - Date.parse(at) < SEEN_KEEP_MS)) delete seen[mac];
      if (apKey && (seen[apKey] || Object.keys(seen).length < 200)) seen[apKey] = stamp;
      return { ...row, apSeen: seen, lastActiveAt: stamp, ...(moved ? { wanAddress: source } : {}), ...(first ? { provisioningStatus: "Provisioned", provisionedAt: stamp, status: "Online", health: "ok" } : {}) };
    },
  );
}

/**
 * CoovaChilli's PAP logon password: the password (padded with zeros to 16-byte blocks) XOR the key,
 * as hex. key = MD5(challenge bytes + uamsecret) when a uamsecret is set, else the challenge itself.
 */
export function chilliPassword(challengeHex: string, password: string, uamSecret = ""): string | null {
  if (!/^[0-9a-f]{32}$/i.test(challengeHex)) return null;
  const challenge = Buffer.from(challengeHex, "hex");
  const key = uamSecret ? crypto.createHash("md5").update(challenge).update(uamSecret).digest() : challenge;
  const plain = Buffer.from(password, "utf8");
  const len = Math.max(16, Math.ceil(plain.length / 16) * 16);
  const out = Buffer.alloc(len);
  for (let i = 0; i < len; i += 1) out[i] = (plain[i] ?? 0) ^ key[i % 16];
  return out.toString("hex");
}
