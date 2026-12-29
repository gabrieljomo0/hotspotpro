import type { Voucher } from "../shared/types";

/** A voucher that was used and has nothing left: its time ran out, or the system marked it expired. */
export function isUsedUp(voucher: Voucher, now = Date.now()): boolean {
  if (voucher.status === "Expired") return true;
  return voucher.status === "Used" && typeof voucher.expiresAtMs === "number" && voucher.expiresAtMs <= now;
}

/** A customer has used it, whether it still has time left or not. */
export function wasUsed(voucher: Voucher): boolean {
  return voucher.status === "Used" || (voucher.status === "Expired" && (voucher.activatedAtMs != null || voucher.usedAtMs != null));
}

/** Green: can be sold. Amber: used, still has time or data. Red: finished, it no longer works. */
export const VOUCHER_COLOR = { available: "#16a34a", used: "#d97706", finished: "#dc2626" };

export function voucherState(voucher: Voucher): { label: string; color: string } {
  if (voucher.addedTo) return { label: `Used, added to ${voucher.addedTo}`, color: VOUCHER_COLOR.used };
  if (voucher.hold && voucher.status !== "Expired") return { label: voucher.hold === "paused" ? "Paused" : "Blocked", color: VOUCHER_COLOR.finished };
  if (voucher.status === "Available") return { label: "Available", color: VOUCHER_COLOR.available };
  if (voucher.soldByHandMs && !voucher.activatedAtMs && voucher.status === "Used") return { label: "Sold, not used yet", color: VOUCHER_COLOR.used };
  if (!isUsedUp(voucher)) return { label: "Used", color: VOUCHER_COLOR.used };
  return { label: wasUsed(voucher) ? "Used up" : "Expired", color: VOUCHER_COLOR.finished };
}
