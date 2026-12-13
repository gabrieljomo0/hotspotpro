// A package's length is saved as one number + unit (durationValue / durationUnit),
// which everything else reads. The form shows it as days, time, or days + time.

import type { PackageDurationUnit } from "../shared/types";

export type ValidityMode = "days" | "time" | "both";

const UNIT_MINUTES: Record<PackageDurationUnit, number> = { Minutes: 1, Hours: 60, Days: 1440, Weeks: 10080, Months: 43200 };

export type DurationParts = { mode: ValidityMode; days: number; hours: number; minutes: number };

export function splitDuration(value: number, unit: PackageDurationUnit): DurationParts {
  const total = Math.max(0, Math.round((value || 0) * (UNIT_MINUTES[unit] ?? 1440)));
  const days = Math.floor(total / 1440);
  const rest = total % 1440;
  const hours = Math.floor(rest / 60);
  const minutes = rest % 60;
  const mode: ValidityMode = rest === 0 ? "days" : days === 0 ? "time" : "both";
  return { mode, days, hours, minutes };
}

/** Back to one number + unit. Returns null when the length is zero. */
export function joinDuration(p: DurationParts): { durationValue: number; durationUnit: PackageDurationUnit } | null {
  const days = p.mode === "time" ? 0 : Math.max(0, Math.floor(p.days || 0));
  const hours = p.mode === "days" ? 0 : Math.max(0, Math.floor(p.hours || 0));
  const minutes = p.mode === "days" ? 0 : Math.max(0, Math.floor(p.minutes || 0));
  const total = days * 1440 + hours * 60 + minutes;
  if (total <= 0) return null;
  if (total % 1440 === 0) return { durationValue: total / 1440, durationUnit: "Days" };
  if (total % 60 === 0) return { durationValue: total / 60, durationUnit: "Hours" };
  return { durationValue: total, durationUnit: "Minutes" };
}

function part(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "2 Days 3 Hours", "1 Hour 30 Minutes"; plain "3 Days" / "5 Hours" stay as they were. */
export function durationLabel(value: number, unit: PackageDurationUnit): string {
  const { days, hours, minutes } = splitDuration(value, unit);
  const mixed = [days, hours, minutes].filter((n) => n > 0).length > 1;
  if (!mixed) return `${value} ${unit}`;
  return [days > 0 && part(days, "Day"), hours > 0 && part(hours, "Hour"), minutes > 0 && part(minutes, "Minute")].filter(Boolean).join(" ");
}
