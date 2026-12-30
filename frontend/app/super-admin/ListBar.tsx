"use client";

// The top of every list in super admin: the search with the dates (or another choice) in the right corner,
// and right under it what the list can be cut down to: groups with their counts, or a small filter form.

import type { ReactNode } from "react";
import { Search } from "lucide-react";

import { inputClass } from "./ui";

export type Pill<T extends string> = { id: T; label: string; count?: number };

export function ListBar<T extends string>({ query, onQuery, placeholder, pills, value, onPick, form, testId = "filter", children }: {
  /** Without a search: only the groups. */
  query?: string;
  onQuery?: (v: string) => void;
  placeholder?: string;
  pills?: Pill<T>[];
  value?: T;
  onPick?: (id: T) => void;
  /** Used instead of the groups. */
  form?: ReactNode;
  /** Each group button is found as `${testId}-${id}`. */
  testId?: string;
  /** The right corner. */
  children?: ReactNode;
}) {
  return (
    <div className="mb-4 space-y-3" data-testid="list-bar">
      {onQuery && <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-faint" />
          <input value={query ?? ""} onChange={(e) => onQuery(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={`${inputClass} pl-9`} />
        </div>
        {children && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{children}</div>}
      </div>}
      {form}
      {pills && <div className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {pills.map((p) => (
          <button
            key={p.id}
            type="button"
            data-testid={`${testId}-${p.id}`}
            aria-pressed={value === p.id}
            onClick={() => onPick?.(p.id)}
            className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${value === p.id ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-surface text-ink-2 hover:bg-soft"}`}
          >
            {p.label} <span className={`tabular-nums ${value === p.id ? "opacity-70" : "text-faint"}`}>{p.count}</span>
          </button>
        ))}
      </div>}
    </div>
  );
}
