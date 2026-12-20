// Cloud Gateway: access points that run the hotspot login themselves, with HotspotPro as their
// gateway in the cloud, so no MikroTik is needed on the site.
//
// A cloud gateway is a row in the router list with vendor "Cloud" and a brand:
//   omada   - TP-Link Omada controller: External Portal Server + External RADIUS Server.
//   openwrt - OpenWrt / CoovaChilli: uamserver = the portal, RADIUS = HotspotPro.
//   other   - any brand whose captive portal takes an external page and RADIUS
//             (Grandstream, Cudy, Tanaza, …): the page posts username/password to its login address.
// Customers open HotspotPro's portal (packages, payment, vouchers), the access point asks HotspotPro
// RADIUS whether the voucher may get online, and sends usage back by RADIUS accounting.
//
// It never checks in like a MikroTik, so "alive" comes from what it does: a customer opening the
// login page through it (lastPortalAt) and RADIUS requests from its access points (apSeen by MAC).

import crypto from "node:crypto";
import { getState, setState } from "./store";

type Row = Record<string, unknown>;
export const CLOUD_BRANDS = ["omada", "openwrt", "other"] as const;
export type CloudBrand = (typeof CLOUD_BRANDS)[number];

export const isCloudRow = (row: unknown): boolean => !!row && typeof row === "object" && (row as Row).vendor === "Cloud";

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
    if (!isCloudRow(row) || !match(row)) return row;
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

/**
 * A RADIUS request (login or usage) in the current business: match it to a cloud gateway by the
 * access point's MAC (Called-Station-Id, set on the AP list) or by NAS-Identifier = the gateway's
 * name or code, and mark that access point / gateway as active.
 */
export function noteCloudRadius(calledStation: string | undefined, nasIdentifier: string | undefined, now = Date.now()) {
  const routers = getState("routers")?.value;
  if (!Array.isArray(routers) || !(routers as Row[]).some(isCloudRow)) return;
  const apMac = macOf(calledStation);
  const nas = String(nasIdentifier ?? "").trim().toLowerCase();
  const aps = (getState("accessPoints")?.value ?? []) as Row[];
  const listed = apMac ? aps.find((a) => a && macOf(String(a.macAddress ?? "")) === apMac) : undefined;
  // Devices plugged into a virtual gateway are kept on the gateway itself (vgDevices).
  const owner = apMac
    ? (routers as Row[]).find((g) => isCloudRow(g) && Array.isArray(g.vgDevices) && (g.vgDevices as Row[]).some((d) => d && macOf(String(d.macAddress ?? "")) === apMac))
    : undefined;
  const ap = owner ? { routerIp: owner.ip } : listed;
  const stamp = new Date(now).toISOString();
  update(
    (row) =>
      (!!ap && ap.routerIp === row.ip) ||
      (!!nas && (String(row.name ?? "").trim().toLowerCase() === nas || String(row.cloudCode ?? "").toLowerCase() === nas)),
    (row) => {
      const seen = { ...((row.apSeen && typeof row.apSeen === "object" ? row.apSeen : {}) as Record<string, string>) };
      const apKey = ap ? apMac : "";
      if (fresh(row.lastActiveAt, now) && (!apKey || fresh(seen[apKey], now))) return null;
      if (apKey) seen[apKey] = stamp;
      return { ...row, apSeen: seen, lastActiveAt: stamp };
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
