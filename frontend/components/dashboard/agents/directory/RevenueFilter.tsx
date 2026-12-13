"use client";

import { useState } from "react";
import { CalendarDays, Clock, X } from "lucide-react";

import { defaultPeriod, periodError, periodLabel, type PeriodKind, type RevenuePeriod } from "./revenuePeriod";
import { PeriodPicker, isoDay, selBounds, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { dayStartMinutes } from "@/components/dashboard/shared/revenueDay";

const DAY = 86400000;

/** The filter's period as the Day / Week / Month / Year picker sees it. `today` is today's revenue date. */
export function toPick(p: RevenuePeriod, today: number): PeriodSel {
  const base = { from: p.from || isoDay(today - 6 * DAY), to: p.to || isoDay(today), day: isoDay(today) };
  const prevMonth = () => { const d = new Date(today); return isoDay(new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime()); };
  const prevYear = () => isoDay(new Date(new Date(today).getFullYear() - 1, 0, 1).getTime());
  switch (p.kind) {
    case "today": return { ...base, id: "day" };
    case "yesterday": return { ...base, id: "day", day: isoDay(today - DAY) };
    case "day": return { ...base, id: "day", day: p.day || base.day };
    case "week": return { ...base, id: "week" };
    case "last-week": return { ...base, id: "week", day: isoDay(today - 7 * DAY) };
    case "week-pick": return { ...base, id: "week", day: p.day || base.day };
    case "month": return { ...base, id: "month" };
    case "last-month": return { ...base, id: "month", day: prevMonth() };
    case "month-pick": return { ...base, id: "month", day: p.month ? `${p.month}-01` : base.day };
    case "year": return { ...base, id: "year" };
    case "last-year": return { ...base, id: "year", day: prevYear() };
    case "year-pick": return { ...base, id: "year", day: p.day || base.day };
    case "range": return { ...base, id: "custom" };
    case "all": return { ...base, id: "all" };
  }
}

/** Back from the picker to the filter (keeps the time-of-day limits). The current and previous
 *  day / week / month / year keep their names (Today, Last week …) so headings read naturally. */
export function fromPick(sel: PeriodSel, p: RevenuePeriod, today: number): RevenuePeriod {
  const keep = { ...p, day: sel.day, month: sel.day.slice(0, 7), from: sel.from, to: sel.to };
  const start = selBounds(sel, today).start;
  const cur = selBounds({ ...sel, day: isoDay(today) }, today).start;
  const prev = selBounds({ ...sel, day: isoDay(cur - 1) }, today).start;
  const named = (now: PeriodKind, last: PeriodKind, other: PeriodKind): RevenuePeriod =>
    ({ ...keep, kind: start === cur ? now : start === prev ? last : other });
  switch (sel.id) {
    case "day": return named("today", "yesterday", "day");
    case "week": return named("week", "last-week", "week-pick");
    case "month": return named("month", "last-month", "month-pick");
    case "year": return named("year", "last-year", "year-pick");
    case "custom": return { ...keep, kind: "range" };
    case "all": return { ...keep, kind: "all" };
  }
}

const inputClass =
  "h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus";

// Chooses which sales the revenue figures on the All Agents tab count: a
// preset, one day, one month or a date range — optionally only within a
// time of day.
export function RevenueFilter({
  period,
  onChange,
  soldCount,
  label = "Revenue for",
  note,
}: {
  period: RevenuePeriod;
  onChange: (next: RevenuePeriod) => void;
  soldCount: number;
  label?: string;
  // Replaces the admin-specific sentence about Remaining/Owed (e.g. on the
  // agent's own Sales page, where those columns don't exist).
  note?: string;
}) {
  const error = periodError(period);
  const set = (patch: Partial<RevenuePeriod>) => onChange({ ...period, ...patch });
  const hasTime = Boolean(period.timeFrom || period.timeTo);
  // "Now" moved back by the revenue day start, so with a 6:00 AM start, 3:00 AM still counts as yesterday.
  const [today] = useState(() => Date.now() - dayStartMinutes() * 60000);

  return (
    <div
      data-testid="revenue-filter"
      className="mb-5 rounded-xl border border-line bg-surface p-4 shadow-[0_8px_24px_rgba(26,26,26,0.04)]"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="block">
          <span className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
            <CalendarDays size={12} /> {label}
          </span>
          <PeriodPicker value={toPick(period, today)} onChange={(sel) => onChange(fromPick(sel, period, today))} nowMs={today} allowAll align="start" testId="period-kind" />
        </div>

        <div className="flex items-end gap-2">
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
              <Clock size={12} /> Time from
            </span>
            <input
              type="time"
              data-testid="period-time-from"
              value={period.timeFrom}
              onChange={(event) => set({ timeFrom: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-muted">to</span>
            <input
              type="time"
              data-testid="period-time-to"
              value={period.timeTo}
              onChange={(event) => set({ timeTo: event.target.value })}
              className={inputClass}
            />
          </label>
          {hasTime && (
            <button
              type="button"
              data-testid="period-time-clear"
              aria-label="Clear time of day"
              onClick={() => set({ timeFrom: "", timeTo: "" })}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:bg-surface"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <button
          type="button"
          data-testid="period-reset"
          onClick={() => onChange(defaultPeriod())}
          className="h-10 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-ink-2 hover:bg-surface"
        >
          Reset to today
        </button>
      </div>

      <p data-testid="period-summary" className={`mt-3 text-xs ${error ? "font-semibold text-red-600" : "text-muted"}`}>
        {error ?? (
          <>
            Showing <strong className="text-ink">{periodLabel(period)}</strong> · {soldCount} voucher
            {soldCount === 1 ? "" : "s"} sold.
            {note ?? " Revenue, Sold and the card above follow this filter; Remaining and Owed always show the current position."}
          </>
        )}
      </p>
    </div>
  );
}

/** The Day / Week / Month / Year / Custom / All time picker on its own, for any page that filters by a
 *  revenue period (follows the revenue day and week start from Revenue settings). */
export function RevenuePeriodPicker({
  period,
  onChange,
  align = "start",
  testId,
  compact,
}: {
  period: RevenuePeriod;
  onChange: (next: RevenuePeriod) => void;
  align?: "start" | "end";
  testId?: string;
  compact?: boolean;
}) {
  const [today] = useState(() => Date.now() - dayStartMinutes() * 60000);
  return <PeriodPicker value={toPick(period, today)} onChange={(sel) => onChange(fromPick(sel, period, today))} nowMs={today} align={align} testId={testId} compact={compact} />;
}
