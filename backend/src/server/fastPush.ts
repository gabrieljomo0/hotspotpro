// Fast push: get site changes onto the router in ~2s without a heavy check-in every 2s.
//
// The full check-in (hotspotpro-control) is ~70 KB of RouterOS and runs every CHECKIN_INTERVAL.
// A tiny router scheduler (hotspotpro-ping) asks /api/provision/<token>/pending every 2s instead; the
// answer is one byte. "1" makes the router run the check-in straight away.

import { noteLiveVouchers } from "./packages";
import { recordPresence } from "./presence";
import { getState, hasQueuedJobs, nextQuickJob, noteQuickLane, noteVoucherPresence, setState, usesQuickLane } from "./store";

// Site data whose change should reach the router at once. Not "routers": every check-in updates it.
// "portalPush" changes when a customer taps Connect on the site portal: one immediate run; while that
// login waits, the check-in itself already runs every 3s.
const WATCHED = ["packages", "vouchers", "deletedPackages", "portalPush", "pppoeCustomers", "ipBindings"];

// token -> content version the router last received. In memory: after a restart the first answer is
// "0" until the next normal check-in, which is at most CHECKIN_INTERVAL away.
const served = new Map<string, number>();

function contentVersion(): number {
  let v = 0;
  for (const key of WATCHED) v = Math.max(v, getState(key)?.seq ?? 0);
  return v;
}

/** Call when a check-in script was built for this router (inside its business). */
export function markServed(token: string) {
  served.set(token, contentVersion());
}

// The ping and the check-in name at most 40 customers (they travel in the address). A busier router posts all the
// names at its check-in (everybodyLine); until the next one, those are added to the 40.
const NAMED = 40;
const everybody = new Map<string, { users: string[]; at: number }>();

/** The check-in line: all the names, when there are more than fit in the address. */
export function everybodyLine(origin: string, token: string, tls: string): string {
  return `:do { :if ([:len [/ip hotspot active find]] > ${NAMED}) do={ :local hpAll ""; :foreach i in=[/ip hotspot active find] do={ :if ([:len $hpAll] < 30000) do={ :do { :set hpAll ($hpAll . "," . [/ip hotspot active get $i user]) } on-error={ } } }; /tool fetch url="${origin}/api/provision/${token}/users" http-method=post http-header-field="Content-Type: text/plain" http-data=$hpAll keep-result=no${tls} } } on-error={ }`;
}

/** The whole list as the router posted it. */
export function noteEverybody(token: string, users: string[], now = Date.now()) {
  if (everybody.size > 20_000) everybody.clear();
  everybody.set(token, { users, at: now });
  noteActiveUsers(token, users.length, [...users].sort());
}

/** The names a router gave, with the ones that did not fit. */
export function allNames(token: string, named: string[], clients: number | null, now = Date.now()): string[] {
  if (named.length < NAMED || clients === null || clients <= named.length) { everybody.delete(token); return named; }
  let known = everybody.get(token);
  if (!known) {
    // We have just started again: who was on before, until the router posts its list.
    const rows = getState("routers")?.value;
    const row = Array.isArray(rows) ? (rows as Record<string, unknown>[]).find((r) => r && r.provisioningToken === token) : null;
    known = { users: Array.isArray(row?.liveUsers) ? (row.liveUsers as string[]) : [], at: now };
    everybody.set(token, known);
  }
  return now - known.at > 45_000 ? named : [...new Set([...named, ...known.users])];
}

/**
 * Who is online right now, sent with every 2s ping so Active Users on the dashboard keeps up.
 * Saved only when it changed: every save is copied to Supabase, so writing every 2s would be wasteful.
 * New users start their voucher clock, as on a full check-in.
 */
export function noteActiveUsers(token: string, clients: number, users: string[], away: string[] | null = null) {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return;
  const rows = value as Record<string, unknown>[];
  const row = rows.find((r) => r && r.provisioningToken === token);
  if (!row) return;
  // Sorted: the full check-in keeps the router's order, the ping sends them sorted.
  const before = Array.isArray(row.liveUsers) ? [...(row.liveUsers as string[])].sort() : [];
  const beforeAway = Array.isArray(row.awayUsers) ? [...(row.awayUsers as string[])].sort() : [];
  const nextAway = away ?? beforeAway.filter((u) => users.includes(u));
  const sameUsers = row.clients === clients && before.length === users.length && before.every((u, i) => u === users[i]);
  const sameAway = beforeAway.length === nextAway.length && beforeAway.every((u, i) => u === nextAway[i]);
  // Each voucher's on/off history: online and connected (not "away").
  if (typeof row.ip === "string") noteVoucherPresence(row.ip, users.filter((u) => !nextAway.includes(u)));
  if (sameUsers && sameAway) return;
  if (users.some((u) => !before.includes(u))) noteLiveVouchers(users, Date.now(), typeof row.ip === "string" ? row.ip : null);
  setState(
    "routers",
    rows.map((r) => (r === row ? { ...r, clients, liveUsers: users, awayUsers: nextAway } : r)),
    "router",
    true,
  );
  if (!sameAway && typeof row.ip === "string") applyAway(row.ip, nextAway);
  // Per-voucher online history (green/red bar): logged in and not off Wi-Fi.
  if (typeof row.ip === "string") {
    const awaySet = new Set(nextAway.map((u) => u.toLowerCase()));
    recordPresence(row.ip, users.filter((u) => !awaySet.has(u.toLowerCase())));
  }
}

/** Is this voucher's device off Wi-Fi on that router right now (session still open)? */
export function isAway(routerIp: string, username: string): boolean {
  const value = getState("routers")?.value;
  if (!Array.isArray(value)) return false;
  const row = (value as Record<string, unknown>[]).find((r) => r && r.ip === routerIp);
  const away = row && Array.isArray(row.awayUsers) ? (row.awayUsers as string[]) : [];
  return away.some((u) => u.toLowerCase() === username.toLowerCase());
}

/** Active Users: "Offline" while the device is off Wi-Fi, "Active" again as soon as it is back. */
function applyAway(routerIp: string, away: string[]) {
  const value = getState("activeUsers")?.value;
  if (!Array.isArray(value)) return;
  const gone = new Set(away.map((u) => u.toLowerCase()));
  let changed = false;
  const next = (value as Record<string, unknown>[]).map((r) => {
    if (!r || r.routerIp !== routerIp) return r;
    const status = gone.has(String(r.voucherUsername ?? "").toLowerCase()) ? "Offline" : "Active";
    if (r.status === status) return r;
    changed = true;
    return { ...r, status, ...(status === "Active" ? { lastSeenMs: Date.now() } : {}) };
  });
  if (changed) setState("activeUsers", next, "server");
}

/** Should this router run its check-in now? (inside its business) */
export function needsCheckIn(token: string): boolean {
  if (!usesQuickLane(token) && hasQueuedJobs(token)) return true;
  const seen = served.get(token);
  return seen !== undefined && contentVersion() > seen;
}

/**
 * What the router's ping gets back. "2<id>": run this command now (only for routers whose ping knows the
 * quick lane); "1": run the full check-in now; "0": nothing new.
 */
export function pingAnswer(token: string, quick: boolean): string {
  if (quick) {
    noteQuickLane(token);
    const job = nextQuickJob(token);
    if (job === "busy") return "0";
    if (job) return `2${job.id}`;
  }
  return needsCheckIn(token) ? "1" : "0";
}
