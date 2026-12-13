// Starting values for new voucher codes, from the main hotspot settings (Settings -> Hotspot).

import type { HotspotPolicySettings, VoucherCodeFormat } from "../shared/types";

/** Voucher codes are 4 to 8 characters long. */
export const CODE_LENGTH_MIN = 4;
export const CODE_LENGTH_MAX = 8;
export const CODE_LENGTHS = [4, 5, 6, 7, 8];

/** Code characters, in the order shown everywhere: numbers, then small letters, then capitals. */
export const CODE_FORMATS: { value: VoucherCodeFormat; label: string }[] = [
  { value: "numeric", label: "Numbers only (0-9)" },
  { value: "lowercase", label: "Small letters + numbers (a-z, 0-9)" },
  { value: "letters-lower", label: "Small letters only (a-z)" },
  { value: "uppercase", label: "Capital letters + numbers (A-Z, 0-9)" },
  { value: "letters-upper", label: "Capital letters only (A-Z)" },
  { value: "mixed", label: "Small + capital letters + numbers" },
];

export function codeDefaults(policy: Partial<HotspotPolicySettings> | null | undefined): {
  codeLength: number;
  codeFormat: VoucherCodeFormat;
  prefix: string;
} {
  const format: VoucherCodeFormat =
    policy?.printedVoucherDefaultFormat === "Numeric (0-9)"
      ? "numeric"
      : policy?.printedVoucherDefaultFormat === "Letters (A-Z)"
        ? "letters-upper"
        : "lowercase"; // small letters + numbers

  const length = Math.max(CODE_LENGTH_MIN, Math.min(CODE_LENGTH_MAX, Math.floor(Number(policy?.printedVoucherDefaultLength) || 6)));
  return { codeLength: length, codeFormat: format, prefix: (policy?.voucherCodePrefix ?? "").slice(0, 1) };
}
