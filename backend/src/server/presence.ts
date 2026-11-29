// When each voucher was online: one interval per stretch a customer was logged in AND on the Wi-Fi.
// Built from the router's 2s ping (who is logged in, whose device is off Wi-Fi), so it works for
// local and cloud login alike. Saved only on changes (someone came online / went offline).
// The voucher page draws it as a green (online) / red (offline) bar over the voucher's days.

import { getState, setState } from "./store";

export type PresenceInterval = { from: number; to: number | null; router: string };
type PresenceMap = Record<string, PresenceInterval[]>;

const KEY = "voucherPresence";
const MAX_PER_VOUCHER = 300;
const KEEP_MS = 120 * 86400000; // longest voucher we expect, plus margin

function load(): PresenceMap {
  const value = getState(KEY)?.value;
  return value && typeof value === "object" && !Array.isArray(value) ? (value as PresenceMap) : {};
}

/**
 * The router `routerIp` reports these vouchers as online now (logged in and on its Wi-Fi).
 * Opens an interval for each newly online voucher and closes this router's intervals for the rest.
 */
export function recordPresence(routerIp: string, online: string[], now = Date.now()) {
  const map = load();
  const on = new Set(online.map((c) => c.toUpperCase()));
  let changed = false;
  const next: PresenceMap = {};
  for (const [code, list] of Object.entries(map)) {
    let items = list;
    const open = items.find((i) => i.to === null && i.router === routerIp);
    if (open && !on.has(code)) {
      items = items.map((i) => (i === open ? { ...i, to: now } : i));
      changed = true;
    }
    // Forget very old history.
    const kept = items.filter((i) => (i.to ?? now) >= now - KEEP_MS);
    if (kept.length !== items.length) changed = true;
    if (kept.length > 0) next[code] = kept;
  }
  for (const code of on) {
    const items = next[code] ?? [];
    if (items.some((i) => i.to === null && i.router === routerIp)) continue;
    next[code] = [...items, { from: now, to: null, router: routerIp }].slice(-MAX_PER_VOUCHER);
    changed = true;
  }
  if (changed) setState(KEY, next, "server");
}
