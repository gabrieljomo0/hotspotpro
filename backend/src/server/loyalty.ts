// Loyalty: a customer earns by hours online, by vouchers used, or a percentage of what they pay. Counted here,
// per device (its Wi-Fi address), because a customer gets a new voucher code each time. With "rewards" on
// (New features), the login page knows the phone, shows how far it is and gives the free voucher by itself.

import { featuresFor } from "./features";
import { addVoucher, findPackageByName, findVoucher, list, logActivity, normalizeMac, priceOf, routerAllowsPackage, uniqueCode, updateVoucher, type Vch } from "./packages";
import { isFree } from "./saleRecords";
import { currentTenantId, getState, setState } from "./store";

export type EarnBy = "hours" | "vouchers" | "percent";
export type LoyaltySettings = {
  enabled: boolean; pointsPerHourOnline: number; pointsToVoucherThreshold: number; rewardPackageName: string;
  earnBy?: EarnBy;
  /** earnBy "vouchers": one free after this many. */
  vouchersNeeded?: number;
  /** earnBy "percent": this much of each voucher's price is saved up, until it covers the reward package. */
  percentBack?: number;
};
type Saved = { strategy?: "same" | "per-business"; all?: Partial<LoyaltySettings>; sites?: Record<string, Partial<LoyaltySettings>> };
/** Each way of earning has its own count, so changing the way never turns one into the other. */
export type LoyaltyRow = { points: number; vouchers?: number; credit?: number; at: number };

/** Longest gap between two reports that still counts as one stay online. */
const MAX_GAP_MS = 5 * 60_000;
const EVERY_MS = 60_000;
const seen = new Map<string, number>();
const lastSweep = new Map<string, number>();

export const rewardsOn = () => featuresFor(currentTenantId()).includes("rewards");

/** The rules for one router: its site's own when each site has its own, else everyone's. */
export function loyaltyFor(routerIp: string | null | undefined): LoyaltySettings & { earnBy: EarnBy } {
  const saved = (getState("loyaltySettings")?.value ?? {}) as Saved;
  const site = list<{ ip?: string; siteId?: string | null }>("routers").find((r) => r?.ip === routerIp)?.siteId;
  const own = saved.strategy === "per-business" && site ? saved.sites?.[site] : undefined;
  const rules = { enabled: false, pointsPerHourOnline: 5, pointsToVoucherThreshold: 100, rewardPackageName: "", vouchersNeeded: 10, percentBack: 10, ...(saved.all ?? {}), ...(own ?? {}) };
  return { ...rules, earnBy: rewardsOn() && (rules.earnBy === "vouchers" || rules.earnBy === "percent") ? rules.earnBy : "hours" };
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

const FIELD = { hours: "points", vouchers: "vouchers", percent: "credit" } as const;
const cents = (n: number) => Math.round(n * 10000) / 10000;

/** How far a customer is. goal 0 = no reward can be reached with these rules. */
export function loyaltyProgress(rules: ReturnType<typeof loyaltyFor>, row: LoyaltyRow | undefined) {
  const reward = rules.rewardPackageName ? findPackageByName(rules.rewardPackageName) : null;
  const goal = !reward ? 0 : rules.earnBy === "hours" ? Number(rules.pointsToVoucherThreshold) || 0 : rules.earnBy === "vouchers" ? Math.floor(Number(rules.vouchersNeeded) || 0) : priceOf(reward);
  return { have: row?.[FIELD[rules.earnBy]] ?? 0, goal: Math.max(0, goal), reward };
}

/** Takes one reward off what the customer has. False: not enough yet. */
export function spendReward(key: string, rules: ReturnType<typeof loyaltyFor>, now = Date.now()): boolean {
  const rows = loyaltyRows();
  const { have, goal } = loyaltyProgress(rules, rows[key]);
  if (!(goal > 0) || have < goal) return false;
  setState("loyaltyPoints", { ...rows, [key]: { ...rows[key], [FIELD[rules.earnBy]]: cents(have - goal), at: now } }, "server");
  return true;
}

/** What one phone saved up goes with its voucher to the customer's new phone. */
export function mergeLoyalty(from: string, to: string) {
  const a = loyaltyKey("", from), b = loyaltyKey("", to), rows = { ...loyaltyRows() };
  if (a === b || a.startsWith("v:") || b.startsWith("v:") || !rows[a]) return;
  const add = (f: "points" | "vouchers" | "credit") => cents((rows[a][f] ?? 0) + (rows[b]?.[f] ?? 0));
  rows[b] = { points: add("points"), vouchers: add("vouchers"), credit: add("credit"), at: Date.now() };
  delete rows[a];
  setState("loyaltyPoints", rows, "server");
}

/** A paid voucher is used on this phone: it counts once, for the first phone. */
export function countPurchase(code: string, mac: string | null | undefined, routerIp: string | null | undefined, now = Date.now()) {
  const rules = loyaltyFor(routerIp);
  if (!rules.enabled || rules.earnBy === "hours") return;
  const v = findVoucher(code);
  if (!v || v.loyaltyCounted || isFree(v as unknown as Record<string, unknown>)) return;
  const key = loyaltyKey(code, mac);
  if (key.startsWith("v:")) return; // which phone is not known yet
  const pkg = findPackageByName(v.packageName);
  const paid = v.soldPrice ?? (pkg ? priceOf(pkg) : 0);
  if (!(paid > 0)) return;
  const rows = loyaltyRows();
  const row = rows[key] ?? { points: 0, at: now };
  const next = rules.earnBy === "vouchers"
    ? { ...row, vouchers: (row.vouchers ?? 0) + 1, at: now }
    : { ...row, credit: cents((row.credit ?? 0) + (paid * Math.min(100, Math.max(0, Number(rules.percentBack) || 0))) / 100), at: now };
  setState("loyaltyPoints", { ...rows, [key]: next }, "server");
  updateVoucher(v.code, { loyaltyCounted: true });
}

/** The router reports these vouchers as online now. Adds up at most once a minute per router. */
export function earnLoyalty(routerIp: string, online: string[], now = Date.now()) {
  const rules = loyaltyFor(routerIp);
  if (!rules.enabled || (rules.earnBy === "hours" && !(rules.pointsPerHourOnline > 0))) return;
  const place = `${currentTenantId() ?? ""}|${routerIp}`;
  if (now - (lastSweep.get(place) ?? 0) < EVERY_MS) return;
  lastSweep.set(place, now);
  const active = list<{ voucherUsername?: string; macAddress?: string }>("activeUsers");
  const macOf = (code: string) => active.find((r) => String(r?.voucherUsername ?? "").toLowerCase() === code)?.macAddress;
  if (rules.earnBy !== "hours") {
    for (const code of new Set(online.map((c) => c.toLowerCase()))) countPurchase(code, macOf(code), routerIp, now);
    return;
  }
  const rows = { ...loyaltyRows() };
  let changed = false;
  for (const code of new Set(online.map((c) => c.toLowerCase()))) {
    if (!findVoucher(code)) continue;
    const mark = `${place}|${code}`;
    const since = seen.get(mark);
    seen.set(mark, now);
    if (!since || now - since > MAX_GAP_MS) continue;
    const key = loyaltyKey(code, macOf(code));
    rows[key] = { ...rows[key], points: cents((rows[key]?.points ?? 0) + ((now - since) / 3_600_000) * rules.pointsPerHourOnline), at: now };
    changed = true;
  }
  if (seen.size > 20_000) for (const [k, at] of seen) if (now - at > MAX_GAP_MS) seen.delete(k);
  if (changed) setState("loyaltyPoints", rows, "server");
}

/** A free voucher that is this phone's and was not started yet. */
const waitingReward = (mac: string, now: number) =>
  list<Vch>("vouchers").find((v) => v?.rewardMac === mac && !v.activatedAtMs && v.status !== "Expired" && !v.hold && !(v.expiresAtMs && v.expiresAtMs <= now) && !!findPackageByName(v.packageName));

export type RewardView = { packageName: string; earnBy: EarnBy; have: number; goal: number; ready: boolean };

/** For the login page: how far this phone is. Null: nothing to show. */
export function rewardFor(macRaw: string, routerIp: string, now = Date.now()): RewardView | null {
  const mac = normalizeMac(macRaw);
  const rules = loyaltyFor(routerIp);
  if (!mac || !rewardsOn() || !rules.enabled) return null;
  const { have, goal, reward } = loyaltyProgress(rules, loyaltyRows()[loyaltyKey("", mac)]);
  const waiting = waitingReward(mac, now);
  if (!waiting && (!reward || !(goal > 0) || !routerAllowsPackage(reward, routerIp))) return null;
  return { packageName: waiting?.packageName ?? reward!.name, earnBy: rules.earnBy, have: Math.floor(have * 100) / 100, goal, ready: !!waiting || have >= goal };
}

/** The customer takes their free voucher on the login page: the same one again until it is used. */
export function claimReward(macRaw: string, routerIp: string, now = Date.now()): string | null {
  const view = rewardFor(macRaw, routerIp, now);
  if (!view?.ready) return null;
  const mac = normalizeMac(macRaw);
  const waiting = waitingReward(mac, now);
  if (waiting) return waiting.code;
  if (!spendReward(loyaltyKey("", mac), loyaltyFor(routerIp), now)) return null;
  const code = uniqueCode();
  addVoucher({
    code, password: null, packageName: view.packageName, status: "Used", delivery: "Online", saleType: "Giveaway",
    usedByCustomerId: null, redeemerPhone: null, agentId: list<{ id: string; isDefault?: boolean }>("agents").find((a) => a?.isDefault)?.id ?? "", batchId: null, serverIssuedMs: now, usedAtMs: now, soldPrice: 0,
    generatedAt: new Date(now).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), generatedAtMs: now,
    boundMac: mac, rewardMac: mac,
  });
  logActivity(`Free ${view.packageName} voucher ${code} given to a returning customer on the login page.`, "Voucher", routerIp, now);
  return code;
}
