// Shared look for the package form: two boxes, "Fill these" (green) and
// "Optional" (plain); the numbered sections sit inside them, split by thin lines.

import type { ReactNode } from "react";
import { InfoTip } from "../shared/InfoTip";

export function GroupBox({ must, children, testId, note }: { must: boolean; children: ReactNode; testId?: string; note?: string }) {
  return (
    <div
      data-testid={testId}
      data-must={must ? "yes" : "no"}
      className={`rounded-2xl px-4 pb-2 pt-3 md:px-5 ${
        must ? "border-2 border-[#16a34a] bg-[rgba(22,163,74,0.06)]" : "border-2 border-line bg-surface"
      }`}
    >
      <div className="mb-1 flex items-center gap-2">
        {must ? (
          <span className="rounded-full bg-[#16a34a] px-3 py-1 text-xs font-bold text-white">Fill these</span>
        ) : (
          <span className="rounded-full bg-soft px-3 py-1 text-xs font-bold text-muted">Optional</span>
        )}
        <span className="text-xs text-muted">{note ?? (must ? "Every package needs these." : "Change only if you need to.")}</span>
      </div>
      <div className={`divide-y ${must ? "divide-[rgba(22,163,74,0.25)]" : "divide-line-soft"}`}>{children}</div>
    </div>
  );
}

export function StepDot({ step, must }: { step: number; must: boolean }) {
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
        must ? "bg-[#16a34a] text-white" : "bg-soft text-ink-2"
      }`}
    >
      {step}
    </span>
  );
}

/** Number, title and (i) at the top of a section. `right` sits at the far end. */
export function SectionHead({ step, must, title, info, right }: { step: number; must: boolean; title: string; info?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <StepDot step={step} must={must} />
      <h3 className="text-base font-bold text-ink">{title}</h3>
      {info && <InfoTip label={`About ${title.toLowerCase()}`}>{info}</InfoTip>}
      {right && <span className="ml-auto">{right}</span>}
    </div>
  );
}

/** A short note shown when the pointer is over (or focus is on) the wrapped item. */
export function HoverNote({ note, children }: { note: string; children: ReactNode }) {
  return (
    <span className="group relative flex">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-48 -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-center text-xs font-medium text-surface shadow-lg group-focus-within:block group-hover:block"
      >
        {note}
      </span>
    </span>
  );
}
