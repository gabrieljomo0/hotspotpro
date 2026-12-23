// Automatic clean-up, done here so it also happens when nobody has a dashboard open:
//   - each router's own clean-up (Router -> Clean-up), once a day at its time
//   - the voucher clean-up policy (Settings), for every router or one router's own rule
// The past sales of removed vouchers are kept (store.ts), and pruned customers go to the Trash for 7 days.

import { list, logActivity, type Vch } from "./packages";
import { localMinutes, region } from "./region";
import { getState, setState } from "./store";

type Row = Record<string, unknown>;
type RouterRow = Row & { ip?: string; name?: string; liveUsers?: string[] };
type Batch = { id?: string; routerIps?: string[] };
type AgentRow = { id?: string; routerIp?: string | null };
export type RouterCleanup = { pruneEnabled: boolean; pruneAfterDays: number; vouchersEnabled: boolean; vouchersAfterDays: number; runAt: string; lastRunMs: number | null };
type Policy = { enabled?: boolean; clearAfterDays?: number };

const DAY_MS = 86_400_000;
const DEFAULTS: RouterCleanup = { pruneEnabled: false, pruneAfterDays: 7, vouchersEnabled: false, vouchersAfterDays: 7, runAt: "03:00", lastRunMs: null };
const obj = (key: string) => {
  const v = getState(key)?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
};
const days = (v: unknown, fallback: number) => (Number(v) >= 1 ? Number(v) : fallback);

export function cleanupFor(routerIp: string): RouterCleanup {
  const main = Number(obj("hotspotPolicySettings").pruneInactiveUsersAfterDays) || DEFAULTS.pruneAfterDays;
  return { ...DEFAULTS, pruneAfterDays: main, ...((obj("routerCleanup")[routerIp] ?? {}) as Partial<RouterCleanup>) };
}

/** Today's time for it has passed (the business's own clock) and it has not run since. */
export function isDue(s: RouterCleanup, now: number, timezone: string): boolean {
  if (!s.pruneEnabled && !s.vouchersEnabled) return false;
  const [h, m] = String(s.runAt).split(":").map(Number);
  const at = (Number.isFinite(h) ? h : 3) * 60 + (Number.isFinite(m) ? m : 0);
  const passed = localMinutes(now, timezone) - at;
  return passed >= 0 && (!s.lastRunMs || s.lastRunMs < now - (passed + 1) * 60_000);
}

/** When a voucher stopped being usable (or was last used, for one that ended without a date). */
const endedAt = (v: Vch) => Math.max(v.expiresAtMs ?? 0, v.usedAtMs ?? 0, v.generatedAtMs ?? 0);

/** Which routers a voucher belongs to: its batch's, else its agent's, else where it was first used. */
function routersOf() {
  const batches = new Map(list<Batch>("voucherBatches").map((b) => [b?.id, b?.routerIps ?? []]));
  const agents = new Map(list<AgentRow>("agents").map((a) => [a?.id, a?.routerIp]));
  return (v: Vch): string[] => {
    const own = v.batchId ? batches.get(v.batchId) : undefined;
    if (own?.length) return own;
    const ip = agents.get(v.agentId) ?? v.firstRouterIp;
    return ip ? [ip] : [];
  };
}

/**
 * Customers who came once and never again: first login at least `after` days ago, and never seen online
 * after that first day. Only when it is known when they were last online (lastSeenMs), so a regular
 * customer who is just offline at that moment is never taken for one.
 */
export function inactiveCustomers(routerIp: string, after: number, now: number): Vch[] {
  const live = new Set(list<RouterRow>("routers").flatMap((r) => (Array.isArray(r?.liveUsers) ? r.liveUsers : [])).map((u) => String(u).toLowerCase()));
  const of = routersOf();
  return list<Vch>("vouchers").filter((v) => {
    if (!v?.code || !v.activatedAtMs || !v.lastSeenMs || v.hold) return false;
    if (live.has(v.code.toLowerCase()) || !(of(v).includes(routerIp) || v.firstRouterIp === routerIp)) return false;
    return now - v.activatedAtMs >= after * DAY_MS && v.lastSeenMs - v.activatedAtMs <= DAY_MS;
  });
}

function drop(codes: Set<string>) {
  setState("vouchers", list<Vch>("vouchers").filter((v) => !codes.has(String(v?.code).toLowerCase())), "server");
}

export function cleanRouter(routerIp: string, now = Date.now()): { users: number; vouchers: number } {
  const s = cleanupFor(routerIp);
  const out = { users: 0, vouchers: 0 };
  if (s.vouchersEnabled) {
    const of = routersOf();
    const gone = list<Vch>("vouchers").filter((v) => v?.status === "Expired" && !v.hold && of(v).includes(routerIp) && now - endedAt(v) >= days(s.vouchersAfterDays, 7) * DAY_MS);
    out.vouchers = gone.length;
    if (gone.length) drop(new Set(gone.map((v) => v.code.toLowerCase())));
  }
  if (s.pruneEnabled) {
    const gone = inactiveCustomers(routerIp, days(s.pruneAfterDays, 7), now);
    out.users = gone.length;
    if (gone.length) {
      const codes = new Set(gone.map((v) => v.code.toLowerCase()));
      // Trash first, then the live list, so a voucher is never lost in between.
      setState("voucherTrash", [{ id: `vt-${now}-prune-${routerIp}`, kind: "vouchers", label: `${gone.length} inactive user${gone.length === 1 ? "" : "s"} (pruned)`, trashedAtMs: now, vouchers: gone }, ...list<Row>("voucherTrash")], "server");
      drop(codes);
      const active = list<Row>("activeUsers");
      const kept = active.filter((r) => !codes.has(String(r?.voucherUsername ?? "").toLowerCase()));
      if (kept.length !== active.length) setState("activeUsers", kept, "server");
    }
  }
  const all = obj("routerCleanup");
  setState("routerCleanup", { ...all, [routerIp]: { ...cleanupFor(routerIp), ...((all[routerIp] ?? {}) as Row), lastRunMs: now } }, "server");
  if (out.users + out.vouchers > 0) {
    const name = list<RouterRow>("routers").find((r) => r?.ip === routerIp)?.name ?? routerIp;
    logActivity(`Clean-up on "${String(name).split(" (")[0]}": removed ${out.users} inactive user(s) and ${out.vouchers} expired voucher(s).`, "Router", routerIp);
  }
  return out;
}

/** The voucher clean-up policy: used-up and expired vouchers older than the days set. Returns how many went. */
export function cleanVouchers(now = Date.now()): number {
  const saved = obj("voucherCleanup") as { all?: Policy; routers?: Record<string, Policy> };
  const all: Policy = saved.all ?? { enabled: false, clearAfterDays: 90 };
  if (!all.enabled && !Object.values(saved.routers ?? {}).some((p) => p?.enabled)) return 0;
  const of = routersOf();
  const gone = list<Vch>("vouchers").filter((v) => {
    if (!v?.code || v.hold || (v.status !== "Used" && v.status !== "Expired")) return false;
    // Never one a customer can still use (time left, or data only).
    if (v.status === "Used" && !(v.expiresAtMs && v.expiresAtMs <= now)) return false;
    const own = of(v).map((ip) => saved.routers?.[ip]).find(Boolean);
    const policy = own ?? all;
    return policy.enabled === true && now - endedAt(v) >= days(policy.clearAfterDays, 90) * DAY_MS;
  });
  if (!gone.length) return 0;
  drop(new Set(gone.map((v) => v.code.toLowerCase())));
  logActivity(`Cleared ${gone.length} used or expired voucher(s) (voucher clean-up).`, "Voucher", null, now);
  return gone.length;
}

/** Everything that is due for the current business. */
export function runDueCleanups(now = Date.now()) {
  const timezone = region().timezone;
  for (const r of list<RouterRow>("routers")) if (r?.ip && isDue(cleanupFor(r.ip), now, timezone)) cleanRouter(r.ip, now);
  cleanVouchers(now);
}
