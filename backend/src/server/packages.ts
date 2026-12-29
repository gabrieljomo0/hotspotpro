// Reading the saved packages / vouchers / settings the way the dashboard saved them.

import { GB, MB } from "./dataSize";
import { region } from "./region";
import { mobileMoneyCodeLength } from "./hotspotPolicy";
import crypto from "node:crypto";
import { getState, setState } from "./store";

export type Pkg = {
  id: string; name: string; price: string; description?: string; validity?: string;
  durationValue: number; durationUnit: "Minutes" | "Hours" | "Days" | "Weeks" | "Months";
  downloadMbps: number; uploadMbps: number;
  fupValue: number | null; fupUnit: "MB" | "GB";
  devices?: number; status?: string; routerIps?: string[]; applyToAllSites?: boolean;
  /** How one voucher is shared: see deviceRule(). */
  deviceMode?: DeviceMode;
  /** Data policy: days, data or both; time from first sign-in or only while online. */
  limitBy?: "days" | "data" | "both"; countFrom?: "signin" | "usage";
  download?: string; upload?: string;
  /** Clear vouchers on this package once their days/data or the prune period are used up. */
  pruneEnabled?: boolean; pruneAfterDays?: number;
  /** Off: not offered on the customers' login page (for PPPoE customers only). */
  hotspotEnabled?: boolean;
  /** Listed first on the login page, with a "Popular" badge. */
  featured?: boolean; displayOrder?: number;
  /** Names it had before a rename: a voucher saved under the old name still finds it. */
  formerNames?: string[];
  /** Time + data: Mbps the customer goes on at once the data is used up, until the time ends. Missing or 0: the internet stops. */
  slowAfterMbps?: number;
};

/**
 * How devices share one voucher:
 *  - "first":    one device only; the first phone that logs in keeps it, nobody else can use the code.
 *  - "switch":   one device at a time ("Swap"): while the device that has it is online nobody else can use it;
 *                once it is offline another device may take it, and the old device must use a new voucher.
 *  - "together": up to `devices` phones/laptops online at the same time; when full, the next one is refused.
 */
export type DeviceMode = "first" | "switch" | "together";

export function deviceRule(pkg: Pick<Pkg, "devices" | "deviceMode"> | null | undefined, voucherDevices?: number): { mode: DeviceMode; devices: number } {
  const own = Math.floor(Number(voucherDevices) || 0);
  const base = pkg?.devices && pkg.devices > 1 ? Math.floor(pkg.devices) : 1;
  const devices = own >= 1 ? own : base;
  if (devices > 1) return { mode: "together", devices };
  return { mode: pkg?.deviceMode === "switch" ? "switch" : "first", devices: 1 };
}

/** RouterOS rate for one direction: 0 = no limit, missing = 5 Mbps. */
export function rosRate(mbps: number | undefined) {
  if (mbps === 0) return "0";
  return `${Math.max(1, Math.round((mbps ?? 5) * 1000))}k`;
}

export type Vch = {
  code: string; password: string | null; packageName: string;
  status: "Available" | "Used" | "Expired"; delivery: string; saleType: string;
  usedByCustomerId: string | null; redeemerPhone: string | null;
  generatedAt: string; generatedAtMs: number; usedAtMs?: number;
  agentId: string; batchId: string | null;
  // set by the server when the voucher is first used to log in
  activatedAtMs?: number; expiresAtMs?: number; bytesUsed?: number; serverIssuedMs?: number;
  /** Seconds spent online, for vouchers whose time runs only while connected. */
  secondsUsed?: number;
  firstRouterIp?: string;
  /** Last time it was seen online (to the hour). */
  lastSeenMs?: number;
  /** Set when the voucher was made; missing = the package's value. */
  devices?: number; pruneEnabled?: boolean; pruneAfterDays?: number;
  /** First phone that used this voucher. Another phone cannot use the same code. Swap: the phone that has it now. */
  boundMac?: string;
  /** One-phone vouchers (voucherMove.ts): another phone may take it until then, and how often it moved. */
  moveUntilMs?: number; moves?: number;
  /** The business allowed that itself: the old phone coming back does not take it away. */
  moveAllowed?: boolean;
  /** Loyalty: already counted for the customer; and the phone a free voucher was earned by. */
  loyaltyCounted?: boolean; rewardMac?: string;
  /** Swap vouchers: phones that had it before. They are told to use a new voucher. */
  swapOldMacs?: string[];
  /** days, data, or both. Missing means both. */
  limitBy?: "days" | "data" | "both";
  /** signin: the day runs from the first login. usage: the day runs only while online. Missing means signin. */
  countFrom?: "signin" | "usage";
  /** Running out (runningOut.ts): the end the customer was told about; auto renew with the payment it repeats, and the
   *  prompts sent for this end; and, on a top-up's own sale record, the voucher it was added to. */
  lowTold?: string; autoRenew?: { ref: string; key?: string; tries?: number; at?: number; pay?: string }; addedTo?: string;
  /** Extra time (seconds) and data (bytes) the owner gave this customer on top of the package. */
  extraSeconds?: number; extraBytes?: number;
  /** Each time something was added, or the package changed (voucherHistory.ts). */
  changes?: import("./voucherHistory").Change[];
  /** Paused or blocked by the owner: cannot sign in until it is lifted. */
  hold?: "paused" | "blocked";
  /** The owner marked it as sold by hand, before anyone signed in with it. */
  soldByHandMs?: number;
  /** The owner gave it for free, so it is no sale: when, and the kind of sale it was before. */
  freeByHand?: { at: number; was: string };
  /** What it was sold for, written by the server when it is used (see saleRecords.ts). */
  soldPrice?: number;
};

// A voucher without its own setting (e.g. bought online) follows its package's Data policy.
function pkgSetting(voucher: { packageName?: string }, key: "limitBy" | "countFrom"): string | undefined {
  if (!voucher.packageName) return undefined;
  try {
    return findPackageByName(voucher.packageName)?.[key];
  } catch {
    return undefined;
  }
}

export function voucherLimitBy(voucher: { limitBy?: string; packageName?: string }): "days" | "data" | "both" {
  const v = voucher.limitBy ?? pkgSetting(voucher, "limitBy");
  return v === "days" || v === "data" ? v : "both";
}

export function voucherCountFrom(voucher: { countFrom?: string; packageName?: string }): "signin" | "usage" {
  return (voucher.countFrom ?? pkgSetting(voucher, "countFrom")) === "usage" ? "usage" : "signin";
}

/** A running calendar day, which keeps going after they disconnect. Data-only and usage vouchers do not have one. */
export function voucherUsesCalendar(voucher: { limitBy?: string; countFrom?: string; packageName?: string }) {
  return voucherLimitBy(voucher) !== "data" && voucherCountFrom(voucher) === "signin";
}

export function list<T>(key: string): T[] {
  const v = getState(key)?.value;
  return Array.isArray(v) ? (v as T[]) : [];
}

/** "1 Days" -> "1 Day". */
export const oneDay = (text: string) => text.replace(/^(1 [A-Za-z]+?)s$/, "$1");

export function priceOf(pkg: Pkg) {
  const n = Number(String(pkg.price).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function packageSeconds(pkg: Pkg) {
  const unit = { Minutes: 60, Hours: 3600, Days: 86400, Weeks: 604800, Months: 2592000 }[pkg.durationUnit] ?? 86400;
  return Math.round((pkg.durationValue || 1) * unit);
}

export function packageBytes(pkg: Pkg): number | null {
  if (!pkg.fupValue) return null;
  return Math.round(pkg.fupValue * (pkg.fupUnit === "GB" ? GB : MB));
}

/** 1620 minutes → "1 day 3 hours". */
export function lengthText(minutes: number) {
  const m = Math.round(minutes), part = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? "" : "s"}` : "");
  return [part(Math.floor(m / 1440), "day"), part(Math.floor((m % 1440) / 60), "hour"), part(m % 60, "minute")].filter(Boolean).join(" ") || "0 minutes";
}

/** Time and data one voucher gives: its package's, plus what the owner added for this customer. */
export function voucherSeconds(voucher: { extraSeconds?: number }, pkg: Pkg) {
  return packageSeconds(pkg) + Math.max(0, Number(voucher.extraSeconds) || 0);
}
export function voucherBytes(voucher: { extraBytes?: number }, pkg: Pkg): number | null {
  const cap = packageBytes(pkg);
  return cap === null ? null : cap + Math.max(0, Number(voucher.extraBytes) || 0);
}
/** The data this voucher may use, or null for unlimited. A package that ends by time gives unlimited data, whatever amount is still saved on it. */
export const voucherDataCap = (voucher: Vch, pkg: Pkg | null | undefined) => (!pkg || voucherLimitBy(voucher) === "days" ? null : voucherBytes(voucher, pkg));
/** What a package gives, in a few words: "1 Day", "5 GB", "1 Day or 5 GB". Data only: the data, no time. */
export function packageText(pkg: Pkg): string {
  const time = oneDay(pkg.validity || `${pkg.durationValue} ${pkg.durationUnit}`), by = pkg.limitBy ?? "both";
  const data = by !== "days" && pkg.fupValue ? `${pkg.fupValue} ${pkg.fupUnit}` : "";
  return by === "data" ? data || "Unlimited data" : data && !(Number(pkg.slowAfterMbps) > 0) ? `${time} or ${data}` : time;
}
/** The speed after the data is used up, or null when the internet stops then. Only with a time limit too: it would never end otherwise. */
export function slowSpeed(voucher: { limitBy?: string; packageName?: string }, pkg: Pkg | null | undefined): { up: number; down: number } | null {
  const slow = Number(pkg?.slowAfterMbps);
  if (!pkg || !(slow > 0) || packageBytes(pkg) === null || voucherLimitBy(voucher) !== "both") return null;
  // Never faster than the package itself (0 there = no limit).
  const under = (normal: number | undefined) => Math.min(slow, normal === 0 ? Infinity : normal ?? 5);
  return { up: under(pkg.uploadMbps), down: under(pkg.downloadMbps) };
}
/** The data after which this voucher's internet ends. Null: data does not end it (no limit, or it slows down instead). */
export function voucherStopBytes(voucher: Vch, pkg: Pkg | null | undefined): number | null {
  return !pkg || voucherLimitBy(voucher) === "days" || slowSpeed(voucher, pkg) ? null : voucherBytes(voucher, pkg);
}
export const HOLD_MESSAGE = {
  paused: "Your internet is paused. Please ask the WiFi owner.",
  blocked: "This voucher is blocked. Please ask the WiFi owner.",
} as const;

/** A package the admin deleted on the site (kept so it can be restored, and so its customers keep working). */
type DeletedPackage = { pkg?: Pkg; deletedAtMs?: number; keepCustomers?: boolean };

/**
 * The package a voucher belongs to. Every caller starts from an existing voucher, never from a sale, so
 * a package deleted with "keep customers" still answers here: its customers keep their speed and time
 * until their vouchers run out. Selling only ever reads the live "packages" list.
 */
export function findPackageByName(name: string) {
  const live = list<Pkg>("packages").find((p) => p.name === name);
  if (live) return live;
  const kept = list<DeletedPackage>("deletedPackages").find((d) => d?.keepCustomers && d.pkg?.name === name);
  return kept?.pkg ?? list<Pkg>("packages").find((p) => p?.formerNames?.includes(name)) ?? null;
}

/** "Disabled" on the Packages page: nobody can buy it, and its vouchers do not work until it is enabled again. */
export const packageIsOff = (pkg: Pkg | null | undefined) => pkg?.status === "Disabled";
export const PACKAGE_OFF_MESSAGE = "This package is switched off for now. Please ask the WiFi owner.";
/** What the customers' login page may sell on this router. */
export const soldOnLoginPage = (pkg: Pkg, routerIp: string | null) => pkg.hotspotEnabled !== false && priceOf(pkg) > 0 && routerAllowsPackage(pkg, routerIp);

type RouterIdRow = {
  ip?: string;
  provisioningToken?: string;
  provisioningStatus?: string;
  siteId?: string | null;
};

type BatchRow = { id?: string; routerIps?: string[] };

function routerRows(): RouterIdRow[] {
  const routers = getState("routers")?.value;
  return Array.isArray(routers) ? (routers as RouterIdRow[]) : [];
}

/** Same physical MikroTik when the stored id flipped pending-* ↔ linked-* or duplicate rows share a token. */
export function sameRouterIdentity(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const rows = routerRows();
  const ra = rows.find((r) => r.ip === a);
  const rb = rows.find((r) => r.ip === b);
  if (ra?.provisioningToken && rb?.provisioningToken && ra.provisioningToken === rb.provisioningToken) return true;
  if (rb?.provisioningToken && a === `linked-${rb.provisioningToken.slice(0, 12)}`) return true;
  if (ra?.provisioningToken && b === `linked-${ra.provisioningToken.slice(0, 12)}`) return true;
  return false;
}

/**
 * Does this live router fall inside an allowed IP list?
 * Also accepts: same provisioning token, fully orphaned lists (routers removed),
 * and demo/seed scope (no linked tokens) when the live router is a real linked MikroTik.
 */
export function routerIpListAllows(allowed: string[] | null | undefined, liveIp: string | null): boolean {
  if (!liveIp || !allowed || allowed.length === 0) return true;
  if (allowed.some((ip) => sameRouterIdentity(ip, liveIp))) return true;

  const rows = routerRows();
  const live = rows.find((r) => r.ip === liveIp);
  if (!live) return false;

  const allowedRows = allowed
    .map((ip) => rows.find((r) => r.ip === ip))
    .filter((r): r is RouterIdRow => !!r);
  const anyAllowedLinked = allowedRows.some(
    (r) => typeof r.provisioningToken === "string" && r.provisioningToken.length > 0,
  );
  // Same site after pending-* → linked-* (or duplicate rows for one location).
  if (live.siteId && allowedRows.some((r) => r.siteId && r.siteId === live.siteId)) return true;
  // Package/batch still points at demo seed routers; this phone is on a real provisioned unit.
  if (live.provisioningToken && !anyAllowedLinked) return true;
  // Every target router was deleted/replaced — don't block the live network.
  if (allowedRows.length === 0) return true;
  // Only one live MikroTik on this business — site-scoped packages belong there.
  const provisioned = rows.filter((r) => typeof r.provisioningToken === "string" && r.provisioningToken.length > 0);
  if (live.provisioningToken && provisioned.length === 1) return true;
  return false;
}

/** May new vouchers of this package be sold on this router? */
export function routerAllowsPackage(pkg: Pkg, routerIp: string | null) {
  if (pkg.status && pkg.status !== "Active") return false;
  return packageCoversRouter(pkg, routerIp);
}

/** Is this router one the package is for? (Hidden packages too: their vouchers still work.) */
function packageCoversRouter(pkg: Pkg, routerIp: string | null) {
  if (!routerIp || pkg.applyToAllSites || !pkg.routerIps || pkg.routerIps.length === 0) return true;
  return routerIpListAllows(pkg.routerIps, routerIp);
}

/** Portal + local-user sync: batch scope wins (what the voucher was issued for). */
export function voucherAllowedOnRouter(
  batchId: string | null | undefined,
  packageName: string,
  routerIp: string | null,
): boolean {
  if (!routerIp) return true;
  if (batchId) {
    const batches = getState("voucherBatches")?.value;
    if (Array.isArray(batches)) {
      const batch = (batches as BatchRow[]).find((b) => b && b.id === batchId);
      if (batch && Array.isArray(batch.routerIps) && batch.routerIps.length > 0) {
        return routerIpListAllows(batch.routerIps, routerIp);
      }
    }
  }
  const pkg = findPackageByName(packageName);
  if (pkg && !packageCoversRouter(pkg, routerIp)) return false;
  return true;
}

export function findVoucher(code: string) {
  const wanted = code.trim().toLowerCase();
  return list<Vch>("vouchers").find((v) => v.code.toLowerCase() === wanted) ?? null;
}

/** A bought voucher that left the list, with what was kept of it; null when it was deleted for good. For showing only: it no longer works. */
export function findPastVoucher(code: string) {
  const wanted = code.trim().toLowerCase();
  const row = list<Vch & { last?: Partial<Vch>; purgedAtMs?: number; removedAtMs?: number }>("salesHistory").find((v) => v.code?.toLowerCase() === wanted);
  return row && !row.purgedAtMs ? { ...row, ...row.last } : null;
}

/** AA:BB:CC:DD:EE:FF for RouterOS, or "" when the value is not a MAC. */
export function normalizeMac(value: string | null | undefined): string {
  const hex = (value || "").toLowerCase().replace(/[^a-f0-9]/g, "");
  if (hex.length !== 12) return "";
  return (hex.match(/.{2}/g) || []).join(":").toUpperCase();
}

/** First time a voucher is seen online, the calendar starts. Buying it does not. */
export function noteLiveVouchers(names: string[], now = Date.now(), routerIp?: string | null) {
  if (names.length === 0) return;
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  let changed = false;
  const loggedIn: Vch[] = [];
  const next = list<Vch>("vouchers").map((voucher) => {
    if (!wanted.has(voucher.code.toLowerCase()) || voucher.status === "Expired") return voucher;
    if (voucher.activatedAtMs) {
      if (now - (voucher.lastSeenMs ?? 0) < 3_600_000) return voucher;
      changed = true;
      return { ...voucher, lastSeenMs: now };
    }
    loggedIn.push(voucher);
    const pkg = findPackageByName(voucher.packageName);
    const seconds = pkg ? voucherSeconds(voucher, pkg) : 24 * 3600;
    changed = true;
    const calendar = voucherUsesCalendar(voucher);
    return {
      ...voucher,
      activatedAtMs: now,
      lastSeenMs: now,
      // The router it was first used on: the router report counts the sale there.
      ...(routerIp ? { firstRouterIp: routerIp } : {}),
      ...(calendar ? { expiresAtMs: now + seconds * 1000 } : {}),
      status: voucher.status === "Available" ? "Used" as const : voucher.status,
      usedAtMs: voucher.usedAtMs ?? now,
    };
  });
  if (changed) setState("vouchers", next, "server");
  if (loggedIn.length) logVoucherLogins(loggedIn, now, routerIp);
}

/** One line in the business's Activity, written by the server. */
export function logActivity(message: string, category: "Router" | "Voucher" | "User", routerIp?: string | null, now = Date.now()) {
  const timestamp = new Date(now).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: region().timezone });
  const entry = { id: `log-${now}-${crypto.randomBytes(3).toString("hex")}`, timestamp, category, message, by: "system", ...(routerIp ? { routerIp } : {}) };
  setState("activityLog", [entry, ...list<Record<string, unknown>>("activityLog")].slice(0, 3000), "server");
}

/** Activity log: "Voucher ABC123 logged in successfully" the first time each voucher gets online. */
function logVoucherLogins(vouchers: Vch[], now: number, routerIp?: string | null) {
  const routers = list<{ ip?: string; name?: string }>("routers");
  const router = routerIp ? routers.find((r) => r.ip === routerIp) : undefined;
  const where = router?.name ? ` on ${router.name}` : routerIp ? ` on ${routerIp}` : "";
  const timestamp = new Date(now).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: region().timezone });
  const entries = vouchers.map((v) => ({
    id: `log-${now}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp,
    category: "Voucher",
    message: `Voucher ${v.code} logged in successfully${where} (${v.packageName}).`,
    by: "system",
    ...(routerIp ? { routerIp } : {}),
  }));
  setState("activityLog", [...entries, ...list<Record<string, unknown>>("activityLog")].slice(0, 3000), "server");
}

export function updateVoucher(code: string, patch: Partial<Vch>) {
  const wanted = code.toLowerCase();
  const next = list<Vch>("vouchers").map((v) => (v.code.toLowerCase() === wanted ? { ...v, ...patch } : v));
  setState("vouchers", next, "server");
}

export function addVoucher(voucher: Vch) {
  setState("vouchers", [voucher, ...list<Vch>("vouchers")], "server");
}

export function randomCode(length = 8) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I to avoid misreading
  let out = "";
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export function uniqueCode(prefix = "", length = mobileMoneyCodeLength()) {
  for (let i = 0; i < 20; i += 1) {
    const code = prefix + randomCode(length);
    if (!findVoucher(code)) return code;
  }
  return prefix + randomCode(12);
}

/** The customer phone a business may see on a voucher: none for online purchases (those buyers' numbers
 *  are kept by the platform, super admin only); the number when the business or its agent typed it in. */
export function businessPhone(v: { saleType?: string | null; redeemerPhone?: string | null } | null | undefined): string | null {
  if (!v || v.saleType === "Online") return null;
  return v.redeemerPhone ?? null;
}
