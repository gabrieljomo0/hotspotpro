// Package pruning defaults, shared by the package form and the voucher page.

import type { PackageDurationUnit } from "../shared/types";

const UNIT_DAYS: Record<PackageDurationUnit, number> = { Minutes: 1 / 1440, Hours: 1 / 24, Days: 1, Weeks: 7, Months: 30 };

/** The package's own length in whole days (at least 1): the default prune period. */
export function defaultPruneDays(pkg: { durationValue?: number; durationUnit?: PackageDurationUnit } | null | undefined): number {
  if (!pkg) return 1;
  return Math.max(1, Math.ceil((pkg.durationValue || 1) * (UNIT_DAYS[pkg.durationUnit ?? "Days"] ?? 1)));
}
