import type { VoucherName } from "../shared/types";

/** The name a printed voucher can carry, in the order shown everywhere. */
export const VOUCHER_NAMES: { id: VoucherName; label: string }[] = [
  { id: "router", label: "Router name" },
  { id: "site", label: "Site name" },
  { id: "business", label: "Business name" },
  { id: "own", label: "Custom name" },
  { id: "none", label: "No name" },
];
