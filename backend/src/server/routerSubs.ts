// The flat fee is paid for each router on its own: every router has its own "paid until", so one that is not
// paid locks by itself and the others keep working.
//
// A router is known by its setup token, then by the serial number of the board (removed and added again it is
// still the same subscription), and by its address only while it has neither. What the whole business is covered
// for (the free period, or a date set by the super admin) counts for every router as well.

import crypto from "node:crypto";
import { getTenant, platformSettings, tenantData, updateTenant, type TenantRecord } from "./store";

const DAY = 86400000;
export type RouterSub = {
  id: string;
  token?: string;
  ip?: string;
  serial?: string;
  /** First seen. A new router gets the days of grace from here. */
  sinceMs: number;
  untilMs?: number;
  /** What a month cost at the last payment. */
  price?: number;
  /** Left out by the owner when they paid for others: never charged automatically. */
  noAuto?: true;
};
export type PayRouter = { ip?: string; name?: string; vendor?: string; provisioningToken?: string; hardwareSerial?: string };

/** The routers a business pays for. Cloud gateways are ours, unless there is nothing else. */
export function payRouters(tenantId: string): PayRouter[] {
  const rows = tenantData(tenantId)?.state.routers?.value;
  const all = Array.isArray(rows) ? (rows as PayRouter[]).filter((r) => r && r.ip) : [];
  const physical = all.filter((r) => r.vendor !== "Cloud");
  return physical.length ? physical : all.slice(0, 1);
}

/** Every router next to its subscription. Nothing is saved here. */
export function pairRouters(tenant: TenantRecord, now = Date.now()): { pairs: { row: PayRouter; sub: RouterSub }[]; subs: RouterSub[] } {
  let subs = [...(tenant.routerSubs ?? [])];
  const taken = new Set<string>();
  const pairs = payRouters(tenant.id).map((row) => {
    const { provisioningToken: token, hardwareSerial: serial, ip } = row;
    const free = subs.filter((s) => !taken.has(s.id));
    const byToken = token ? free.find((s) => s.token === token) : undefined;
    const bySerial = serial ? free.find((s) => s.serial === serial && s !== byToken) : undefined;
    let sub = byToken ?? bySerial ?? free.find((s) => s.ip === ip && !s.token && !s.serial);
    if (byToken && bySerial) {
      // The same board, removed and added again: its first subscription goes on.
      sub = { ...bySerial, ...(Math.max(bySerial.untilMs ?? 0, byToken.untilMs ?? 0) ? { untilMs: Math.max(bySerial.untilMs ?? 0, byToken.untilMs ?? 0) } : {}), price: byToken.price ?? bySerial.price };
      subs = subs.filter((s) => s !== byToken);
    }
    const next: RouterSub = { ...(sub ?? { id: crypto.randomBytes(5).toString("hex"), sinceMs: now }), ip, ...(token ? { token } : {}), ...(serial ? { serial } : {}) };
    subs = subs.some((s) => s.id === next.id) ? subs.map((s) => (s.id === next.id ? next : s)) : [...subs, next];
    taken.add(next.id);
    return { row, sub: next };
  });
  return { pairs, subs };
}

/** Write down new routers (and new addresses or serial numbers of known ones). */
export function noteRouters(tenantId: string | null, now = Date.now()) {
  const tenant = tenantId ? getTenant(tenantId) : null;
  if (!tenant || !platformSettings().charging?.on) return;
  const { subs } = pairRouters(tenant, now);
  // Removed routers are remembered for two years, so adding one again does not start a new one.
  const keep = subs.filter((s) => Math.max(s.sinceMs, s.untilMs ?? 0) > now - 730 * DAY || payRouters(tenant.id).some((r) => r.ip === s.ip));
  if (JSON.stringify(keep) !== JSON.stringify(tenant.routerSubs ?? [])) updateTenant(tenant.id, { routerSubs: keep });
}
