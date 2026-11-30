// Starting values for new voucher codes, from the main hotspot settings (Settings -> Hotspot).

import type { HotspotPolicySettings, VoucherCodeFormat } from "../shared/types";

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
        : "uppercase";
  const length = Math.max(4, Math.min(12, Math.floor(Number(policy?.printedVoucherDefaultLength) || 6)));
  return { codeLength: length, codeFormat: format, prefix: (policy?.voucherCodePrefix ?? "").slice(0, 1) };
}
