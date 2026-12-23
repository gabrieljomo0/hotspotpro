// PPPoE customers: fixed-line subscribers with a username, password and a monthly (or any length) plan.
// The server puts their accounts on the router (see backend/src/server/pppoe.ts) and switches a line
// off once its paid-up date passes.

import type { Package } from "../shared/types";

export type PppoeConnectBy = "pppoe" | "hotspot" | "both";

export type PppoePayment = {
  id: string;
  amount: number;
  /** How many plan periods (months for a monthly plan) this paid for. */
  periods: number;
  method: "Cash" | "Mobile Money" | "Bank" | "Other";
  note?: string;
  atMs: number;
  /** Paid-up date after this payment. */
  untilMs: number;
};

export type PppoeCustomer = {
  id: string;
  name: string;
  phone?: string;
  location?: string;
  username: string;
  password: string;
  packageId: string;
  routerIp: string;
  connectBy: PppoeConnectBy;
  /** Code for the hotspot login page. */
  hotspotCode: string;
  suspended?: boolean;
  dueAtMs: number;
  createdAtMs: number;
  payments: PppoePayment[];
  notes?: string;
};

export const CONNECT_BY_LABEL: Record<PppoeConnectBy, string> = {
  pppoe: "PPPoE (wired)",
  hotspot: "Hotspot login",
  both: "PPPoE + hotspot",
};

const DAY = 24 * 60 * 60 * 1000;

/** One plan period in ms (a "Months" plan counts calendar months when paying, see addPeriods). */
export function periodMs(pkg: Package | undefined) {
  if (!pkg) return 30 * DAY;
  const unit = { Minutes: 60_000, Hours: 3_600_000, Days: DAY, Weeks: 7 * DAY, Months: 30 * DAY }[pkg.durationUnit] ?? DAY;
  return Math.max(1, pkg.durationValue || 1) * unit;
}

/** The paid-up date after paying `periods` from `fromMs`. Monthly plans move by calendar months. */
export function addPeriods(pkg: Package | undefined, fromMs: number, periods: number) {
  if (pkg?.durationUnit === "Months") {
    const d = new Date(fromMs);
    const day = d.getDate();
    d.setMonth(d.getMonth() + Math.max(1, pkg.durationValue || 1) * periods);
    if (d.getDate() !== day) d.setDate(0); // 31 Jan + a month is the end of February
    return d.getTime();
  }
  return fromMs + periodMs(pkg) * periods;
}

export function periodLabel(pkg: Package | undefined) {
  if (!pkg) return "period";
  const n = Math.max(1, pkg.durationValue || 1);
  const unit = pkg.durationUnit.replace(/s$/, "").toLowerCase();
  return n === 1 ? unit : `${n} ${unit}s`;
}

export type PppoeState = "online" | "offline" | "cut-off" | "suspended";

export function customerState(c: PppoeCustomer, online: boolean, now = Date.now()): PppoeState {
  if (c.suspended) return "suspended";
  if (c.dueAtMs <= now) return "cut-off";
  return online ? "online" : "offline";
}

export const STATE_LABEL: Record<PppoeState, string> = {
  online: "Online",
  offline: "Offline",
  "cut-off": "Not paid",
  suspended: "Suspended",
};

/** "in 5 days", "today", "3 days ago". */
export function dueText(dueAtMs: number, now = Date.now()) {
  const days = Math.round((dueAtMs - now) / DAY);
  if (dueAtMs <= now) return days === 0 ? "ended today" : `ended ${-days} day${days === -1 ? "" : "s"} ago`;
  if (days === 0) return "ends today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

export function dateText(ms: number) {
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Due within 3 days and still on. */
export function dueSoon(c: PppoeCustomer, now = Date.now()) {
  return !c.suspended && c.dueAtMs > now && c.dueAtMs - now <= 3 * DAY;
}

function random(chars: string, length: number) {
  const out: string[] = [];
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  for (const b of bytes) out.push(chars[b % chars.length]!);
  return out.join("");
}

export function newPassword() {
  return random("abcdefghjkmnpqrstuvwxyz23456789", 8);
}

export function newHotspotCode() {
  return random("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 6);
}

/** A username from the name: "Kofi Mensah" → "kofi.mensah", with a number when taken. */
export function suggestUsername(name: string, taken: Set<string>) {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9 ]/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .join(".")
      .slice(0, 24) || "customer";
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i += 1) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
  return `${base}${random("0123456789", 4)}`;
}

/** What RouterOS and the login page take without escaping (the server cleans the same way). */
export function cleanCredential(value: string, max = 32) {
  return value.replace(/[^A-Za-z0-9._@-]/g, "").slice(0, max);
}

export function priceNumber(price: string | number | undefined) {
  if (typeof price === "number") return price;
  const m = String(price ?? "").match(/[\d,.]+/);
  return m ? parseFloat(m[0].replace(/,/g, "")) || 0 : 0;
}
