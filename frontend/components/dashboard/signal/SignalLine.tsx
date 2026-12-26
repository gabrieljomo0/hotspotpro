"use client";

// Signal (or distance) over time as a wavy line. The line breaks where the phone was not on the Wi-Fi.

import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { STRENGTH, dbmText, strengthOf } from "./signalText";

export type LinePoint = { t: number; avg: number; low: number; high: number; m?: number; note?: string };
type Row = { x: number; v: number | null; p?: LinePoint };
const LONG = 36 * 3_600_000;

/** One point for each hour: a week of five-minute points is too much for one line. */
function hourly(points: LinePoint[]): LinePoint[] {
  const by = new Map<number, LinePoint[]>();
  for (const p of points) { const h = Math.floor(p.t / 3_600_000); by.set(h, [...(by.get(h) ?? []), p]); }
  const mean = (of: number[]) => Math.round((of.reduce((n, x) => n + x, 0) / of.length) * 10) / 10;
  return [...by.values()].map((ps) => ({ ...ps[0], avg: mean(ps.map((p) => p.avg)), low: Math.min(...ps.map((p) => p.low)), high: Math.max(...ps.map((p) => p.high)), m: ps[0].m === undefined ? undefined : Math.round(mean(ps.map((p) => p.m ?? 0))) }));
}

const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const day = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function SignalLine({ points, view, step, testId }: { points: LinePoint[]; view: "signal" | "distance"; /** Time between two points of an unbroken line. */ step: number; testId: string }) {
  const first = points[0]?.t ?? 0, last = points[points.length - 1]?.t ?? 0;
  // Over days the time offline would leave only thin spikes, so it is left out: the points stand side by side.
  const long = last - first > LONG;
  const { rows, shown } = useMemo(() => {
    const shown = long && points.length > 150 ? hourly(points) : points;
    const out: Row[] = [];
    shown.forEach((p, i) => {
      if (!long && i > 0 && p.t - shown[i - 1].t > step * 2.5) out.push({ x: shown[i - 1].t + step, v: null });
      out.push({ x: long ? i : p.t, v: view === "signal" ? p.avg : p.m ?? null, p });
    });
    return { rows: out, shown };
  }, [points, view, step, long]);
  const values = rows.flatMap((r) => (r.v === null ? [] : [r.v]));
  // Distance lines at 5, 10, 25 … metres, at most five of them.
  const top = Math.max(10, ...(view === "distance" ? values : [])) * 1.1;
  const gap = [5, 10, 25, 50, 100, 250].find((g) => top / g <= 5) ?? 500;
  const domain: [number, number] = view === "signal"
    ? [Math.min(-85, Math.floor((Math.min(...values) - 4) / 5) * 5), Math.max(-45, Math.ceil((Math.max(...values) + 4) / 5) * 5)]
    : [0, Math.ceil(top / gap) * gap];
  const ticks = view === "signal" ? [domain[0], -75, -67, -60, domain[1]] : Array.from({ length: domain[1] / gap + 1 }, (_, i) => i * gap);
  return (
    <>
    <div className="h-60 w-full" data-testid={testId} role="img" aria-label={view === "signal" ? "Signal strength over time" : "Distance over time"}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`${testId}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--hp-chart)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--hp-chart)" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--hp-line-soft)" />
          <XAxis dataKey="x" type="number" scale={long ? "linear" : "time"} allowDecimals={false} domain={long ? [0, Math.max(1, shown.length - 1)] : first === last ? [first - step, last + step] : [first, last]} tickFormatter={(x: number) => (long ? (shown[Math.round(x)] ? day(shown[Math.round(x)].t) : "") : clock(x))} minTickGap={48} tick={{ fontSize: 11, fill: "var(--hp-muted)" }} axisLine={{ stroke: "var(--hp-line)" }} tickLine={false} />
          <YAxis domain={domain} ticks={ticks} width={view === "signal" ? 58 : 44} tickFormatter={(n: number) => (view === "signal" ? ({ [-60]: "Strong", [-67]: "Good", [-75]: "Weak" } as Record<number, string>)[n] ?? "" : `${n} m`)} tick={{ fontSize: 11, fill: "var(--hp-muted)" }} axisLine={false} tickLine={false} />
          {view === "signal" && <ReferenceLine y={-75} stroke={STRENGTH.weak.color} strokeDasharray="4 4" strokeOpacity={0.6} />}
          <Tooltip
            isAnimationActive={false}
            cursor={{ stroke: "var(--hp-line-strong)" }}
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as Row | undefined)?.p : undefined;
              if (!p) return null;
              return (
                <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                  <p className="font-bold text-ink">{day(p.t)}, {clock(p.t)}</p>
                  <p className="mt-0.5 text-ink-2">{STRENGTH[strengthOf(p.avg)].label} · {dbmText(p.avg)}{p.m !== undefined && ` · about ${p.m} m`}</p>
                  {p.high - p.low >= 3 && <p className="text-muted">Between {dbmText(p.low)} and {dbmText(p.high)}</p>}
                  {p.note && <p className="text-muted">{p.note}</p>}
                </div>
              );
            }}
          />
          <Area
            type="monotone" dataKey="v" stroke="var(--hp-chart)" strokeWidth={2} fill={`url(#${testId}-fill)`} baseValue={domain[0]} connectNulls={false} isAnimationActive={false} activeDot={{ r: 4 }}
            // A single reading with nothing beside it has no line, so it gets a dot.
            dot={({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) => {
              const i = index ?? 0;
              const alone = rows[i]?.v != null && rows[i - 1]?.v == null && rows[i + 1]?.v == null;
              return <circle key={i} cx={cx ?? 0} cy={cy ?? 0} r={alone && cy != null ? 3 : 0} fill="var(--hp-chart)" />;
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
    {long && <p className="mt-1 text-xs text-faint">Time offline is left out.</p>}
    </>
  );
}
