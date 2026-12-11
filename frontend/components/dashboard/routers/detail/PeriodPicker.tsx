"use client";

// One period picker for the router's Data Usage and Reports tabs: quick choices (today, last 7 days,
// this month, last year…), or a specific day, a specific week of a month, a specific month of a year,
// or any from/to dates. Everything is in the viewer's own time; weeks start on the business's chosen day
// (Revenue settings, Monday unless changed) and run 7 days.
import { PERIODS, daysIntoWeek, periodBounds, type PeriodId } from "./routerUsageMath";
import { WEEKDAY_NAMES, revenueDay } from "@/components/dashboard/shared/revenueDay";

const DAY = 86400000;
/** day: the date picked for "a specific day / week / month" (the week or month that contains it). */
export type PeriodSel = { id: PeriodId | "all"; from: string; to: string; day: string };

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
  return { id, from: isoDay(nowMs - 6 * DAY), to: isoDay(nowMs), day: isoDay(nowMs) };
}

/** Start (inclusive) and end (exclusive) of the picked period. firstMs is where "All time" starts. */
export function selBounds(sel: PeriodSel, nowMs: number, firstMs?: number): { start: number; end: number } {
  if (sel.id === "all") return { start: new Date(new Date(firstMs ?? nowMs).toDateString()).getTime(), end: nowMs + 1 };
  const d = parseDay(sel.day);
  if (!Number.isNaN(d)) {
    if (sel.id === "day") return { start: d, end: d + DAY };
    if (sel.id === "week") return { start: mondayOf(d), end: mondayOf(d) + 7 * DAY };
    if (sel.id === "month") {
      const x = new Date(d);
      return { start: new Date(x.getFullYear(), x.getMonth(), 1).getTime(), end: new Date(x.getFullYear(), x.getMonth() + 1, 1).getTime() };
    }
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
// The list, top to bottom. "Pick a …" choices show one date box: the day, or the week / month it falls in.
// No overlaps: each choice is a different stretch of time (no rolling "last 7/30 days" next to calendar weeks and months).
const LIST: PeriodId[] = ["today", "yesterday", "thisWeek", "lastWeek", "thisMonth", "lastMonth", "thisYear", "lastYear", "day", "week", "month", "custom"];
const NAMES: Partial<Record<PeriodId, string>> = { day: "Pick a day", week: "Pick a week", month: "Pick a month" };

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
  const b = selBounds(value, nowMs);
  const tooOld = keptDays !== undefined && b.start < nowMs - keptDays * DAY;

  return (
    <div className="flex flex-col items-end gap-1" data-testid={testId}>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <select value={value.id} onChange={(e) => set({ id: e.target.value as PeriodSel["id"] })} aria-label="Period" className={`${field} px-3 font-semibold`}>
          {allowAll && <option value="all">All time</option>}
          {LIST.map((id) => <option key={id} value={id}>{NAMES[id] ?? PERIODS.find((p) => p.id === id)?.label}</option>)}
        </select>

        {(value.id === "day" || value.id === "week" || value.id === "month") && (
          <input type="date" value={value.day} max={isoDay(nowMs)} onChange={(e) => e.target.value && set({ day: e.target.value })} aria-label="Date" className={field} data-testid="period-day" />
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
