"use client";

// The small card beside whatever the mouse is on: what it is, whether it works, its address and who is on it.

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HEALTH_COLOR } from "@/components/dashboard/routers/deviceHealth";
import type { Facts } from "./facts";
import type { Tone } from "./layout";

export const TONE_COLOR: Record<Tone, string> = { on: HEALTH_COLOR.good, off: HEALTH_COLOR.problem, idle: "#94a3b8" };

export function FactRows({ rows, className = "" }: { rows: Facts["rows"]; className?: string }) {
  return (
    <dl className={className}>
      {rows.map(([label, value]) => (
        <div key={label} className="flex gap-3 py-0.5">
          <dt className="w-28 shrink-0 text-muted">{label}</dt>
          <dd className="min-w-0 flex-1 break-words font-semibold text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function HoverCard({ facts, near }: { facts: Facts; near: DOMRect }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // Under it, or above it when there is no room; never off the screen.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const below = near.bottom + 8, above = near.top - height - 8;
    setAt({
      left: Math.max(8, Math.min(near.left, window.innerWidth - width - 8)),
      top: below + height <= window.innerHeight - 8 || above < 8 ? Math.min(below, Math.max(8, window.innerHeight - height - 8)) : above,
    });
  }, [near, facts]);
  return createPortal(
    <div ref={box} role="tooltip" data-testid="map-hover" className="pointer-events-none fixed z-[95] w-80 max-w-[calc(100vw-16px)] rounded-xl border border-line-strong bg-surface p-3 text-xs shadow-lg" style={at ?? { left: 0, top: 0, visibility: "hidden" }}>
      <p className="text-sm font-bold text-ink">{facts.title}</p>
      <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-ink-2"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TONE_COLOR[facts.tone] }} />{facts.status}</p>
      <FactRows rows={facts.rows} />
    </div>,
    document.body,
  );
}
