// Loyalty points: a customer earns points for every hour online. Counted here from what the routers
// report as online, per device (its Wi-Fi address), because a customer gets a new voucher code each time.

import { findVoucher, list } from "./packages";
import { currentTenantId, getState, setState } from "./store";

export type LoyaltySettings = { enabled: boolean; pointsPerHourOnline: number; pointsToVoucherThreshold: number; rewardPackageName: string };
type Saved = { strategy?: "same" | "per-business"; all?: Partial<LoyaltySettings>; sites?: Record<string, Partial<LoyaltySettings>> };
export type LoyaltyRow = { points: number; at: number };

/** Longest gap between two reports that still counts as one stay online. */
const MAX_GAP_MS = 5 * 60_000;
const EVERY_MS = 60_000;
const seen = new Map<string, number>();
const lastSweep = new Map<string, number>();

/** The rules for one router: its site's own when each site has its own, else everyone's. */
export function loyaltyFor(routerIp: string | null | undefined): LoyaltySettings {
  const saved = (getState("loyaltySettings")?.value ?? {}) as Saved;
  const site = list<{ ip?: string; siteId?: string | null }>("routers").find((r) => r?.ip === routerIp)?.siteId;
  const own = saved.strategy === "per-business" && site ? saved.sites?.[site] : undefined;
  return { enabled: false, pointsPerHourOnline: 5, pointsToVoucherThreshold: 100, rewardPackageName: "", ...(saved.all ?? {}), ...(own ?? {}) };
}

/** Who earns: the device when its address is known, else the voucher. */
export function loyaltyKey(code: string, mac?: string | null): string {
  const hex = String(mac || findVoucher(code)?.boundMac || "").toLowerCase().replace(/[^a-f0-9]/g, "");
  return hex.length === 12 ? hex : `v:${code.toLowerCase()}`;
}

export function loyaltyRows(): Record<string, LoyaltyRow> {
  const v = getState("loyaltyPoints")?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, LoyaltyRow>) : {};
}

/** The router reports these vouchers as online now. Adds up at most once a minute per router. */
export function earnLoyalty(routerIp: string, online: string[], now = Date.now()) {
  const rules = loyaltyFor(routerIp);
  if (!rules.enabled || !(rules.pointsPerHourOnline > 0)) return;
  const place = `${currentTenantId() ?? ""}|${routerIp}`;
  if (now - (lastSweep.get(place) ?? 0) < EVERY_MS) return;
  lastSweep.set(place, now);
  const active = list<{ voucherUsername?: string; macAddress?: string }>("activeUsers");
  const rows = { ...loyaltyRows() };
  let changed = false;
  for (const code of new Set(online.map((c) => c.toLowerCase()))) {
    if (!findVoucher(code)) continue;
    const mark = `${place}|${code}`;
    const since = seen.get(mark);
    seen.set(mark, now);
    if (!since || now - since > MAX_GAP_MS) continue;
    const key = loyaltyKey(code, active.find((r) => String(r?.voucherUsername ?? "").toLowerCase() === code)?.macAddress);
    rows[key] = { points: Math.round(((rows[key]?.points ?? 0) + ((now - since) / 3_600_000) * rules.pointsPerHourOnline) * 10000) / 10000, at: now };
    changed = true;
  }
  if (seen.size > 20_000) for (const [k, at] of seen) if (now - at > MAX_GAP_MS) seen.delete(k);
  if (changed) setState("loyaltyPoints", rows, "server");
}
