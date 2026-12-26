// The "which sales count?" filter on the All Agents tab: a day, a month, a
// date range or a preset (today, this week …), optionally narrowed to a time
// of day (for example 08:00–12:00 on every day in the period).
//
// Plain logic — no React, no storage — so every combination can be tested.
// Dates and times are the admin's LOCAL time, because that is how they think
// about "today" and "the morning shift".

import { isPaidSale, saleAmount } from "@/components/dashboard/shared/sale";
import type { Voucher } from "../../shared/types";
import { saleTimeMs } from "../agentLedger";
import { revenueDayStart, revenueMonthStart, revenueWeekStart, revenueYearStart, startOfRevenueDate, weekOfMonth } from "../../shared/revenueDay";

export type PeriodKind =
  | "today"
  | "yesterday"
  | "week"
  | "last-week"
  | "month"
  | "last-month"
  | "year"
  | "last-year"
  | "all"
  | "day"
  | "month-pick"
  | "week-pick"
  | "year-pick"
  | "range";

export type RevenuePeriod = {
  kind: PeriodKind;
  // "YYYY-MM-DD" (used by "day", and as the date inside the week / year for "week-pick" / "year-pick")
  day: string;
  // "YYYY-MM" (used by "month-pick")
  month: string;
  // "YYYY-MM-DD" (used by "range")
  from: string;
  to: string;
  // "HH:MM" — empty means no limit on that side.
  timeFrom: string;
  timeTo: string;
};

export const PERIOD_OPTIONS: Array<{ kind: PeriodKind; label: string }> = [
  { kind: "today", label: "Today" },
  { kind: "yesterday", label: "Yesterday" },
  { kind: "week", label: "This week" },
  { kind: "last-week", label: "Last week" },
  { kind: "month", label: "This month" },
  { kind: "last-month", label: "Last month" },
  { kind: "year", label: "This year" },
  { kind: "last-year", label: "Last year" },
  { kind: "all", label: "All time" },
  { kind: "day", label: "A specific day" },
  { kind: "month-pick", label: "A specific month" },
  { kind: "range", label: "Date range" },
];

export function defaultPeriod(): RevenuePeriod {
  return { kind: "today", day: "", month: "", from: "", to: "", timeFrom: "", timeTo: "" };
}



/** The period in a page's address, and back (null when the address has none). */
export function periodQuery(period: RevenuePeriod): Record<string, string> {
  return Object.fromEntries(Object.entries(period).filter(([, value]) => value));
}
export function periodFromQuery(q: { get(name: string): string | null }): RevenuePeriod | null {
  const kind = q.get("kind") as PeriodKind | null;
  if (!kind || ![...PERIOD_OPTIONS.map((o) => o.kind), "week-pick", "year-pick"].includes(kind)) return null;
  const period = { ...defaultPeriod(), kind };
  for (const name of ["day", "month", "from", "to", "timeFrom", "timeTo"] as const) period[name] = q.get(name) ?? "";
  return periodError(period) ? null : period;
}

function parseDay(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  const date = new Date(y, m - 1, d);
  // Reject 2026-02-31 style dates that JS silently rolls over.
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date.getTime();
}

function parseMonth(value: string): { start: number; end: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (m < 1 || m > 12) return null;
  return { start: new Date(y, m - 1, 1).getTime(), end: new Date(y, m, 1).getTime() };
}

// "08:30" → minutes since midnight, or null.
function parseTime(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

// What's wrong with the chosen filter, if anything. Shown to the admin and
// the totals read as zero until it is fixed.
export function periodError(period: RevenuePeriod): string | null {
  if ((period.kind === "day" || period.kind === "week-pick" || period.kind === "year-pick") && parseDay(period.day) === null) return "Pick a day.";
  if (period.kind === "month-pick" && parseMonth(period.month) === null) return "Pick a month.";
  if (period.kind === "range") {
    const from = parseDay(period.from);
    const to = parseDay(period.to);
    if (from === null || to === null) return "Pick both a start and an end date.";
    if (to < from) return "The end date is before the start date.";
  }
  if (period.timeFrom && parseTime(period.timeFrom) === null) return "Enter the start time as hours and minutes.";
  if (period.timeTo && parseTime(period.timeTo) === null) return "Enter the end time as hours and minutes.";
  return null;
}

// [startMs, endMs) — null on a side means no limit. null overall = invalid.
export function periodWindow(
  period: RevenuePeriod,
  now: Date = new Date(),
): { startMs: number | null; endMs: number | null } | null {
  if (periodError(period)) return null;
  // Days run from the revenue day start (Revenue Settings; 12 AM by default) to the same time next day.
  const today = revenueDayStart(now);
  const tomorrow = revenueDayStart(now, -1);
  const at = (ms: number) => startOfRevenueDate(new Date(ms));

  switch (period.kind) {
    case "today":
      return { startMs: today, endMs: tomorrow };
    case "yesterday":
      return { startMs: revenueDayStart(now, 1), endMs: today };
    case "week":
      return { startMs: revenueWeekStart(now), endMs: tomorrow };
    case "last-week": {
      // The week before this one; weeks start on the day set in Revenue Settings.
      const thisWeek = revenueWeekStart(now);
      const d = new Date(thisWeek);
      return { startMs: startOfRevenueDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7)), endMs: thisWeek };
    }
    case "month":
      return { startMs: revenueMonthStart(now), endMs: revenueMonthStart(now, -1) };
    case "last-month":
      return { startMs: revenueMonthStart(now, 1), endMs: revenueMonthStart(now) };
    case "year": {
      const start = revenueYearStart(now);
      return { startMs: start, endMs: startOfRevenueDate(new Date(new Date(start).getFullYear() + 1, 0, 1)) };
    }
    case "last-year": {
      const start = revenueYearStart(now);
      return { startMs: startOfRevenueDate(new Date(new Date(start).getFullYear() - 1, 0, 1)), endMs: start };
    }
    case "all":
      return { startMs: null, endMs: null };
    case "day": {
      const start = parseDay(period.day)!;
      return { startMs: at(start), endMs: at(new Date(new Date(start).getFullYear(), new Date(start).getMonth(), new Date(start).getDate() + 1).getTime()) };
    }
    case "month-pick": {
      const range = parseMonth(period.month)!;
      return { startMs: at(range.start), endMs: at(range.end) };
    }
    case "week-pick": {
      // The business week (Revenue Settings) that the picked day falls in.
      const start = revenueWeekStart(new Date(at(parseDay(period.day)!)));
      const d = new Date(start);
      return { startMs: start, endMs: startOfRevenueDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) };
    }
    case "year-pick": {
      const y = new Date(parseDay(period.day)!).getFullYear();
      return { startMs: at(new Date(y, 0, 1).getTime()), endMs: at(new Date(y + 1, 0, 1).getTime()) };
    }
    case "range": {
      const start = parseDay(period.from)!;
      const last = new Date(parseDay(period.to)!);
      return { startMs: at(start), endMs: at(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).getTime()) };
    }
  }
}

// Does a sale made at `ms` belong in the period (date window AND time of day)?
export function inPeriod(ms: number, period: RevenuePeriod, now: Date = new Date()): boolean {
  const window = periodWindow(period, now);
  if (!window) return false;
  if (window.startMs !== null && ms < window.startMs) return false;
  if (window.endMs !== null && ms >= window.endMs) return false;

  const from = period.timeFrom ? parseTime(period.timeFrom) : null;
  const to = period.timeTo ? parseTime(period.timeTo) : null;
  if (from === null && to === null) return true;

  const when = new Date(ms);
  const minute = when.getHours() * 60 + when.getMinutes();
  const lower = from ?? 0;
  const upper = to ?? 23 * 60 + 59;
  // A start later than the end means an overnight window, e.g. 22:00–02:00.
  return lower <= upper ? minute >= lower && minute <= upper : minute >= lower || minute <= upper;
}

export type PeriodSales = { count: number; value: number };

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

// What an agent sold in the period: vouchers that have been used, at the
// package price, dated by when they were sold.
export function salesInPeriod(
  held: Voucher[],
  priceByPackage: Record<string, number>,
  period: RevenuePeriod,
  now: Date = new Date(),
): PeriodSales {
  const sold = held.filter((voucher) => isPaidSale(voucher) && inPeriod(saleTimeMs(voucher), period, now));
  return { count: sold.length, value: round2(sold.reduce((sum, v) => sum + saleAmount(v, priceByPackage), 0)) };
}

function dayLabel(ms: number) {
  return new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

// A short phrase for headings, e.g. "Today", "14 Mar 2026, 08:00–12:00".
export function periodLabel(period: RevenuePeriod): string {
  let base: string;
  switch (period.kind) {
    case "today":
      base = "Today";
      break;
    case "yesterday":
      base = "Yesterday";
      break;
    case "week":
      base = "This week";
      break;
    case "last-week":
      base = "Last week";
      break;
    case "month":
      base = "This month";
      break;
    case "last-month":
      base = "Last month";
      break;
    case "year":
      base = "This year";
      break;
    case "last-year":
      base = "Last year";
      break;
    case "all":
      base = "All time";
      break;
    case "day": {
      const start = parseDay(period.day);
      base = start === null ? "Pick a day" : dayLabel(start);
      break;
    }
    case "month-pick": {
      const range = parseMonth(period.month);
      base = range
        ? new Date(range.start).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
        : "Pick a month";
      break;
    }
    case "week-pick": {
      const w = periodWindow(period);
      base = w && w.startMs !== null && w.endMs !== null ? `${weekOfMonth(w.startMs).label} (${dayLabel(w.startMs)} – ${dayLabel(w.endMs - 86400000)})` : "Pick a week";
      break;
    }
    case "year-pick": {
      const start = parseDay(period.day);
      base = start === null ? "Pick a year" : String(new Date(start).getFullYear());
      break;
    }
    case "range": {
      const from = parseDay(period.from);
      const to = parseDay(period.to);
      base = from !== null && to !== null ? `${dayLabel(from)} – ${dayLabel(to)}` : "Pick dates";
      break;
    }
  }
  if (!period.timeFrom && !period.timeTo) return base;
  return `${base}, ${period.timeFrom || "00:00"}–${period.timeTo || "23:59"}`;
}

// Is this the plain "Today" the card has always shown?
export function isPlainToday(period: RevenuePeriod): boolean {
  return period.kind === "today" && !period.timeFrom && !period.timeTo;
}
