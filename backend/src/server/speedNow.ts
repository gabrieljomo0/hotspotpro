// The speed a voucher may use right now, to put next to the speed that was measured.

import { findPackageByName, slowSpeed, voucherBytes, type Vch } from "./packages";
import { usedBytes } from "./radius";

/** In Mbps, 0 = no limit. `slowed`: its data is used up and its package goes on slower. */
export function limitOf(voucher: { code: string; packageName?: string; bytesUsed?: number }): { down: number; up: number; slowed: boolean } | null {
  const pkg = voucher.packageName ? findPackageByName(voucher.packageName) : null;
  if (!pkg) return null;
  const slow = slowSpeed(voucher as Vch, pkg);
  const cap = slow ? voucherBytes(voucher as Vch, pkg) : null;
  // The same few leftovers as at sign-in (radius.ts).
  if (slow && cap !== null && cap - Math.max(usedBytes(voucher.code), voucher.bytesUsed ?? 0) < 1_000_000) return { ...slow, slowed: true };
  return { down: pkg.downloadMbps ?? 5, up: pkg.uploadMbps ?? 5, slowed: false };
}
