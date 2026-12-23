// One time: take back the free year that old start-up code gave to every business past its date (27 Nov to
// 23 Dec 2026). Those businesses get the normal free months again once charging starts. Businesses that paid,
// or were given time by the super admin, are left alone, and so is any case that cannot be told apart.

import { addAudit, listAudit, listTenants, platformSettings, setPlatformSettings, updateTenant, type TenantRecord } from "./store";

const DAY = 86400000;
const YEAR = 365 * DAY;
const FIRST = Date.parse("2026-11-26T00:00:00Z");
const LAST = Date.parse("2026-12-25T00:00:00Z");
const AUDIT_LIMIT = 5000;

export function resetFreeYears(now = Date.now()): number {
  if (platformSettings().freeYearsReset) return 0;
  const audit = listAudit(AUDIT_LIMIT);
  const oldest = audit.length < AUDIT_LIMIT ? 0 : Date.parse(audit[audit.length - 1].at);
  const access = audit.filter((e) => e.type === "access");
  let count = 0;
  for (const t of listTenants()) {
    const until = t.accessUntilMs;
    if (typeof until !== "number") continue;
    const given = until - YEAR; // the server start that gave it
    if (given < FIRST || given > Math.min(now, LAST)) continue;
    if (given < (Date.parse(t.createdAt) || 0) + 17 * DAY) continue; // the old code only touched older businesses
    if (((t as TenantRecord & { billing?: { payments?: unknown[] } }).billing?.payments ?? []).length > 0) continue;
    if (oldest > given) continue; // the log no longer goes back far enough to be sure
    if (access.some((e) => e.tenantId === t.id)) continue;
    // Months recorded by hand are logged without the business: they end a whole number of 30 days later.
    if (access.some((e) => { const over = (until - Date.parse(e.at)) % (30 * DAY); return until > Date.parse(e.at) && Math.min(over, 30 * DAY - over) < 60000; })) continue;
    updateTenant(t.id, { accessUntilMs: undefined });
    addAudit({ type: "access", text: `Took back the free year "${t.name}" got by accident (it ran to ${new Date(until).toISOString().slice(0, 10)}). It gets the normal free months when charging starts.`, tenantId: t.id });
    count += 1;
  }
  setPlatformSettings({ freeYearsReset: { at: new Date(now).toISOString(), count } });
  console.log(`[billing] accidental free years taken back: ${count}`);
  return count;
}
