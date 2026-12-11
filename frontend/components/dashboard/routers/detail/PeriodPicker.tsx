"use client";

// One period picker for the router's Data Usage and Reports tabs: quick choices (today, last 7 days,
// this month, last year…), or a specific day, a specific week of a month, a specific month of a year,
// or any from/to dates. Everything is in the viewer's own time; weeks start on the business's chosen day
// (Revenue settings, Monday unless changed) and run 7 days.
import { PERIODS, daysIntoWeek, periodBounds, type PeriodId } from "./routerUsageMath";
import { WEEKDAY_NAMES, revenueDay } from "@/components/dashboard/shared/revenueDay";

const DAY = 86400000;
export type PeriodSel = { id: PeriodId | "all"; from: string; to: string; month: string; week: string; day: string };

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const parseDay = (v: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : NaN;
};
const mondayOf = (ms: number) => {
  const d = new Date(ms);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return day - daysIntoWeek(d) * DAY;
};
const short = (ms: number) => new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });

export function newPeriod(id: PeriodSel["id"], nowMs = Date.now()): PeriodSel {
  const d = new Date(nowMs);
  return {
    id,
    from: isoDay(nowMs - 6 * DAY),
    to: isoDay(nowMs),
    month: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`,
    week: isoDay(mondayOf(nowMs)),
    day: isoDay(nowMs),
  };
}

/** The weeks (from the business's week start) that touch a month: "Week 2 · 8 – 14 Dec". */
export function weeksOfMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1).getTime();
  const last = new Date(y, m, 0).getTime();
  const out: { value: string; label: string }[] = [];
  for (let mon = mondayOf(first), n = 1; mon <= last; mon += 7 * DAY, n += 1) {
    out.push({ value: isoDay(mon), label: `Week ${n} · ${short(mon)} – ${short(mon + 6 * DAY)}` });
  }
  return out;
}

/** Start (inclusive) and end (exclusive) of the picked period. firstMs is where "All time" starts. */
export function selBounds(sel: PeriodSel, nowMs: number, firstMs?: number): { start: number; end: number } {
  if (sel.id === "all") return { start: new Date(new Date(firstMs ?? nowMs).toDateString()).getTime(), end: nowMs + 1 };
  if (sel.id === "day") {
    const d = parseDay(sel.day);
    if (!Number.isNaN(d)) return { start: d, end: d + DAY };
  }
  if (sel.id === "week") {
    const d = parseDay(sel.week);
    if (!Number.isNaN(d)) return { start: mondayOf(d), end: mondayOf(d) + 7 * DAY };
  }
  if (sel.id === "month") {
    const [y, m] = sel.month.split("-").map(Number);
    if (y && m) return { start: new Date(y, m - 1, 1).getTime(), end: new Date(y, m, 1).getTime() };
  }
  return periodBounds(sel.id, nowMs, sel.from, sel.to);
}

/** Words for the picked period: "Tuesday 9 Dec 2026", "Week of 8 – 14 Dec 2026", "December 2026", "Last 30 days". */
export function selLabel(sel: PeriodSel, nowMs: number): string {
  const b = selBounds(sel, nowMs);
  if (sel.id === "all") return "All time";
  if (sel.id === "day") return new Date(b.start).toLocaleDateString([], { weekday: "long", day: "numeric", month: "short", year: "numeric" });
  if (sel.id === "week") return `Week of ${short(b.start)} – ${new Date(b.end - DAY).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}`;
  if (sel.id === "month") return new Date(b.start).toLocaleDateString([], { month: "long", year: "numeric" });
  if (sel.id === "lastYear") return String(new Date(b.start).getFullYear());
  if (sel.id === "custom") return `${new Date(b.start).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })} – ${new Date(b.end - DAY).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}`;
  return PERIODS.find((p) => p.id === sel.id)?.label ?? "";
}

const field = "h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink";
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString([], { month: "long" }));

export function PeriodPicker({
  value,
  onChange,
  nowMs,
  allowAll = false,
  keptDays,
  testId,
}: {
  value: PeriodSel;
  onChange: (next: PeriodSel) => void;
  nowMs: number;
  allowAll?: boolean;
  /** When set, says so if the period reaches further back than the data that is kept. */
  keptDays?: number;
  testId?: string;
}) {
  const set = (patch: Partial<PeriodSel>) => onChange({ ...value, ...patch });
  const now = new Date(nowMs);
  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - i);
  const [y, m] = value.month.split("-").map(Number);
  const setMonth = (year: number, month: number) => {
    const next = `${year}-${pad(month)}`;
    const weeks = weeksOfMonth(next);
    // Keep the picked week if it is in the new month, else take the month's first week.
    set({ month: next, week: weeks.some((w) => w.value === value.week) ? value.week : weeks[0]?.value ?? value.week });
  };
  const b = selBounds(value, nowMs);
  const tooOld = keptDays !== undefined && b.start < nowMs - keptDays * DAY;

  const group = (label: string, ids: PeriodId[]) => (
    <optgroup label={label}>
      {ids.map((id) => <option key={id} value={id}>{PERIODS.find((p) => p.id === id)?.label}</option>)}
    </optgroup>
  );

  return (
    <div className="flex flex-col items-end gap-1" data-testid={testId}>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <select value={value.id} onChange={(e) => set({ id: e.target.value as PeriodSel["id"] })} aria-label="Period" className={`${field} px-3 font-semibold`}>
          {allowAll && <option value="all">All time</option>}
          {group("Days", ["today", "yesterday", "day"])}
          {group("Weeks", ["7d", "thisWeek", "lastWeek", "week"])}
          {group("Months", ["30d", "thisMonth", "lastMonth", "month", "90d"])}
          {group("Years", ["thisYear", "lastYear"])}
          {group("Other", ["custom"])}
        </select>

        {value.id === "day" && (
          <input type="date" value={value.day} max={isoDay(nowMs)} onChange={(e) => e.target.value && set({ day: e.target.value })} aria-label="Day" className={field} data-testid="period-day" />
        )}

        {(value.id === "month" || value.id === "week") && (
          <>
            <select value={m} onChange={(e) => setMonth(y, Number(e.target.value))} aria-label="Month" className={field} data-testid="period-month">
              {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
            </select>
            <select value={y} onChange={(e) => setMonth(Number(e.target.value), m)} aria-label="Year" className={field} data-testid="period-year">
              {years.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </>
        )}
        {value.id === "week" && (
          <select value={value.week} onChange={(e) => set({ week: e.target.value })} aria-label="Week" className={field} data-testid="period-week">
            {weeksOfMonth(value.month).map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
          </select>
        )}

        {value.id === "custom" && (
          <>
            <input type="date" value={value.from} max={value.to} onChange={(e) => e.target.value && set({ from: e.target.value })} aria-label="From" className={field} />
            <span className="text-xs text-muted">to</span>
            <input type="date" value={value.to} min={value.from} max={isoDay(nowMs)} onChange={(e) => e.target.value && set({ to: e.target.value })} aria-label="To" className={field} />
          </>
        )}
      </div>
      <p className="text-[11px] text-muted" data-testid="period-label">
        {selLabel(value, nowMs)}
        {(value.id === "week" || value.id === "thisWeek" || value.id === "lastWeek") && (
          <span className="ml-1 text-faint">· weeks run {WEEKDAY_NAMES[revenueDay().weekStartsOn]} to {WEEKDAY_NAMES[(revenueDay().weekStartsOn + 6) % 7]} (Revenue settings)</span>
        )}
        {tooOld && <span className="ml-1 font-semibold" style={{ color: "#b45309" }}>· data usage is kept for {keptDays} days, so earlier days show none</span>}
      </p>
    </div>
  );
}
