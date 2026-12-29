// A new voucher typed on a phone whose voucher is still running. The router does not take a second sign-in from a
// phone that is already online, so the new code used to do nothing and stayed "Available". Now its time and data go on
// top of the voucher in use, and the new one is spent: a sale of its own, marked as added to the first.

import { onlineCodes } from "./letIn";
import { countPurchase } from "./loyalty";
import {
  deviceRule, findPackageByName, findVoucher, list, logActivity, normalizeMac, packageBytes, packageIsOff, packageSeconds, updateVoucher, voucherAllowedOnRouter, voucherBytes,
  voucherCountFrom, voucherLimitBy, voucherSeconds, type Pkg, type Vch,
} from "./packages";
import { pourIn, voucherLeft } from "./runningOut";

/** The voucher that holds the time and data now: itself, or the one it was added to. */
export const holderOf = (v: Vch | null): Vch | null => (v?.addedTo ? findVoucher(v.addedTo) : v);

const rowsOf = (mac: string) => list<{ voucherUsername?: string; macAddress?: string }>("activeUsers").filter((r) => r?.voucherUsername && normalizeMac(r.macAddress) === mac);
/** Is this one of the phones on the voucher? */
export const isPhoneOf = (v: Vch, mac: string) => !!mac && (normalizeMac(v.boundMac) === mac || rowsOf(mac).some((r) => r.voucherUsername!.toLowerCase() === v.code.toLowerCase()));

/** The voucher this phone is using, with something left: by the code its "You're connected" page has, else by the phone itself. */
export function runningOn(input: { mac: string; code?: string }, routerIp: string | null, not: string, now = Date.now()): { v: Vch; online: boolean } | null {
  const good = (v: Vch | null) => {
    if (!v?.activatedAtMs || v.addedTo || v.hold || v.code.toLowerCase() === not.toLowerCase() || !voucherAllowedOnRouter(v.batchId, v.packageName, routerIp)) return false;
    const pkg = findPackageByName(v.packageName);
    return !!pkg && !packageIsOff(pkg) && !voucherLeft(v, pkg, now).finished;
  };
  const live = onlineCodes();
  const onLine = (v: Vch) => live.has(v.code.toLowerCase());
  const named = input.code ? holderOf(findVoucher(input.code)) : null;
  if (named && good(named)) return { v: named, online: onLine(named) };
  if (!input.mac) return null;
  const rows = new Set(rowsOf(input.mac).map((r) => r.voucherUsername!.toLowerCase()));
  const mine = list<Vch>("vouchers").filter((v) => v?.code && (rows.has(v.code.toLowerCase()) || normalizeMac(v.boundMac) === input.mac) && good(v));
  const best = mine.sort((a, b) => Number(onLine(b)) - Number(onLine(a)) || (b.activatedAtMs ?? 0) - (a.activatedAtMs ?? 0))[0];
  return best ? { v: best, online: onLine(best) } : null;
}

/** Only the same kind of internet can be added up: the same limits, speed and number of phones. */
const kindOf = (v: Vch, pkg: Pkg) => {
  const by = voucherLimitBy(v), rule = deviceRule(pkg, v.devices);
  return JSON.stringify([by, by === "data" ? "" : voucherCountFrom(v), by === "days" ? "" : voucherBytes(v, pkg) === null, pkg.downloadMbps, pkg.uploadMbps, by === "days" ? 0 : pkg.slowAfterMbps || 0, rule.mode, rule.devices]);
};
export const canJoin = (fresh: Vch, into: Vch) => {
  const a = findPackageByName(fresh.packageName), b = findPackageByName(into.packageName);
  return !!a && !!b && kindOf(fresh, a) === kindOf(into, b);
};

/** Put a voucher nobody has used yet on top of the running one. `online`: the router is told; else the sign-in that follows does it. */
export function joinVouchers(fresh: Vch, into: Vch, x: { mac: string; routerIp: string | null; online: boolean; phone?: string }, now = Date.now()): boolean {
  const pkg = findPackageByName(fresh.packageName);
  if (!pkg || fresh.activatedAtMs || fresh.addedTo || fresh.hold || fresh.status === "Expired" || !canJoin(fresh, into)) return false;
  const bytes = voucherBytes(fresh, pkg);
  if (!pourIn(into.code, pkg, now, false, { seconds: voucherSeconds(fresh, pkg), bytes, letIn: x.online, from: fresh.code })) return false;
  updateVoucher(fresh.code, {
    status: "Expired", addedTo: into.code, usedAtMs: fresh.soldByHandMs || fresh.saleType === "Online" ? fresh.usedAtMs ?? now : now,
    ...(x.routerIp ? { firstRouterIp: x.routerIp } : {}), ...(x.phone ? { redeemerPhone: x.phone } : {}), ...(fresh.autoRenew ? { autoRenew: undefined } : {}),
  });
  if (fresh.autoRenew && !into.autoRenew) updateVoucher(into.code, { autoRenew: fresh.autoRenew });
  countPurchase(fresh.code, x.mac || into.boundMac, x.routerIp, now);
  logActivity(`Voucher ${fresh.code} (${fresh.packageName}) was entered on a phone that still had time or data, and added to voucher ${into.code}.`, "Voucher", x.routerIp, now);
  return true;
}

/** What the total is made of, for the customer: the first package and each one added. Null when nothing was added, or it was renewed or changed since. */
export function partsOf(v: Vch, pkg: Pkg): { name: string | null; seconds: number | null; bytes: number | null; at: number | null }[] | null {
  const changes = v.changes ?? [];
  if (!changes.length || changes.some((c) => c.kind === "renew" || c.kind === "package")) return null;
  const by = voucherLimitBy(v), own = by === "days" ? null : packageBytes(pkg);
  const row = (name: string | null, seconds: number | undefined, bytes: number | null | undefined, at: number | null) => ({ name, seconds: by === "data" ? null : seconds || null, bytes: own === null ? null : bytes || null, at });
  const had = changes[0];
  return [
    row(pkg.name, packageSeconds(pkg), own, v.activatedAtMs ?? null),
    ...(had.hadSeconds || had.hadBytes ? [row(null, had.hadSeconds, had.hadBytes, null)] : []),
    ...changes.map((c) => row(c.packageName ?? null, c.seconds, c.bytes, c.at)),
  ];
}
