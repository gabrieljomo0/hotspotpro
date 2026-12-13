"use client";

// A titled list in the same style as the Routers list: column labels on wide screens, then one row per item.
// Clicking a row opens it (controls inside a row, like switches and inputs, keep their own clicks).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { InfoTip } from "./InfoTip";

export type RowListRow = {
  key: string;
  /** Where the row (and its Open button) goes. */
  href?: string;
  cells: ReactNode[];
};

export function RowList({
  icon: Icon,
  title,
  info,
  action,
  columns,
  template,
  rows,
  empty,
  testId,
}: {
  icon: LucideIcon;
  title: string;
  info: string;
  action?: { href: string; label: string };
  /** Column labels, one per cell (the Open column is added on its own). */
  columns: string[];
  /** Tailwind grid template for wide screens, e.g. "lg:grid-cols-[minmax(0,2fr)_1fr_1fr]". Include a last column for Open. */
  template: string;
  rows: RowListRow[];
  empty: string;
  testId: string;
}) {
  const navigate = useRouter();
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid={testId}>
      <header className="flex items-center gap-2 border-b border-line px-5 py-3">
        <Icon size={16} className="text-ink-2" />
        <h2 className="text-sm font-bold text-ink">{title}</h2>
        <span className="rounded-full bg-soft px-2 text-xs font-semibold tabular-nums text-ink-2">{rows.length}</span>
        <InfoTip label={`About ${title.toLowerCase()}`}>{info}</InfoTip>
        {action && (
          <Link href={action.href} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:text-ink hover:underline">
            <Plus size={13} />
            {action.label}
          </Link>
        )}
      </header>

      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted">{empty}</p>
      ) : (
        <>
          <div className={`hidden gap-4 border-b border-line-soft bg-soft/40 px-5 py-2 text-[11px] font-bold uppercase tracking-wide text-faint lg:grid ${template}`}>
            {columns.map((c) => (
              <span key={c}>{c}</span>
            ))}
            <span className="sr-only">Open</span>
          </div>
          <ul className="divide-y divide-line-soft">
            {rows.map((row) => (
              <li
                key={row.key}
                data-testid={`${testId}-row`}
                onClick={row.href ? () => navigate.push(row.href!) : undefined}
                className={`grid grid-cols-1 items-center gap-x-4 gap-y-1.5 px-5 py-3.5 text-sm transition lg:gap-y-0 ${template} ${
                  row.href ? "cursor-pointer hover:bg-soft/50" : ""
                }`}
              >
                {row.cells.map((cell, i) => (
                  <div key={i} className="min-w-0">
                    {i > 0 && <span className="mr-1.5 text-[11px] font-semibold text-faint lg:hidden">{columns[i]}:</span>}
                    {cell}
                  </div>
                ))}
                <div className="flex justify-end">
                  {row.href && (
                    <Link
                      href={row.href}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft"
                    >
                      Open <ChevronRight size={13} />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}

/** Stops a click inside a row (switch, input, button) from opening the row. */
export function NoRowClick({ children }: { children: ReactNode }) {
  return (
    <div onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1.5">
      {children}
    </div>
  );
}

/** A small coloured dot + text, like the status pills on the Routers list. */
export function StatusText({ label, good }: { label: string; good: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${good ? "text-emerald-700" : "text-muted"}`}>
      <span className={`h-2 w-2 rounded-full ${good ? "bg-emerald-500" : "bg-slate-400"}`} />
      {label}
    </span>
  );
}
