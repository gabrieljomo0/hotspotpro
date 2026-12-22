// One date style for the whole system, the one the business dashboards use:
// "22 Dec 2026" for a day and "22 Dec 2026, 14:05" for a moment. Super admin pages use the same helpers.

const DAY: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric" };
const MOMENT: Intl.DateTimeFormatOptions = { ...DAY, hour: "2-digit", minute: "2-digit" };

function toDate(v: string | number | Date | null | undefined): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A day, e.g. 22 Dec 2026 ("—" when missing). */
export function dayText(v: string | number | Date | null | undefined, extra?: Intl.DateTimeFormatOptions): string {
  const d = toDate(v);
  return d ? d.toLocaleDateString("en-GB", { ...DAY, ...extra }) : "—";
}

/** A day and time, e.g. 22 Dec 2026, 14:05 ("—" when missing). */
export function dateTimeText(v: string | number | Date | null | undefined): string {
  const d = toDate(v);
  return d ? d.toLocaleString("en-GB", MOMENT) : "—";
}
