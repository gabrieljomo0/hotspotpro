"use client";

import type { LucideIcon } from "lucide-react";

/** Two or three looks of the same thing, one of them chosen (Line / Bar, List / Cards). */
export function ChoiceSwitch<T extends string>({ label, value, options, onPick, testId }: { label: string; value: T; options: ReadonlyArray<{ key: T; label: string; Icon: LucideIcon }>; onPick: (next: T) => void; testId: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-line bg-surface p-0.5">
      {options.map(({ key, label: text, Icon }) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          data-testid={`${testId}-${key}`}
          onClick={() => onPick(key)}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${value === key ? "bg-primary text-on-primary" : "text-muted hover:bg-soft"}`}
        >
          <Icon size={14} /> {text}
        </button>
      ))}
    </div>
  );
}
