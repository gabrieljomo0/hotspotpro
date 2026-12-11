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

// Reading stored times lives with the picker so the business dashboard can use it too.
export { parseWhen, within } from "@/components/dashboard/routers/detail/PeriodPicker";
