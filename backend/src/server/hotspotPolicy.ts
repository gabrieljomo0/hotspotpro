// The account's main hotspot settings (Settings → Hotspot, also on each router's Hotspot tab).
// The parts that act on routers or on the server are read here, with safe defaults.

import { getState } from "./store";

type Policy = {
  mobileMoneyVoucherCodeLength?: number;
  deviceRememberDurationDays?: number;
  tetheringProtectionEnabled?: boolean;
  tetheringAction?: string;
};

function policy(): Policy {
  const value = getState("hotspotPolicySettings")?.value;
  return value && typeof value === "object" ? (value as Policy) : {};
}

/** Length of codes made for mobile-money purchases (8-16). */
export function mobileMoneyCodeLength(): number {
  const n = Math.floor(Number(policy().mobileMoneyVoucherCodeLength) || 8);
  return Math.max(8, Math.min(16, n));
}

/** How long the router remembers a phone (MAC cookie) so it reconnects without the voucher: "30d". */
export function deviceRememberRos(): string {
  const days = Math.floor(Number(policy().deviceRememberDurationDays) || 30);
  return `${Math.max(1, Math.min(365, days))}d`;
}

/** Tethering protection: block (TTL 1 towards customers), log only, or off. */
export function tetheringMode(): "block" | "log" | "off" {
  const p = policy();
  if (p.tetheringProtectionEnabled === false) return "off";
  return p.tetheringAction === "Log Only" ? "log" : "block";
}

/** RouterOS for the tethering mode, safe to run on every check-in. */
export function tetheringLines(): string[] {
  const mode = tetheringMode();
  const block = `:do { :if ([:len [/ip firewall mangle find where comment="HotspotPro tethering"]] = 0) do={ /ip firewall mangle add chain=postrouting action=change-ttl new-ttl=set:1 passthrough=yes out-interface=hotspotpro-bridge comment="HotspotPro tethering" } } on-error={ }`;
  const noBlock = `:do { /ip firewall mangle remove [find where comment="HotspotPro tethering"] } on-error={ }`;
  // A phone sharing its connection forwards packets, so they arrive with a TTL one lower (63 / 127).
  const log = `:do { :if ([:len [/ip firewall mangle find where comment="HotspotPro tethering log"]] = 0) do={ /ip firewall mangle add chain=prerouting in-interface=hotspotpro-bridge ttl=equal:63 action=log log-prefix="hp-tether" passthrough=yes comment="HotspotPro tethering log" } } on-error={ }`;
  const noLog = `:do { /ip firewall mangle remove [find where comment="HotspotPro tethering log"] } on-error={ }`;
  if (mode === "block") return [block, noLog];
  if (mode === "log") return [noBlock, log];
  return [noBlock, noLog];
}
