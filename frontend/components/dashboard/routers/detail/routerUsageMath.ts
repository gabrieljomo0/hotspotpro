// Turns the server's hourly usage rows into the numbers and chart series the Data Usage tab shows.
// Everything is worked out in the VIEWER's own time zone, so "today" starts at their midnight.

import type { RouterUsage } from "./routerUsageTypes";
import { revenueDay } from "@/components/dashboard/shared/revenueDay";

/** Days back from `now` to the start of the business's week (Revenue settings; Monday unless changed). */
export const daysIntoWeek = (now: Date) => (now.getDay() - revenueDay().weekStartsOn + 7) % 7;

export type Hour = RouterUsage["hours"][number];
export type Point = { label: string; down: number; up: number };

const hourMs = (h: string) => Date.parse(`${h}:00:00Z`);

export function fmtBytes(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
  return `${n >= 100 || i === 0 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)} ${units[i]}`;
}

/** bytes per second -> "1.2 Mbps" / "340 kbps" */
export function fmtRate(bytesPerSec: number) {
  const bits = bytesPerSec * 8;
  if (bits >= 1e6) return `${(bits / 1e6).toFixed(bits >= 1e7 ? 1 : 2)} Mbps`;
  if (bits >= 1e3) return `${Math.round(bits / 1e3)} kbps`;
  return `${Math.round(bits)} bps`;
}

export function fmtDuration(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export function ago(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function totalsSince(hours: Hour[], fromMs: number) {
  let down = 0, up = 0, starts = 0;
  for (const h of hours) if (hourMs(h.h) >= fromMs) { down += h.down; up += h.up; starts += h.starts; }
  return { down, up, starts, total: down + up };
}

export function periodTotals(hours: Hour[], nowMs: number) {
  const now = new Date(nowMs);
  const today = startOfDay(now);
  const monday = today - daysIntoWeek(now) * 86400000; // the business's week start (Monday unless changed)
  const month = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return {
    today: totalsSince(hours, today),
    week: totalsSince(hours, monday),
    month: totalsSince(hours, month),
  };
}

/** The last 24 hours, one bar per hour. */
export function hourlySeries(hours: Hour[], nowMs: number): Point[] {
  const byHour = new Map(hours.map((h) => [h.h, h]));
  const out: Point[] = [];
  const top = Math.floor(nowMs / 3600000) * 3600000;
  for (let i = 23; i >= 0; i -= 1) {
    const at = top - i * 3600000;
    const row = byHour.get(new Date(at).toISOString().slice(0, 13));
    out.push({ label: new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }), down: row?.down ?? 0, up: row?.up ?? 0 });
  }
  return out;
}

/** The last `days` days, one bar per day (days start at the viewer's midnight). */
export function dailySeries(hours: Hour[], nowMs: number, days: number): Point[] {
  const first = startOfDay(new Date(nowMs)) - (days - 1) * 86400000;
  const slots: Point[] = Array.from({ length: days }, (_, i) => {
    const d = new Date(first + i * 86400000);
    return { label: days <= 7 ? d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), down: 0, up: 0 };
  });
  for (const h of hours) {
    const idx = Math.floor((startOfDay(new Date(hourMs(h.h))) - first) / 86400000 + 0.01);
    if (idx >= 0 && idx < days) { slots[idx].down += h.down; slots[idx].up += h.up; }
  }
  return slots;
}

/** Which hours of the day are busiest (data between from and to, default the last 7 days, grouped by the viewer's clock hour). */
export function peakHours(hours: Hour[], nowMs: number, fromMs?: number, toMs?: number): { label: string; bytes: number; sessions: number }[] {
  const from = fromMs ?? nowMs - 7 * 86400000;
  const to = toMs ?? Infinity;
  const slots = Array.from({ length: 24 }, (_, hour) => ({ label: `${hour}:00`, bytes: 0, sessions: 0 }));
  for (const h of hours) {
    const t = hourMs(h.h);
    if (t < from || t >= to) continue;
    const slot = slots[new Date(t).getHours()];
    slot.bytes += h.down + h.up;
    slot.sessions += h.starts;
  }
  return slots;
}

/** Hourly rows plus older daily totals (counted at midday UTC of their day), oldest first. */
export function withOlderDays(hours: Hour[], days: { d: string; down: number; up: number; starts: number }[] | undefined): Hour[] {
  return [...(days ?? []).map((d) => ({ h: `${d.d}T12`, down: d.down, up: d.up, starts: d.starts })), ...hours];
}

export type PeriodId =
  | "today" | "yesterday" | "7d" | "thisWeek" | "lastWeek" | "30d" | "thisMonth" | "lastMonth" | "90d" | "thisYear" | "lastYear"
  | "day" | "week" | "month" | "custom";

export const PERIODS: { id: PeriodId; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "Last 7 days" },
  { id: "thisWeek", label: "This week" },
  { id: "lastWeek", label: "Last week" },
  { id: "30d", label: "Last 30 days" },
  { id: "thisMonth", label: "This month" },
  { id: "lastMonth", label: "Last month" },
  { id: "90d", label: "Last 90 days" },
  { id: "thisYear", label: "This year" },
  { id: "lastYear", label: "Last year" },
  { id: "day", label: "A specific day…" },
  { id: "week", label: "A specific week…" },
  { id: "month", label: "A specific month…" },
  { id: "custom", label: "Custom dates" },
];

/** Start (inclusive) and end (exclusive) of a period, in the viewer's own time. Custom dates are "YYYY-MM-DD". */
export function periodBounds(id: PeriodId, nowMs: number, from?: string, to?: string): { start: number; end: number } {
  const now = new Date(nowMs);
  const today = startOfDay(now);
  const day = 86400000;
  const monday = today - daysIntoWeek(now) * day; // the business's week start
  const end = nowMs + 1;
  switch (id) {
    case "today": return { start: today, end };
    case "yesterday": return { start: today - day, end: today };
    case "7d": return { start: today - 6 * day, end };
    case "thisWeek": return { start: monday, end };
    case "lastWeek": return { start: monday - 7 * day, end: monday };
    case "30d": return { start: today - 29 * day, end };
    case "thisMonth": return { start: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), end };
    case "lastMonth": return { start: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), end: new Date(now.getFullYear(), now.getMonth(), 1).getTime() };
    case "90d": return { start: today - 89 * day, end };
    case "thisYear": return { start: new Date(now.getFullYear(), 0, 1).getTime(), end };
    case "lastYear": return { start: new Date(now.getFullYear() - 1, 0, 1).getTime(), end: new Date(now.getFullYear(), 0, 1).getTime() };
    // Picked with the period picker (see PeriodPicker.selBounds); on their own they mean today.
    case "day": case "week": case "month": return { start: today, end };
    case "custom": {
      const parse = (v?: string) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? "");
        return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : NaN;
      };
      let a = parse(from);
      let b = parse(to);
      if (Number.isNaN(a)) a = today - 6 * day;
      if (Number.isNaN(b)) b = today;
      if (b < a) [a, b] = [b, a];
      return { start: a, end: b + day };
    }
  }
}

/** Bars for any period: one per hour up to 2 days, one per day up to 92 days, else one per month. */
export function rangeSeries(hours: Hour[], start: number, end: number): Point[] {
  const span = end - start;
  const day = 86400000;
  if (span <= 2 * day + 1) {
    const first = Math.floor(start / 3600000) * 3600000;
    const n = Math.max(1, Math.ceil((end - first) / 3600000));
    const slots: Point[] = Array.from({ length: n }, (_, i) => {
      const d = new Date(first + i * 3600000);
      return { label: span > day + 1 ? d.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }), down: 0, up: 0 };
    });
    for (const h of hours) {
      const t = hourMs(h.h);
      if (t < start || t >= end) continue;
      const i = Math.floor((t - first) / 3600000);
      if (i >= 0 && i < n) { slots[i].down += h.down; slots[i].up += h.up; }
    }
    return slots;
  }
  if (span <= 92 * day + 1) {
    const first = startOfDay(new Date(start));
    const n = Math.max(1, Math.round((startOfDay(new Date(end - 1)) - first) / day) + 1);
    const slots: Point[] = Array.from({ length: n }, (_, i) => {
      const d = new Date(first + i * day + 3600000);
      return { label: n <= 8 ? d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), down: 0, up: 0 };
    });
    for (const h of hours) {
      const t = hourMs(h.h);
      if (t < start || t >= end) continue;
      const i = Math.round((startOfDay(new Date(t)) - first) / day);
      if (i >= 0 && i < n) { slots[i].down += h.down; slots[i].up += h.up; }
    }
    return slots;
  }
  const s = new Date(start);
  const months: Point[] = [];
  const keyOf = (d: Date) => d.getFullYear() * 12 + d.getMonth();
  const k0 = keyOf(s);
  const k1 = keyOf(new Date(end - 1));
  for (let k = k0; k <= k1; k += 1) {
    const d = new Date(Math.floor(k / 12), k % 12, 1);
    months.push({ label: d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }), down: 0, up: 0 });
  }
  for (const h of hours) {
    const t = hourMs(h.h);
    if (t < start || t >= end) continue;
    const i = keyOf(new Date(t)) - k0;
    if (i >= 0 && i < months.length) { months[i].down += h.down; months[i].up += h.up; }
  }
  return months;
}

/** Totals for a period. */
export function totalsBetween(hours: Hour[], start: number, end: number) {
  let down = 0, up = 0, starts = 0;
  for (const h of hours) {
    const t = hourMs(h.h);
    if (t >= start && t < end) { down += h.down; up += h.up; starts += h.starts; }
  }
  return { down, up, starts, total: down + up };
}
