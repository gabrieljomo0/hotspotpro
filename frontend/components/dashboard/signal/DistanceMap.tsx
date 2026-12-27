"use client";

// The access point in the middle and rings for near, middle and far, with a dot for each phone (or for each place
// one phone was at). The signal tells how far, not in which direction, so the dots are only spread around.

import { useState } from "react";
import { Wifi } from "lucide-react";
import { STRENGTH, ZONES, type Strength, type Zone } from "./signalText";

/** `m` null: connected, but the access point does not say how far (no signal reported). */
export type MapDot = { id: string; m: number | null; strength: Strength | null; label: string; lines: string[]; now?: boolean; href?: string; /** Where they most likely are, in metres. */ range?: { from: number; to: number } };
const SIZE = 320, C = SIZE / 2, R = 146;
/** Room around the rings for the circle of phones whose distance is not known. */
const PAD = 26, OUT = R + 22;
const UNKNOWN = "#64748b";
const colorOf = (d: MapDot) => (d.strength ? STRENGTH[d.strength].color : UNKNOWN);
/** Metres → how far from the middle. Each ring is a third wide, so that near phones do not all lie on top of each other. */
type Edges = [number, number][];
const NEARBY: Edges = [[0, 0.13], [10, 1 / 3 + 0.05], [25, 0.7], [100, 1]];
/** With someone beyond 100 m, as an outdoor access point has: more rings, the last one at the farthest. */
const wide = (most: number): Edges => [[0, 0.13], [10, 0.3], [25, 0.5], [100, 0.75], [[200, 300, 500, 1000, 1500].find((m) => m >= most) ?? most, 1]];
function reach(m: number, edges: Edges) {
  if (m >= edges[edges.length - 1][0]) return R * 0.97;
  const i = Math.max(1, edges.findIndex(([edge]) => m <= edge));
  const [a, ra] = edges[i - 1], [b, rb] = edges[i];
  return R * (ra + ((m - a) / (b - a)) * (rb - ra));
}

export function DistanceMap({ dots, center, testId, onOpen, focus, onPick }: { dots: MapDot[]; center: string; testId: string; onOpen?: (href: string) => void; /** This one alone: the others fade, and the ring they most likely are in is coloured. */ focus?: string | null; onPick?: (id: string) => void }) {
  const [on, setOn] = useState<string | null>(null);
  const r = dots.length > 150 ? 3 : dots.length > 50 ? 4 : 6;
  const most = Math.max(0, ...dots.map((d) => d.m ?? 0));
  const edges = most > 100 ? wide(most) : NEARBY;
  const placed = dots.map((d, i) => { const angle = i * 2.39996 - 1.2, far = d.m === null ? OUT : reach(d.m, edges); return { ...d, x: C + Math.cos(angle) * far, y: C + Math.sin(angle) * far }; });
  const shown = placed.find((d) => d.id === on);
  const alone = focus ? placed.find((d) => d.id === focus) : undefined;
  const band = alone?.range && [reach(alone.range.from, edges), reach(alone.range.to, edges)];
  const act = (d: MapDot) => { if (d.href) onOpen?.(d.href); else onPick?.(d.id); };
  const unknown = dots.some((d) => d.m === null), pad = unknown ? PAD : 0;
  const spot = (n: number) => `${((n + pad) / (SIZE + 2 * pad)) * 100}%`;
  return (
    <figure className="relative mx-auto w-full max-w-[340px]" data-testid={testId} onMouseLeave={() => setOn(null)}>
      <svg viewBox={`${-pad} ${-pad} ${SIZE + 2 * pad} ${SIZE + 2 * pad}`} className="block w-full" role="group" aria-label={`How far the phones are from ${center}`}>
        {[...edges].reverse().slice(0, -1).map(([m, f], i) => (
          <circle key={m} cx={C} cy={C} r={R * f} fill="var(--hp-ink)" fillOpacity={0.025 + i * 0.02} stroke="var(--hp-line-strong)" strokeDasharray={i === 0 ? "4 4" : undefined} />
        ))}
        {unknown && <circle cx={C} cy={C} r={OUT} fill="none" stroke="var(--hp-line-strong)" strokeDasharray="2 5" />}
        {alone && band && <circle cx={C} cy={C} r={(band[0] + band[1]) / 2} fill="none" stroke={colorOf(alone)} strokeOpacity={0.22} strokeWidth={Math.max(6, band[1] - band[0])} data-testid="map-band" />}
        {placed.map((d) => (
          <g key={d.id} opacity={alone && alone.id !== d.id ? 0.18 : 1}>
            {(d.now || d.id === alone?.id) && <circle cx={d.x} cy={d.y} r={r + 5} fill="none" stroke={colorOf(d)} strokeWidth={2} />}
            <circle cx={d.x} cy={d.y} r={d.id === on ? r + 2 : r} fill={colorOf(d)} stroke="var(--hp-surface)" strokeWidth={1.5} />
            <circle
              cx={d.x} cy={d.y} r={Math.max(11, r + 4)} fill="transparent" tabIndex={0} role={d.href ? "link" : onPick ? "button" : "img"} aria-label={[d.label, ...d.lines].join(", ")} data-testid="map-dot"
              className={d.href || onPick ? "cursor-pointer outline-none" : "outline-none"}
              onMouseEnter={() => setOn(d.id)} onFocus={() => setOn(d.id)} onBlur={() => setOn(null)}
              // On a touch screen the first tap shows who it is, the second opens it.
              onPointerUp={(e) => { if (e.pointerType !== "mouse" && on !== d.id) { e.preventDefault(); setOn(d.id); } else act(d); }}
              onKeyDown={(e) => { if (e.key === "Enter") act(d); }}
            />
          </g>
        ))}
        {edges.slice(1, edges === NEARBY ? -1 : undefined).map(([m, f]) => (
          <text key={m} x={C} y={C - R * f + (f === 1 ? 14 : -4)} textAnchor="middle" fontSize={11} fill="var(--hp-muted)" stroke="var(--hp-surface)" strokeWidth={3} paintOrder="stroke" pointerEvents="none">{m} m</text>
        ))}
        <circle cx={C} cy={C} r={14} fill="var(--hp-ink)" pointerEvents="none" />
        <Wifi x={C - 9} y={C - 10} width={18} height={18} color="var(--hp-surface)" pointerEvents="none" />
      </svg>
      {shown && (
        <div className="pointer-events-none absolute z-10 w-max max-w-[210px] rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md" data-testid="map-tip" style={{ left: spot(shown.x), top: spot(shown.y), transform: `translate(${shown.x > C ? "-100%" : "0"}, ${shown.y > C ? "calc(-100% - 12px)" : "12px"})` }}>
          <p className="font-bold text-ink">{shown.label}</p>
          {shown.lines.map((line) => <p key={line} className="text-ink-2">{line}</p>)}
        </div>
      )}
      <figcaption className="mt-2 text-center text-xs text-muted">In the middle: {center}{unknown && <span className="mt-1 flex items-center justify-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: UNKNOWN }} />Outer circle: connected, distance not known</span>}</figcaption>
    </figure>
  );
}

/** Near, middle and far (or strong to weak) as one bar with the numbers beside it. */
export function Shares({ title, parts, testId, unit = "" }: { title: string; parts: { label: string; color: string; count: number }[]; testId: string; /** "%": the counts are not phones, so only their share is shown. */ unit?: "" | "%" }) {
  const total = parts.reduce((n, p) => n + p.count, 0);
  const share = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return (
    <div data-testid={testId}>
      <p className="mb-2.5 text-sm font-bold text-ink">{title}</p>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-soft">
        {parts.map((p) => p.count > 0 && <div key={p.label} style={{ width: `${(p.count / total) * 100}%`, minWidth: 3, background: p.color }} />)}
      </div>
      <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-2">
        {parts.map((p) => (
          <div key={p.label}>
            <dt className="flex items-center gap-1.5 text-xs text-muted"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />{p.label}</dt>
            <dd className="mt-0.5 text-sm font-bold text-ink">{unit === "%" ? `${share(p.count)}%` : <>{p.count} <span className="font-normal text-muted">({share(p.count)}%)</span></>}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
/** "Very far" shows only when someone was. */
export const zoneParts = (zones: Record<Zone, number>) => ZONES.map((z) => ({ ...z, count: zones[z.key] ?? 0 })).filter((z) => z.key !== "beyond" || z.count > 0);
