"use client";

// A length of time typed as days, hours and minutes together: "1 day and 3 hours".

export type Length = { days: string; hours: string; minutes: string };
export const NO_LENGTH: Length = { days: "", hours: "", minutes: "" };
const PER = { days: 1440, hours: 60, minutes: 1 } as const;
const KEYS = ["days", "hours", "minutes"] as const;
/** The most that may be added at once (the server checks it too). */
const MOST = 366 * 1440;

/** In minutes. Null: nothing typed yet, or more than may be added at once. */
export function minutesOf(l: Length): number | null {
  const parts = KEYS.map((k) => Number(l[k] || 0) * PER[k]);
  const all = Math.round(parts.reduce((n, x) => n + x, 0));
  return parts.every((x) => x >= 0) && all > 0 && all <= MOST ? all : null;
}
export function lengthOf(minutes: number): Length {
  const show = (n: number) => (n ? String(n) : "");
  return { days: show(Math.floor(minutes / 1440)), hours: show(Math.floor((minutes % 1440) / 60)), minutes: show(minutes % 60) };
}
/** 1620 → "1 day 3 hours". */
export function lengthText(minutes: number): string {
  const l = lengthOf(Math.round(minutes));
  return KEYS.filter((k) => l[k]).map((k) => `${l[k]} ${l[k] === "1" ? k.slice(0, -1) : k}`).join(" ") || "0 minutes";
}

export function LengthFields({ value, onChange, small = false }: { value: Length; onChange: (next: Length) => void; small?: boolean }) {
  return (
    <div className={small ? "flex items-center gap-1.5" : "grid grid-cols-3 gap-2"} role="group" aria-label="How much time" data-testid="length-fields">
      {KEYS.map((k) => (
        <label key={k} className={small ? "flex items-center gap-1 text-xs text-ink-2" : "block text-xs font-semibold capitalize text-muted"}>
          {!small && <span className="mb-1 block">{k}</span>}
          <input
            type="number" min={0} step="any" inputMode="decimal" placeholder="0" value={value[k]} aria-label={k} data-testid={`length-${k}`}
            onChange={(e) => onChange({ ...value, [k]: e.target.value })}
            className={`rounded-lg border border-line bg-surface text-ink outline-none focus:border-focus ${small ? "h-9 w-14 px-2 text-xs" : "h-11 w-full px-3 text-base font-semibold"}`}
          />
          {small && { days: "d", hours: "h", minutes: "min" }[k]}
        </label>
      ))}
    </div>
  );
}
