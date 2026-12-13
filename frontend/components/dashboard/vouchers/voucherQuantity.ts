import type { Package } from "../shared/types";
/** Default batch size when the quantity field is left empty or invalid. */
export const VOUCHER_BATCH_DEFAULT = 60;
/** Hard cap per generate batch. */
export const VOUCHER_BATCH_MAX = 500;

/** Allow the input to be cleared while typing. */
export function parseVoucherQuantityInput(raw: string): number | "" {
  if (raw.trim() === "") return "";
  const n = Number(raw);
  if (!Number.isFinite(n)) return "";
  return Math.trunc(n);
}

/** Resolve for submit: empty → default 60, then clamp 1…500. */
export function resolveVoucherQuantity(value: number | ""): number {
  if (value === "" || !Number.isFinite(value) || value < 1) return VOUCHER_BATCH_DEFAULT;
  return Math.min(VOUCHER_BATCH_MAX, Math.max(1, Math.trunc(value)));
}

/** Most free (no-price) vouchers that can be made in one batch. */
export const FREE_VOUCHER_MAX = 5;

/** A package with no price (0 or empty) makes free vouchers. */
export function isFreePackage(pkg: Package | undefined) {
  return !!pkg && !(Number(String(pkg.price).replace(/[^0-9.]/g, "")) > 0);
}

/** Free vouchers are capped at FREE_VOUCHER_MAX per batch. */
export function capFreeQuantity(quantity: number, free: boolean) {
  return free ? Math.min(FREE_VOUCHER_MAX, quantity) : quantity;
}

/** A free trial package can make this many vouchers in total (all batches together). */
export const FREE_TRIAL_TOTAL_MAX = 5;

/** How many more vouchers a free trial package may still make; null when the package is not a free trial. */
export function freeTrialRemaining(pkg: Package | undefined, vouchers: { packageName: string }[]): number | null {
  if (!pkg?.freeTrial) return null;
  const made = vouchers.filter((v) => v.packageName === pkg.name).length;
  return Math.max(0, FREE_TRIAL_TOTAL_MAX - made);
}
