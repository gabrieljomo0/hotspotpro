"use client";

// A section that opens and closes: the title row is always shown, the table only when wanted.

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

export function Fold({ title, subtitle, open, count, right, testId, children }: { title: string; subtitle?: string; open?: boolean; count?: number; right?: ReactNode; testId?: string; children: ReactNode }) {
  return (
    <details open={open} data-testid={testId} className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 hover:bg-soft [&::-webkit-details-marker]:hidden">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            {title}
            {count !== undefined && <span className="rounded-full bg-soft px-2 text-xs font-semibold text-muted">{count}</span>}
          </h3>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {right}
          <ChevronDown size={18} className="text-muted transition group-open:rotate-180" />
        </div>
      </summary>
      <div className="border-t border-line-soft">{children}</div>
    </details>
  );
}
