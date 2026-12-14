"use client";

// Revenue Overview: one chart box. A "Show" switch picks which chart is drawn, so the page
// has one chart instead of a wall of them. Every chart follows the page's date / site / router / agent picker.

import { useState, type ReactNode } from "react";

export type ChartView = { id: string; label: string; node: ReactNode };

export function ChartHub({ views }: { views: ChartView[] }) {
  const [view, setView] = useState(views[0]?.id ?? "");
  const current = views.find((v) => v.id === view) ?? views[0];
  return (
    <section data-testid="chart-hub" className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-line-soft bg-soft px-4 py-2.5 print:hidden">
        <span className="text-[11px] font-bold uppercase tracking-wider text-faint">Show</span>
        <div role="tablist" aria-label="Which chart" className="flex flex-wrap gap-1">
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={v.id === current?.id}
              data-testid={`chart-view-${v.id}`}
              onClick={() => setView(v.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                v.id === current?.id ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
      {/* The charts were separate cards; inside the box they lose their own frame. */}
      <div className="[&_.rounded-2xl]:rounded-none [&_.rounded-2xl]:border-0 [&_.rounded-2xl]:shadow-none [&_article]:mb-0">{current?.node}</div>
    </section>
  );
}
