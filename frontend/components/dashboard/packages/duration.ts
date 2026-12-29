// A package's length is saved as one number + unit (durationValue / durationUnit),
// which everything else reads. The form shows it as days, time, or days + time,
// where "time" is one number in hours or in minutes.

import type { PackageDurationUnit } from "../shared/types";

export type ValidityMode = "days" | "time" | "both";
export type TimeUnit = "Hours" | "Minutes";

const UNIT_MINUTES: Record<PackageDurationUnit, number> = { Minutes: 1, Hours: 60, Days: 1440, Weeks: 10080, Months: 43200 };

export type DurationParts = { mode: ValidityMode; days: number; time: number; timeUnit: TimeUnit };

export function splitDuration(value: number, unit: PackageDurationUnit): DurationParts {
  const total = Math.max(0, Math.round((value || 0) * (UNIT_MINUTES[unit] ?? 1440)));
  const days = Math.floor(total / 1440);
  const rest = total % 1440;
  const timeUnit: TimeUnit = rest % 60 === 0 ? "Hours" : "Minutes";
  const time = timeUnit === "Hours" ? rest / 60 : rest;
  const mode: ValidityMode = rest === 0 ? "days" : days === 0 ? "time" : "both";
  return { mode, days, time, timeUnit };
}

/** Back to one number + unit. Returns null when the length is zero. */
export function joinDuration(p: DurationParts): { durationValue: number; durationUnit: PackageDurationUnit } | null {
  const days = p.mode === "time" ? 0 : Math.max(0, Math.floor(p.days || 0));
  const time = p.mode === "days" ? 0 : Math.max(0, Math.floor(p.time || 0));
  const total = days * 1440 + time * (p.timeUnit === "Hours" ? 60 : 1);
  if (total <= 0) return null;
  if (total % 1440 === 0) return { durationValue: total / 1440, durationUnit: "Days" };
  if (total % 60 === 0) return { durationValue: total / 60, durationUnit: "Hours" };
  return { durationValue: total, durationUnit: "Minutes" };
}

function part(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "2 Days 3 Hours", "1 Day 30 Minutes"; plain "3 Days" / "5 Hours" stay as they were. */
export function durationLabel(value: number, unit: PackageDurationUnit): string {
  const { days, time, timeUnit } = splitDuration(value, unit);
  if (days === 0 || time === 0) return value === 1 ? `1 ${unit.replace(/s$/, "")}` : `${value} ${unit}`;
  return `${part(days, "Day")} ${part(time, timeUnit === "Hours" ? "Hour" : "Minute")}`;
}

/** What ends a package: its time, its data, or whichever comes first. Time only means unlimited data, whatever amount is still saved on it. */
export function endsBy(pkg: { limitBy?: "days" | "data" | "both"; fupValue: number | null }): "days" | "data" | "both" {
  const by = pkg.limitBy ?? "both";
  return by === "both" && !pkg.fupValue ? "days" : by;
}

/** Time and data of a package, each by itself, for printed sheets: "1 Day" and "1 GB". */
export function packageGives(pkg: Parameters<typeof packageLimitText>[0]): { time: string; data: string } {
  return {
    time: endsBy(pkg) === "data" ? "Unlimited" : durationLabel(pkg.durationValue, pkg.durationUnit),
    data: endsBy(pkg) !== "days" && pkg.fupValue ? `${pkg.fupValue} ${pkg.fupUnit}${endsBy(pkg) === "both" && pkg.slowAfterMbps ? ", then slower" : ""}` : "Unlimited",
  };
}

/** What a package gives, in a few words: "1 Day", "5 GB", "1 Day or 5 GB". Data-only packages show the data, not a time. */
export function packageLimitText(pkg: {
  durationValue: number;
  durationUnit: PackageDurationUnit;
  limitBy?: "days" | "data" | "both";
  fupValue: number | null;
  fupUnit: string;
  slowAfterMbps?: number;
}): string {
  const time = durationLabel(pkg.durationValue, pkg.durationUnit);
  const data = pkg.fupValue ? `${pkg.fupValue} ${pkg.fupUnit}` : "Unlimited data";
  const by = endsBy(pkg);
  if (by === "data") return data;
  if (by === "both" && pkg.fupValue && pkg.slowAfterMbps) return `${time}, slower after ${data}`;
  if (by === "both" && pkg.fupValue) return `${time} or ${data}`;
  return time;
}
