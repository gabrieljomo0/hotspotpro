// Starting values for new voucher codes, from the main hotspot settings (Settings -> Hotspot).

import type { HotspotPolicySettings, VoucherCodeFormat, VoucherLoginMethod } from "../shared/types";

/** Voucher codes are 5 to 8 characters long; 6 unless changed. 4 only where a password goes with them: alone, a code that short can be guessed. */
export const CODE_LENGTH_MIN = 5;
export const CODE_LENGTH_DEFAULT = 6;
export const CODE_LENGTH_MAX = 8;
export const CODE_LENGTHS = [5, 6, 7, 8];
export const codeLengthsFor = (login: VoucherLoginMethod) => (login === "credentials" ? [4, ...CODE_LENGTHS] : CODE_LENGTHS);

/** Code characters, in the order shown everywhere: numbers, then small letters, then capitals. */
export const CODE_FORMATS: { value: VoucherCodeFormat; label: string }[] = [
  { value: "numeric", label: "Numbers only (0-9)" },
  { value: "lowercase", label: "Small letters + numbers (a-z, 0-9)" },
  { value: "letters-lower", label: "Small letters only (a-z)" },
  { value: "uppercase", label: "Capital letters + numbers (A-Z, 0-9)" },
  { value: "letters-upper", label: "Capital letters only (A-Z)" },
  { value: "mixed", label: "Small + capital letters + numbers" },
];

/** A length the choices have: an older, shorter one becomes the shortest. */
export const codeLengthOf = (n: number | undefined, login: VoucherLoginMethod = "code") => Math.max(codeLengthsFor(login)[0], Math.min(CODE_LENGTH_MAX, Math.floor(Number(n) || CODE_LENGTH_DEFAULT)));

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

  return { codeLength: codeLengthOf(policy?.voucherCodeLength), codeFormat: format, prefix: (policy?.voucherCodePrefix ?? "").slice(0, 1) };
}
