"use client";

// The lines of every form of the map. Dots run along a line while data runs through it, and only then.

import { useId } from "react";
import { pace, runs } from "./flow";
import { TONE_COLOR as COLOR } from "./HoverCard";
import type { Flow, Wire } from "./layout";

const STEP = 22;
const CSS = `@keyframes nm-flow{to{stroke-dashoffset:-${STEP}}}.nm-flow{stroke-dasharray:.1 ${STEP - 0.1};animation:nm-flow linear infinite}@media (prefers-reduced-motion:reduce){.nm-flow{animation:none}}`;

/** `strong`: the way that is lit up, drawn thick and last. `faded`: the others step back. */
export function Wires({ width, height, wires, strong, faded, flow, arrows = true }: { width: number; height: number; wires: Wire[]; strong: Set<string> | null; faded: boolean; flow: (to: string) => Flow | null; arrows?: boolean }) {
  const mark = useId().replace(/[^a-zA-Z0-9]/g, "");
  // The faded lines fade together, so where they overlap they are not darker.
  const layers = [wires.filter((w) => !strong?.has(w.to)), wires.filter((w) => strong?.has(w.to))];
  return (
    <svg width={width} height={height} className="pointer-events-none absolute inset-0" aria-hidden>
      <style>{CSS}</style>
      <defs>
        {(["on", "off", "idle"] as const).map((t) => (
          <marker key={t} id={`${mark}-${t}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" fill={COLOR[t]} /></marker>
        ))}
      </defs>
      {layers.map((some, top) => (
        <g key={top} className={!top && faded ? "opacity-30" : ""}>
          {some.map((w) => {
            const on = top === 1, f = w.tone === "on" ? flow(w.to) : null, moving = runs(f);
            return (
              <g key={w.id} fill="none" strokeLinejoin="round">
                <path data-testid="map-arrow" data-to={w.to} data-guess={w.guess} data-tone={w.tone} data-lit={on} data-moving={moving} d={w.d} stroke={COLOR[w.tone]} strokeWidth={on ? 4 : 2} strokeDasharray={w.guess ? "6 5" : undefined} markerEnd={arrows ? `url(#${mark}-${w.tone})` : undefined} />
                {moving && f && <path d={w.d} stroke={COLOR.on} strokeWidth={on ? 9 : 7} strokeLinecap="round" className="nm-flow" style={{ /* Lines that share a piece run at one speed, so their dots fall together. */ animationDuration: arrows ? "1s" : `${pace(f)}s`, animationDirection: !arrows && f.up > f.down ? "reverse" : "normal" }} />}
              </g>
            );
          })}
        </g>
      ))}
    </svg>
  );
}
