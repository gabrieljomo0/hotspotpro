// Whether a business may keep its captive portal open.
//
// A new business gets a free trial. After that, online access has to be renewed.
// There is a short grace period, then the router locks the portal: no new logins,
// and customers already online are signed out. The same deadline is planted on the
// router, so unplugging it from this server does not leave the portal free forever.

import { coverage, planOf, platformOwned, pricing, sharePeriod, MONTH } from "./pricing";
import { currentTenantId, getTenant, platformSettings, updateTenant } from "./store";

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
};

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
  // Free for everyone (Super admin → Website → Charge businesses is off): nothing locks for not paying.
  const charging = platformSettings().charging;
  if (!charging?.on) {
    return { locked: false, mode: "free", untilMs: now + 365 * DAY, graceEndsMs: now + 372 * DAY, reason: "HotspotPro is free for now." };
  }
  if (platformOwned(tenant)) {
    return { locked: false, mode: "free", untilMs: now + 365 * DAY, graceEndsMs: now + 372 * DAY, reason: "The platform's own business does not pay itself." };
  }
  // Free period or paid time (the "free months" set under Super admin → Website; 30 days a month).
  const cover = coverage(tenant, now);
  const trial = cover.trial;
  const share = planOf(tenant) === "percent";
  let until = cover.untilMs;
  if (share && now > until) {
    // Share of sales: paid after each 30 days. The month that is running is open; an unpaid one gets the grace days.
    const period = sharePeriod(tenant, now);
    if (!period.overdue) return { locked: false, mode: "paid", untilMs: period.endMs, graceEndsMs: period.endMs + GRACE_DAYS * DAY, reason: "Your next bill is worked out from your sales." };
    until = period.endMs;
  } else if (!share && tenant.billPlan !== "flat") {
    // The share of sales was switched off: the first flat payment is due from that day, not from before it.
    until = Math.max(until, pricing().percentOffAt ?? 0);
  }
  const graceEnds = until + GRACE_DAYS * DAY + (share && now <= cover.untilMs ? MONTH : 0);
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

/** Add paid time. A locked business starts again from today; time already paid is kept. */
export function extendAccess(months: number, now = Date.now()): AccessDecision {
  const id = currentTenantId();
  if (!id) throw new Error("No business is selected.");
  const count = Math.min(36, Math.max(1, Math.round(months)));
  const current = accessDecision(now);
  const base = current.locked ? now : Math.max(now, coverage(getTenant(id)!, now).untilMs);
  updateTenant(id, { accessUntilMs: base + count * 30 * DAY });
  return accessDecision(now);
}

/**
 * For public portal requests: is this business deactivated? Only when a business is known for the
 * request (a request with no business is never treated as locked).
 */
export function portalDeactivated(now = Date.now()) {
  return !!currentTenantId() && accessDecision(now).locked;
}

/** Super admin: set the exact deadline (ms). */
export function setAccessUntil(tenantId: string, untilMs: number) {
  return updateTenant(tenantId, { accessUntilMs: untilMs });
}
