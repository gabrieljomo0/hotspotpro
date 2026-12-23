// When a revenue "day" starts. By default a day runs 12:00 AM to 12:00 AM the next day and a week
// starts on Monday; the owner can move the start (e.g. 6:00 AM to 6:00 AM) in Revenue Settings.
// Every revenue total, chart and history groups sales with these helpers, so they always agree.

export type RevenueDayConfig = {
  /** "HH:MM", 24-hour. The day runs from this time to the same time the next day. */
  dayStartsAt: string;
  /** 0 = Sunday, 1 = Monday … 6 = Saturday. */
  weekStartsOn: number;
};

export const DEFAULT_REVENUE_DAY: RevenueDayConfig = { dayStartsAt: "00:00", weekStartsOn: 1 };

let current: RevenueDayConfig = DEFAULT_REVENUE_DAY;

/** Set by the dashboard whenever the saved Revenue Settings load or change. */
export function setRevenueDay(config: Partial<RevenueDayConfig> | null | undefined) {
  const dayStartsAt = /^([01]\d|2[0-3]):[0-5]\d$/.test(config?.dayStartsAt ?? "") ? (config!.dayStartsAt as string) : DEFAULT_REVENUE_DAY.dayStartsAt;
  const week = Number(config?.weekStartsOn);
  current = { dayStartsAt, weekStartsOn: Number.isInteger(week) && week >= 0 && week <= 6 ? week : DEFAULT_REVENUE_DAY.weekStartsOn };
}

export function revenueDay(): RevenueDayConfig {
  return current;
}

/** Minutes after midnight that the revenue day starts. */
export function dayStartMinutes(config: RevenueDayConfig = current) {
  const [h, m] = config.dayStartsAt.split(":").map(Number);
  return h * 60 + m;
}

/**
 * The revenue day a moment belongs to, as a plain calendar date (local midnight). With a 6:00 AM
 * start, 3:00 AM on the 5th belongs to the 4th.
 */
export function revenueDate(ms: number, config: RevenueDayConfig = current): Date {
  const shifted = new Date(ms - dayStartMinutes(config) * 60000);
  return new Date(shifted.getFullYear(), shifted.getMonth(), shifted.getDate());
}

/** When the revenue day for a calendar date (any time on it) starts. */
export function startOfRevenueDate(date: Date, config: RevenueDayConfig = current): number {
  const mins = dayStartMinutes(config);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(mins / 60), mins % 60).getTime();
}

/** Start of the revenue day `daysAgo` days before the one `now` is in (0 = today). */
export function revenueDayStart(now: Date = new Date(), daysAgo = 0, config: RevenueDayConfig = current): number {
  const d = revenueDate(now.getTime(), config);
  return startOfRevenueDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo), config);
}

export function revenueWeekStart(now: Date = new Date(), config: RevenueDayConfig = current): number {
  const d = revenueDate(now.getTime(), config);
  const back = (d.getDay() - config.weekStartsOn + 7) % 7;
  return startOfRevenueDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - back), config);
}

export function revenueMonthStart(now: Date = new Date(), monthsAgo = 0, config: RevenueDayConfig = current): number {
  const d = revenueDate(now.getTime(), config);
  return startOfRevenueDate(new Date(d.getFullYear(), d.getMonth() - monthsAgo, 1), config);
}

export function revenueYearStart(now: Date = new Date(), config: RevenueDayConfig = current): number {
  const d = revenueDate(now.getTime(), config);
  return startOfRevenueDate(new Date(d.getFullYear(), 0, 1), config);
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Day names in week order (starting on the configured first day). */
export function weekdayLabels(config: RevenueDayConfig = current) {
  return Array.from({ length: 7 }, (_, i) => WEEKDAY_SHORT[(config.weekStartsOn + i) % 7]);
}

/** "12AM", "1AM" … in revenue-day order (starting at the configured hour). */
export function hourLabels(config: RevenueDayConfig = current) {
  const first = Math.floor(dayStartMinutes(config) / 60);
  return Array.from({ length: 24 }, (_, i) => {
    const hour = (first + i) % 24;
    return `${hour % 12 === 0 ? 12 : hour % 12}${hour >= 12 ? "PM" : "AM"}`;
  });
}

/** "12:00 AM" style, for showing the setting. */
export function formatDayStart(config: RevenueDayConfig = current) {
  const mins = dayStartMinutes(config);
  const h = Math.floor(mins / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(mins % 60).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th"];

/**
 * Which week of which month a 7-day week is, e.g. "2nd week of December 2026". A week that spans two
 * months belongs to the month holding most of its days (the month of its 4th day), so every week is
 * a full 7 days and belongs to exactly one month.
 */
export function weekOfMonth(weekStartMs: number): { n: number; ordinal: string; month: string; label: string } {
  const s = new Date(weekStartMs);
  const middle = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 3);
  const n = Math.floor((middle.getDate() - 1) / 7) + 1;
  const month = middle.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  return { n, ordinal: ORDINAL[n - 1] ?? `${n}th`, month, label: `${ORDINAL[n - 1] ?? `${n}th`} week of ${month}` };
}
