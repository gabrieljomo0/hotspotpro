// Super admin: totalling things for the period the Day / Week / Month / Year / Custom / All time picker chose.

export type SalesDays = Record<string, { n: number; m: Record<string, number> }>;

/** Local midnight of a "YYYY-MM-DD" day. */
export const dayMs = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).getTime();
};

/** Paid sales and their money between start (inclusive) and end (exclusive). */
export function sumDays(days: SalesDays | undefined, start: number, end: number): { n: number; m: Record<string, number> } {
  const out = { n: 0, m: {} as Record<string, number> };
  for (const [d, row] of Object.entries(days ?? {})) {
    const t = dayMs(d);
    if (t < start || t >= end) continue;
    out.n += row.n;
    for (const [cur, v] of Object.entries(row.m)) out.m[cur] = Math.round(((out.m[cur] ?? 0) + v) * 100) / 100;
  }
  return out;
}

/** The oldest day in the list (where "All time" starts). */
export function firstDay(days: SalesDays | undefined): number | undefined {
  const keys = Object.keys(days ?? {}).sort();
  return keys.length ? dayMs(keys[0]) : undefined;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** A time as stored: ISO ("2026-12-11T10:30:00Z") or the dashboard log's "11 Dec 2026, 10:30". NaN when unknown. */
export function parseWhen(s: string | null | undefined): number {
  if (!s) return NaN;
  const m = /^(\d{1,2}) ([A-Za-z]{3})\w* (\d{4}),? (\d{1,2}):(\d{2})/.exec(s.trim());
  if (m) {
    const month = MONTHS.indexOf(m[2].toLowerCase());
    if (month >= 0) return new Date(Number(m[3]), month, Number(m[1]), Number(m[4]), Number(m[5])).getTime();
  }
  return Date.parse(s);
}

/** Is a time inside [start, end)? Unknown times only count for All time. */
export const within = (ms: number, start: number, end: number, all: boolean) => (Number.isNaN(ms) ? all : ms >= start && ms < end);
