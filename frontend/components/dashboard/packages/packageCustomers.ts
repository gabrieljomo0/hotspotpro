import type { Voucher } from "../shared/types";

/** Customers on a package now: vouchers someone signed in with that have not ended. */
export function customersPerPackage(vouchers: Voucher[], now = Date.now()): Map<string, number> {
  const out = new Map<string, number>();
  for (const v of vouchers) {
    if (v.status !== "Used" || (v.expiresAtMs && v.expiresAtMs <= now)) continue;
    out.set(v.packageName, (out.get(v.packageName) ?? 0) + 1);
  }
  return out;
}

/** "Daily", or "Daily (2)" when that name is taken: vouchers find their package by its name. */
export function freePackageName(name: string, taken: { name: string }[]): string {
  const used = new Set(taken.map((p) => p.name.trim().toLowerCase()));
  const base = name.trim();
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n += 1) if (!used.has(`${base} (${n})`.toLowerCase())) return `${base} (${n})`;
}
