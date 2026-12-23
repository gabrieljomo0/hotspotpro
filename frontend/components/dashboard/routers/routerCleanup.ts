// Per-router automatic clean-up: prune inactive users and wipe expired vouchers. The server does the
// clean-ups (backend/src/server/cleanup.ts); these count what one would remove now, by the same rules.

import type { ActiveUser } from "../data/dashboard-data";
import type { Voucher, VoucherBatch } from "../shared/types";

export type RouterCleanupSettings = {
  pruneEnabled: boolean;
  pruneAfterDays: number;
  vouchersEnabled: boolean;
  vouchersAfterDays: number;
  // Time of day (HH:MM, 24h) the automatic clean-up runs.
  runAt: string;
  lastRunMs: number | null;
};

export const DEFAULT_ROUTER_CLEANUP: RouterCleanupSettings = {
  pruneEnabled: false,
  pruneAfterDays: 7,
  vouchersEnabled: false,
  vouchersAfterDays: 7,
  runAt: "03:00",
  lastRunMs: null,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const ageDays = (ms: number, now: number) => (now - ms) / DAY_MS;

/**
 * Users to prune: they logged in once (the voucher's first login is at least `days` days ago) but have
 * not been online again since that first day, and are not online now. Vouchers never used are left
 * alone (nobody logged in), and so is anyone who came back after their first day.
 */
export function inactiveUsers(
  users: ActiveUser[],
  routerIp: string,
  days: number,
  now = Date.now(),
  vouchers: Voucher[] = [],
  batches: VoucherBatch[] = [],
  liveOnRouter: string[] = [],
): { code: string }[] {
  const live = new Set(liveOnRouter.map((u) => u.toLowerCase()));
  const lastSeen = new Map<string, number>();
  const onRouter = new Set<string>();
  for (const u of users) {
    const code = u.voucherUsername.toLowerCase();
    if (u.routerIp === routerIp) onRouter.add(code);
    if (u.lastSeenMs !== undefined) lastSeen.set(code, Math.max(lastSeen.get(code) ?? 0, u.lastSeenMs));
  }
  const batchRouters = new Map(batches.map((b) => [b.id, b.routerIps]));
  return vouchers
    .filter((v) => {
      const code = v.code.toLowerCase();
      const first = v.activatedAtMs ?? (v.status === "Used" ? v.usedAtMs : undefined);
      if (!first || live.has(code) || v.hold) return false;
      const mine = onRouter.has(code) || (v.batchId ? batchRouters.get(v.batchId)?.includes(routerIp) : false);
      if (!mine) return false;
      if (ageDays(first, now) < days) return false;
      const seen = Math.max(v.lastSeenMs ?? 0, lastSeen.get(code) ?? 0);
      if (!seen) return false; // not known when they were last online
      return seen - first <= DAY_MS; // never online again after the first day
    })
    .map((v) => ({ code: v.code }));
}

export function expiredVouchersFor(
  vouchers: Voucher[],
  batches: VoucherBatch[],
  routerIp: string,
  days: number,
  routerOfVoucher: (v: Voucher) => string | null,
  now = Date.now(),
) {
  const batchById = new Map(batches.map((b) => [b.id, b]));
  return vouchers.filter((v) => {
    if (v.status !== "Expired") return false;
    const batch = v.batchId ? batchById.get(v.batchId) : undefined;
    const onRouter = batch ? batch.routerIps.includes(routerIp) : routerOfVoucher(v) === routerIp;
    return onRouter && ageDays(Math.max(v.expiresAtMs ?? 0, v.usedAtMs ?? 0, v.generatedAtMs), now) >= days;
  });
}
