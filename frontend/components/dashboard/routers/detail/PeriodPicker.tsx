"use client";

// The router's period picker (Data Usage and Reports): choose a size (Day, Week, Month, Year), then step
// back and forward with the arrows, or click the date to jump to any day (you get that day, or the week,
// month or year it falls in). Custom takes any from/to dates; Reports also has All time.
// Everything is in the viewer's own time; weeks start on the business's chosen day (Revenue settings,
// Monday unless changed) and run 7 days.
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { daysIntoWeek } from "./routerUsageMath";
import { WEEKDAY_NAMES, revenueDay, weekOfMonth } from "@/components/dashboard/shared/revenueDay";

const DAY = 86400000;
export type PeriodSize = "day" | "week" | "month" | "year" | "custom" | "all";
/** day: the date that sets which day / week / month / year is shown. from/to: Custom dates. */
export type PeriodSel = { id: PeriodSize; from: string; to: string; day: string };

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const parseDay = (v: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : NaN;
};
const startOfDay = (ms: number) => new Date(new Date(ms).toDateString()).getTime();
const weekStart = (ms: number) => startOfDay(ms) - daysIntoWeek(new Date(ms)) * DAY;
const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString("en-GB", o);

export function newPeriod(id: PeriodSize, nowMs = Date.now()): PeriodSel {
  return { id, from: isoDay(nowMs - 6 * DAY), to: isoDay(nowMs), day: isoDay(nowMs) };
}

/** Start (inclusive) and end (exclusive) of the picked period. firstMs is where "All time" starts. */
export function selBounds(sel: PeriodSel, nowMs: number, firstMs?: number): { start: number; end: number } {
  if (sel.id === "all") return { start: startOfDay(firstMs ?? nowMs), end: nowMs + 1 };
  if (sel.id === "custom") {
    const a = parseDay(sel.from);
    const b = parseDay(sel.to);
    const start = Number.isNaN(a) ? startOfDay(nowMs) : a;
    return { start, end: Number.isNaN(b) ? nowMs + 1 : Math.max(start, b) + DAY };
  }
  const p = parseDay(sel.day);
  const d = Number.isNaN(p) ? startOfDay(nowMs) : p;
  const x = new Date(d);
  if (sel.id === "day") return { start: d, end: d + DAY };
  if (sel.id === "week") return { start: weekStart(d), end: weekStart(d) + 7 * DAY };
  if (sel.id === "month") return { start: new Date(x.getFullYear(), x.getMonth(), 1).getTime(), end: new Date(x.getFullYear(), x.getMonth() + 1, 1).getTime() };
  return { start: new Date(x.getFullYear(), 0, 1).getTime(), end: new Date(x.getFullYear() + 1, 0, 1).getTime() };
}

/** Words for the picked period: "Today", "Tue 9 Dec 2026", "This week (8 – 14 Dec)", "February 2025", "2025". */
export function selLabel(sel: PeriodSel, nowMs: number): string {
  if (sel.id === "all") return "All time";
  const b = selBounds(sel, nowMs);
  const cur = selBounds({ ...sel, day: isoDay(nowMs) }, nowMs);
  const prev = selBounds({ ...sel, day: isoDay(cur.start - 1) }, nowMs);
  const next = selBounds({ ...sel, day: isoDay(cur.end) }, nowMs);
  const full: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  if (sel.id === "custom") return `${fmt(b.start, full)} – ${fmt(b.end - DAY, full)}`;
  const tag = b.start === cur.start ? "this" : b.start === prev.start ? "last" : b.start === next.start ? "next" : "";
  if (sel.id === "day") return tag === "this" ? "Today" : tag === "last" ? "Yesterday" : tag === "next" ? "Tomorrow" : fmt(b.start, { weekday: "short", ...full });
  if (sel.id === "week") {
    // "2nd week of December 2026 · 7 – 13 Dec" (always 7 full days; see weekOfMonth).
    const w = weekOfMonth(b.start).label;
    const span = `${fmt(b.start, { day: "numeric", month: "short" })} – ${fmt(b.end - DAY, { day: "numeric", month: "short" })}`;
    return `${tag === "this" ? "This week · " : tag === "last" ? "Last week · " : tag === "next" ? "Next week · " : ""}${w} · ${span}`;
  }
  if (sel.id === "month") {
    const name = fmt(b.start, { month: "long", year: "numeric" });
    return tag === "this" ? `This month · ${name}` : tag === "last" ? `Last month · ${name}` : tag === "next" ? `Next month · ${name}` : name;
  }
  const y = String(new Date(b.start).getFullYear());
  return tag === "this" ? `This year · ${y}` : tag === "last" ? `Last year · ${y}` : tag === "next" ? `Next year · ${y}` : y;
}

/** Move the anchor date one day / week / month / year back (-1) or forward (+1). */
function step(sel: PeriodSel, dir: -1 | 1): string {
  const d = new Date(parseDay(sel.day));
  if (sel.id === "day") d.setDate(d.getDate() + dir);
  else if (sel.id === "week") d.setDate(d.getDate() + 7 * dir);
  else if (sel.id === "month") d.setMonth(d.getMonth() + dir, 1);
  else d.setFullYear(d.getFullYear() + dir, 0, 1);
  return isoDay(d.getTime());
}

const field = "h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-ink";
const SIZES: { id: PeriodSize; label: string }[] = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
  { id: "custom", label: "Custom" },
];

export function PeriodPicker({
  value,
  onChange,
  nowMs,
  allowAll = true,
  keptDays,
  testId,
  align = "end",
  inline = true,
  compact = false,
  allowFuture = false,
}: {
  value: PeriodSel;
  onChange: (next: PeriodSel) => void;
  nowMs: number;
  allowAll?: boolean;
  /** When set, says so if the period reaches further back than the data that is kept. */
  keptDays?: number;
  testId?: string;
  align?: "start" | "end";
  /** Show the arrows / custom dates beside the size buttons (one row) instead of under them. */
  inline?: boolean;
  /** Tighter buttons and "All" instead of "All time", for narrow cards. */
  compact?: boolean;
  /** Days after today can be picked too (for things that are planned, such as subscriptions ending). */
  allowFuture?: boolean;
}) {
  const dateRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const stepping = value.id !== "custom" && value.id !== "all";
  // Latest value for the scroll/swipe listeners below (they are attached once).
  const live = useRef({ value, onChange, nowMs, allowFuture });
  useEffect(() => { live.current = { value, onChange, nowMs, allowFuture }; });

  // Two-finger scroll on a trackpad (or the mouse wheel) over the arrows row steps the period:
  // up / left = earlier, down / right = later. On a phone, swipe the row: right = earlier, left = later.
  // The page doesn't scroll while the pointer is on the row.
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    let sum = 0;
    let lastStep = 0;
    const go = (dir: -1 | 1) => {
      const { value: v, onChange: change, nowMs: now, allowFuture: future } = live.current;
      if (dir === 1 && !future && selBounds(v, now).end > now) return; // nothing later than now
      change({ ...v, day: step(v, dir) });
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      // A line-based mouse wheel reports small numbers; count each notch as a full step.
      sum += e.deltaMode === 1 ? delta * 40 : delta;
      const t = Date.now();
      if (Math.abs(sum) < 60 || t - lastStep < 220) return;
      lastStep = t;
      go(sum > 0 ? 1 : -1);
      sum = 0;
    };
    let startX = 0;
    let startY = 0;
    const onTouchStart = (e: TouchEvent) => { startX = e.touches[0].clientX; startY = e.touches[0].clientY; };
    const onTouchEnd = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    };
    row.addEventListener("wheel", onWheel, { passive: false });
    row.addEventListener("touchstart", onTouchStart, { passive: true });
    row.addEventListener("touchend", onTouchEnd);
    return () => {
      row.removeEventListener("wheel", onWheel);
      row.removeEventListener("touchstart", onTouchStart);
      row.removeEventListener("touchend", onTouchEnd);
    };
  }, [stepping]);
  const set = (patch: Partial<PeriodSel>) => onChange({ ...value, ...patch });
  const b = selBounds(value, nowMs);
  const tooOld = keptDays !== undefined && b.start < nowMs - keptDays * DAY;
  const atNow = !allowFuture && b.end > nowMs;
  const lastDay = allowFuture ? undefined : isoDay(nowMs);
  const sizes = allowAll ? [...SIZES, { id: "all" as const, label: compact ? "All" : "All time" }] : SIZES;
  const arrow = `grid ${compact ? "h-8 w-8" : "h-9 w-9"} place-items-center rounded-lg border border-line-strong bg-surface text-ink hover:bg-soft disabled:opacity-30`;

  return (
    <div
      className={
        inline
          ? `flex flex-wrap items-center ${compact ? "gap-1" : "gap-1.5"} ${align === "end" ? "justify-end" : "justify-start"}`
          : `flex flex-col gap-1.5 ${align === "end" ? "items-end" : "items-start"}`
      }
      data-testid={testId}
    >
      <div className="inline-flex overflow-hidden rounded-lg border border-line-strong" role="radiogroup" aria-label="Period size">
        {sizes.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={value.id === s.id}
            onClick={() => set({ id: s.id })}
            className={`h-8 ${compact ? "px-2" : inline ? "px-2.5" : "px-3"} text-xs font-semibold ${value.id === s.id ? "bg-primary text-on-primary" : "bg-surface text-ink hover:bg-soft"}`}
            data-testid={`period-size-${s.id}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {stepping && (
        <div ref={rowRef} className={`flex touch-pan-y items-center ${compact ? "gap-1" : "gap-1.5"}`} title="Scroll with two fingers, or swipe, to move back and forward" data-testid="period-stepper">
          <button type="button" onClick={() => set({ day: step(value, -1) })} className={arrow} aria-label="Earlier" data-testid="period-back"><ChevronLeft size={16} /></button>
          <span className="group relative inline-flex">
            <button
              type="button"
              onClick={() => { const el = dateRef.current; if (el) { try { el.showPicker(); } catch { el.focus(); } } }}
              className={`relative rounded-lg ${compact ? "h-8 px-2 text-xs" : "h-9 px-3 text-sm"} ${compact ? "" : inline ? "min-w-28" : "min-w-48"} border border-line-strong bg-surface font-semibold text-ink hover:bg-soft`}
              title={inline ? undefined : "Pick a date"}
              aria-describedby={inline ? "period-full-label" : undefined}
              data-testid="period-label"
            >
              {inline ? selLabel(value, nowMs).split(" · ").pop() : selLabel(value, nowMs)}
              <input
                ref={dateRef}
                type="date"
                value={value.day}
                max={lastDay}
                onChange={(e) => e.target.value && set({ day: e.target.value })}
                tabIndex={-1}
                aria-label="Pick a date"
                className="pointer-events-none absolute inset-0 opacity-0"
              />
            </button>
            {inline && (
              <span
                id="period-full-label"
                role="tooltip"
                data-testid="period-hover"
                className="pointer-events-none absolute right-0 top-full z-30 mt-1.5 hidden w-max max-w-xs rounded-lg bg-ink px-2.5 py-1.5 text-left text-xs font-medium text-surface shadow-lg group-focus-within:block group-hover:block"
              >
                {selLabel(value, nowMs)
                  .split(" · ")
                  .map((part, i) => (
                    <span key={i} className={i === 0 ? "block font-bold" : "block"}>
                      {part}
                    </span>
                  ))}
                <span className="mt-0.5 block text-[10px] opacity-70">Click to pick a date</span>
              </span>
            )}
          </span>
          <button type="button" onClick={() => set({ day: step(value, 1) })} disabled={atNow} className={arrow} aria-label="Later" data-testid="period-forward"><ChevronRight size={16} /></button>
        </div>
      )}

      {value.id === "custom" && (
        <div className="flex items-center gap-1.5">
          <input type="date" value={value.from} max={value.to} onChange={(e) => e.target.value && set({ from: e.target.value })} aria-label="From" className={field} />
          <span className="text-xs text-muted">to</span>
          <input type="date" value={value.to} min={value.from} max={lastDay} onChange={(e) => e.target.value && set({ to: e.target.value })} aria-label="To" className={field} />
        </div>
      )}

      {inline ? (
        tooOld && <p className="basis-full text-right text-[11px] font-semibold" style={{ color: "#b45309" }}>Data usage is kept for {keptDays} days, so earlier days show none.</p>
      ) : (
      <p className="text-[11px] text-muted">
        {value.id === "week" && <>Weeks run {WEEKDAY_NAMES[revenueDay().weekStartsOn]} to {WEEKDAY_NAMES[(revenueDay().weekStartsOn + 6) % 7]} (Revenue settings). </>}
        {stepping && "Use the arrows or scroll with two fingers over them; click the date to jump."}
        {tooOld && <span className="ml-1 font-semibold" style={{ color: "#b45309" }}>Data usage is kept for {keptDays} days, so earlier days show none.</span>}
      </p>
      )}
    </div>
  );
}

/** Chart bars for a picked period (viewer's own time): a day = 24 hours, a week = 7 days, a month = its days,
 *  a year = 12 months; Custom and All time = one bar a day up to two months long, else one a month. */
export function periodBars(sel: PeriodSel, nowMs: number, firstMs?: number): { label: string; start: number; end: number }[] {
  const b = selBounds(sel, nowMs, firstMs);
  const out: { label: string; start: number; end: number }[] = [];
  if (sel.id === "day") {
    for (let h = 0; h < 24; h += 1) {
      const start = new Date(new Date(b.start).setHours(h)).getTime();
      out.push({ label: `${h % 12 === 0 ? 12 : h % 12}${h >= 12 ? "PM" : "AM"}`, start, end: new Date(new Date(b.start).setHours(h + 1)).getTime() });
    }
    return out;
  }
  const days = Math.round((b.end - b.start) / DAY);
  const byMonth = sel.id === "year" || ((sel.id === "custom" || sel.id === "all") && days > 62);
  if (!byMonth) {
    for (let t = b.start; t < b.end; ) {
      const d = new Date(t);
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      out.push({ label: sel.id === "week" ? fmt(t, { weekday: "short", day: "numeric" }) : sel.id === "month" ? String(d.getDate()) : fmt(t, { day: "numeric", month: "short" }), start: t, end: Math.min(next, b.end) });
      t = next;
    }
    return out;
  }
  for (let t = b.start; t < b.end; ) {
    const d = new Date(t);
    const next = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    out.push({ label: fmt(t, sel.id === "year" ? { month: "short" } : { month: "short", year: "2-digit" }), start: t, end: Math.min(next, b.end) });
    t = next;
  }
  return out;
}

/** The period as a fixed window for asking the server (does not move with the clock, so polling keeps one address). */
export function usageWindow(sel: PeriodSel, nowMs: number): { from: number; to: number } {
  if (sel.id === "all") return { from: 0, to: Infinity };
  const b = selBounds(sel, nowMs);
  if (sel.id === "custom" && Number.isNaN(parseDay(sel.to))) return { from: b.start, to: Infinity };
  return { from: b.start, to: b.end };
}

const MONTH_KEYS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** A time as stored: ISO ("2026-12-11T10:30:00Z") or the activity log's "11 Dec 2026, 10:30". NaN when unknown. */
export function parseWhen(s: string | null | undefined): number {
  if (!s) return NaN;
  const m = /^(\d{1,2}) ([A-Za-z]{3})\w* (\d{4}),? (\d{1,2}):(\d{2})/.exec(s.trim());
  if (m) {
    const month = MONTH_KEYS.indexOf(m[2].toLowerCase());
    if (month >= 0) return new Date(Number(m[3]), month, Number(m[1]), Number(m[4]), Number(m[5])).getTime();
  }
  return Date.parse(s);
}

/** Is a time inside [start, end)? Unknown times only count for All time. */
export const within = (ms: number, start: number, end: number, all: boolean) => (Number.isNaN(ms) ? all : ms >= start && ms < end);
