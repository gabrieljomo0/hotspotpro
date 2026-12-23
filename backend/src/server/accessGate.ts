// Whether a business may keep its captive portal open.
//
// A new business gets a free trial. After that, online access has to be renewed.
// There is a short grace period, then the router locks the portal: no new logins,
// and customers already online are signed out. The same deadline is planted on the
// router, so unplugging it from this server does not leave the portal free forever.
//
// On the flat fee every router has its own date: only the router that is not paid locks (its login page, its
// vouchers and its settings), and the rest of the account goes on. The share of sales is one bill for the whole
// business, so there all routers have the same date.

import { noteRouters } from "./routerSubs";
import { sameRouterIdentity } from "./packages";
import { coverage, extendRouters, flatFloor, planOf, platformOwned, routerDates, sharePeriod, MONTH } from "./pricing";
import { currentTenantId, getState, getTenant, platformSettings, updateTenant, withTenant, type TenantRecord } from "./store";

/** Free period when no "free months" are set. */
export { TRIAL_DAYS } from "./pricing";
/** After the trial or paid days run out, 7 more days to renew; then the portal is deactivated. */
export const GRACE_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

export type AccessDecision = {
  locked: boolean;
  mode: "trial" | "paid" | "grace" | "locked" | "free";
  untilMs: number;
  graceEndsMs: number;
  reason: string;
  /** Free because the super admin gave this business free access. */
  given?: true;
  /** Flat fee: every router with its own date. */
  routers?: RouterAccess[];
  /** Flat fee, and no router to pay for yet. */
  noRouters?: true;
};
export type RouterAccess = { id: string; ip: string; name: string; mode: "trial" | "paid" | "grace" | "locked"; locked: boolean; untilMs: number; graceEndsMs: number };

/** The flat fee: each router by itself, and the business as a whole (locked only when every router is). */
function flatDecision(tenant: TenantRecord, now: number): AccessDecision {
  // A router must be written down the first time it is seen, or its days of grace would never end.
  noteRouters(tenant.id, now);
  tenant = getTenant(tenant.id) ?? tenant;
  const cover = coverage(tenant, now);
  const routers = routerDates(tenant, now).map(({ row, sub, untilMs }): RouterAccess => {
    const graceEndsMs = untilMs + GRACE_DAYS * DAY;
    const mode = now <= untilMs ? (cover.trial && untilMs === cover.untilMs ? "trial" : "paid") : now <= graceEndsMs ? "grace" : "locked";
    return { id: sub.id, ip: row.ip ?? "", name: String(row.name ?? row.ip ?? "").split(" (")[0], mode, locked: mode === "locked", untilMs, graceEndsMs };
  });
  if (routers.length === 0) {
    const untilMs = flatFloor(tenant, now), trial = cover.trial && now <= cover.untilMs;
    return { locked: false, mode: trial ? "trial" : "paid", untilMs, graceEndsMs: untilMs + GRACE_DAYS * DAY, reason: "Each router is paid for on its own.", routers, noRouters: true };
  }
  const open = routers.filter((r) => !r.locked).sort((a, b) => a.untilMs - b.untilMs);
  const next = open[0] ?? [...routers].sort((a, b) => b.untilMs - a.untilMs)[0];
  const off = routers.length - open.length;
  const reason = off === routers.length
    ? "No router is paid for. The captive portal is locked until one is renewed."
    : off ? `${off} of ${routers.length} routers locked: not paid.` : next.mode === "grace" ? `“${next.name}” is overdue and locks on ${new Date(next.graceEndsMs).toISOString().slice(0, 10)}.` : "Online access is paid.";
  return { locked: next.locked, mode: next.mode, untilMs: next.untilMs, graceEndsMs: next.graceEndsMs, reason, routers };
}

export function accessDecision(now = Date.now()): AccessDecision {
  const tenant = getTenant(currentTenantId() ?? "");
  if (!tenant || tenant.status === "suspended") {
    return {
      locked: true,
      mode: "locked",
      untilMs: 0,
      graceEndsMs: 0,
      reason: "This business is suspended.",
    };
  }
  // Free access given by the super admin, whatever everyone else pays.
  if (tenant.freeAccess) {
    return { locked: false, mode: "free", given: true, untilMs: now + 365 * DAY, graceEndsMs: now + 372 * DAY, reason: "Free access: there is no subscription to pay." };
  }
  // Free for everyone (Super admin → Website → Charge businesses is off): nothing locks for not paying.
  const charging = platformSettings().charging;
  if (!charging?.on) {
    return { locked: false, mode: "free", untilMs: now + 365 * DAY, graceEndsMs: now + 372 * DAY, reason: "HotspotPro is free for now." };
  }
  if (platformOwned(tenant)) {
    return { locked: false, mode: "free", untilMs: now + 365 * DAY, graceEndsMs: now + 372 * DAY, reason: "The platform's own business does not pay itself." };
  }
  if (planOf(tenant) === "flat") return flatDecision(tenant, now);
  // Free period or paid time (the "free months" set under Super admin → Website; 30 days a month).
  const cover = coverage(tenant, now);
  const trial = cover.trial;
  let until = cover.untilMs;
  if (now > until) {
    // Share of sales: paid after each 30 days. The month that is running is open; an unpaid one gets the grace days.
    const period = sharePeriod(tenant, now);
    if (!period.overdue) return { locked: false, mode: "paid", untilMs: period.endMs, graceEndsMs: period.endMs + GRACE_DAYS * DAY, reason: "Your next bill is worked out from your sales." };
    until = period.endMs;
  }
  const graceEnds = until + GRACE_DAYS * DAY + (now <= cover.untilMs ? MONTH : 0);
  if (now <= until) {
    return {
      locked: false,
      mode: trial ? "trial" : "paid",
      untilMs: until,
      graceEndsMs: graceEnds,
      reason: trial ? `Trial until ${new Date(until).toISOString().slice(0, 10)}.` : "Online access is paid.",
    };
  }
  if (now <= graceEnds) {
    return {
      locked: false,
      mode: "grace",
      untilMs: until,
      graceEndsMs: graceEnds,
      reason: `Payment is overdue. The portal locks on ${new Date(graceEnds).toISOString().slice(0, 10)} if it is not renewed.`,
    };
  }
  return {
    locked: true,
    mode: "locked",
    untilMs: until,
    graceEndsMs: graceEnds,
    reason: "Online access is not paid. The captive portal is locked until it is renewed.",
  };
}

/** Add paid time (on the flat fee: to every router). A locked business starts again from today; time already paid is kept. */
export function extendAccess(months: number, now = Date.now()): AccessDecision {
  const id = currentTenantId();
  if (!id) throw new Error("No business is selected.");
  const count = Math.min(36, Math.max(1, Math.round(months)));
  if (planOf(getTenant(id)!) === "flat") {
    extendRouters(id, count, {}, now);
    return accessDecision(now);
  }
  const current = accessDecision(now);
  const base = current.locked ? now : Math.max(now, coverage(getTenant(id)!, now).untilMs);
  updateTenant(id, { accessUntilMs: base + count * 30 * DAY });
  return accessDecision(now);
}

/**
 * Is this router locked because it is not paid? Without a router (or one we do not know): only when the whole
 * business is. A cloud gateway is not paid for, so it goes with the business too.
 */
export function routerLocked(routerIp: string | null | undefined, decision = accessDecision()) {
  if (decision.locked || !decision.routers || !routerIp) return decision.locked;
  const routers = decision.routers;
  return (routers.find((r) => r.ip === routerIp) ?? routers.find((r) => sameRouterIdentity(r.ip, routerIp)))?.locked ?? false;
}

/** Said to anyone who tries to use a router that is not paid. */
export const ROUTER_UNPAID = "This router's subscription has ended. Pay for it under Payments → Subscription to use it again.";

/** For public portal requests. A request with no business is never treated as locked. */
export function portalDeactivated(routerIp?: string | null) {
  return !!currentTenantId() && routerLocked(routerIp);
}

/**
 * New vouchers that could only be used on routers that are not paid are not saved. A voucher for several routers
 * is kept while at least one of them is paid: it does not work on the others.
 */
export function dropUnpaidVouchers<T extends Record<string, unknown>>(incoming: T[], stored: unknown): T[] {
  const access = currentTenantId() ? accessDecision() : null;
  if (!access || (!access.locked && !access.routers?.some((r) => r.locked))) return incoming;
  const old = new Set((Array.isArray(stored) ? (stored as T[]) : []).map((v) => String(v?.code ?? "").toLowerCase()));
  const rows = (key: string) => (Array.isArray(getState(key)?.value) ? (getState(key)!.value as { id?: string; name?: string; routerIps?: string[]; applyToAllSites?: boolean }[]) : []);
  const batches = new Map(rows("voucherBatches").map((b) => [b?.id, b])), packages = new Map(rows("packages").map((p) => [p?.name, p]));
  return incoming.filter((v) => {
    if (!v || old.has(String(v.code ?? "").toLowerCase())) return true;
    const pkg = packages.get(String(v.packageName ?? ""));
    const ips = batches.get(String(v.batchId ?? ""))?.routerIps ?? (pkg?.applyToAllSites ? [] : pkg?.routerIps) ?? [];
    return ips.length ? ips.some((ip) => !routerLocked(ip, access)) : !access.locked;
  });
}

/** Settings of a router that is not paid stay as they are (it can still be removed). */
export function keepUnpaidRouters(before: unknown, next: unknown): unknown {
  const access = currentTenantId() ? accessDecision() : null;
  if (!access?.routers?.some((r) => r.locked) || !Array.isArray(before) || !Array.isArray(next)) return next;
  const old = new Map((before as { ip?: string }[]).filter(Boolean).map((r) => [r.ip, r]));
  return (next as { ip?: string }[]).map((r) => (r?.ip && old.has(r.ip) && routerLocked(r.ip, access) ? old.get(r.ip) : r));
}

/** Super admin: set the exact deadline (ms). */
export function setAccessUntil(tenantId: string, untilMs: number) {
  const tenant = getTenant(tenantId);
  if (tenant && planOf(tenant) === "flat") {
    // Flat fee: the date counts for every router.
    noteRouters(tenantId);
    const subs = (getTenant(tenantId)?.routerSubs ?? []).map((s) => ({ ...s, sinceMs: Math.min(s.sinceMs, untilMs), untilMs }));
    return updateTenant(tenantId, { accessUntilMs: untilMs, routerSubs: subs });
  }
  return updateTenant(tenantId, { accessUntilMs: untilMs });
}

/** Super admin: give free days on top of what is there (on the flat fee: to every router). */
export function giveDays(tenantId: string, days: number, now = Date.now()) {
  const tenant = getTenant(tenantId);
  if (!tenant) return;
  if (planOf(tenant) === "flat" && routerDates(tenant, now).length > 0) return void extendRouters(tenantId, (days * DAY) / MONTH, { gift: true }, now);
  const decision = withTenant(tenantId, () => accessDecision(now));
  // While it is free the date shown is far away; the free days go on top of the real one.
  const until = decision.mode === "free" ? coverage(tenant, now).untilMs : decision.untilMs;
  updateTenant(tenantId, { accessUntilMs: Math.max(now, until) + days * DAY });
}
