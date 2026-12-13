import type { Voucher } from "../shared/types";

/** A voucher that was used and has nothing left: its time ran out, or the system marked it expired. */
export function isUsedUp(voucher: Voucher, now = Date.now()): boolean {
  if (voucher.status === "Expired") return true;
  return voucher.status === "Used" && typeof voucher.expiresAtMs === "number" && voucher.expiresAtMs <= now;
}
