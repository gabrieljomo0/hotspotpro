// IP binding (Configuration → IP Binding): devices that skip the login page, or are kept off the internet.
// The dashboard keeps them in the "ipBindings" state; each router's check-in puts its own ones on the router.

import { createHash } from "node:crypto";
import { getState } from "./store";

export type IpBinding = {
  id: string;
  name: string;
  /** bypassed: no login, no voucher. blocked: no internet and no login page. */
  type: "bypassed" | "blocked";
  /** One of the two. */
  mac?: string;
  ip?: string;
  routerIp: string;
  note?: string;
  /** Stops by itself then. Missing: until it is removed. */
  expiresAtMs?: number | null;
  createdAtMs?: number;
};

/** Starts the comment of ours on the router. The clean-ups of bypass bindings leave these alone. */
export const BINDING_TAG = "HP:bind ";
/** For "find where …" in those clean-ups. */
export const NOT_OURS = `!(comment~"^${BINDING_TAG}")`;
const MAX = 200;

export const cleanMac = (value: unknown) => {
  const hex = String(value ?? "").replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  return hex.length === 12 ? hex.match(/../g)!.join(":") : "";
};
const cleanIp = (value: unknown) => {
  const ip = String(value ?? "").trim();
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split(".").every((n) => Number(n) <= 255) && !ip.startsWith("0.") ? ip : "";
};

/** The bindings in force on one router. */
export function bindingsFor(routerIp: string, now = Date.now()): (IpBinding & { by: "m" | "a"; value: string })[] {
  const list = getState("ipBindings")?.value;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: (IpBinding & { by: "m" | "a"; value: string })[] = [];
  for (const b of list as IpBinding[]) {
    if (!b || b.routerIp !== routerIp || (b.type !== "bypassed" && b.type !== "blocked")) continue;
    if (b.expiresAtMs && b.expiresAtMs <= now) continue;
    const mac = cleanMac(b.mac);
    const value = mac || cleanIp(b.ip);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push({ ...b, by: mac ? "m" : "a", value });
    if (out.length >= MAX) break;
  }
  return out;
}

/** Check-in lines: take off what is no longer wanted, add what is missing. A changed binding has another tag. */
export function ipBindingLines(routerIp: string, now = Date.now()): string[] {
  const rows = bindingsFor(routerIp, now).map((b) => ({ ...b, tag: createHash("sha256").update(`${b.type}|${b.value}`).digest("hex").slice(0, 12) }));
  // The device starts afresh, so the change counts at once and not at its next visit.
  const fresh = (b: string) =>
    `:do { :local m [/ip hotspot ip-binding get ${b} mac-address]; :if ([:len $m] > 0) do={ /ip hotspot active remove [find where mac-address=$m]; /ip hotspot host remove [find where mac-address=$m] } } on-error={ }; :do { :local a [/ip hotspot ip-binding get ${b} address]; :if ([:len $a] > 0) do={ /ip hotspot active remove [find where address=$a]; /ip hotspot host remove [find where address=$a] } } on-error={ }`;
  const lines = [
    `:do { :foreach b in=[/ip hotspot ip-binding find where comment~"^${BINDING_TAG}"] do={ :local c [/ip hotspot ip-binding get $b comment]; :if ([:typeof [:find "${rows.map((r) => r.tag).join(",")}" [:pick $c ${BINDING_TAG.length} [:len $c]]]] = "nil") do={ ${fresh("$b")}; /ip hotspot ip-binding remove $b } } } on-error={ }`,
  ];
  if (!rows.length) return lines;
  // First in the list: the router uses the first one that fits.
  const add = (what: string) =>
    `:do { /ip hotspot ip-binding add ${what} type=($r->2) comment=$c place-before=[:pick [/ip hotspot ip-binding find] 0] } on-error={ /ip hotspot ip-binding add ${what} type=($r->2) comment=$c }`;
  for (let i = 0; i < rows.length; i += 40) {
    const part = rows.slice(i, i + 40).map((r) => `{"${r.tag}";"${r.value}";"${r.type}";"${r.by}"}`).join(";");
    lines.push(
      `:foreach r in={${part}} do={ :do { :local c ("${BINDING_TAG}" . ($r->0)); :if ([:len [/ip hotspot ip-binding find where comment=$c]] = 0) do={ :if (($r->3) = "m") do={ ${add("mac-address=($r->1)")} } else={ ${add("address=($r->1)")} }; :local b [/ip hotspot ip-binding find where comment=$c]; ${fresh("$b")} } } on-error={ :log warning "HotspotPro: an IP binding could not be added" } }`,
    );
  }
  return lines;
}
