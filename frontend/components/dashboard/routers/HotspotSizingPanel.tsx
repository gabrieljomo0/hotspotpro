"use client";

// Four small choices for how many people are online at once. The recommended
// address plan comes from that; the Add Router page can still let them pick
// their own IP.

import { InfoTip } from "@/components/dashboard/shared/InfoTip";

import { PEAK_PLANS, type PeakChoice } from "./hotspotSizing";

const TIER_BLURB: Record<PeakChoice, string> = {
  "200": "Café or shop",
  "500": "Hotel or venue",
  "1000": "Mall or estate",
  "1000+": "Community",
};

// Size name and head count shown on each step of the bar.
const TIER_VIEW: Record<PeakChoice, { name: string; count: string; level: number }> = {
  "200": { name: "Small", count: "200", level: 1 },
  "500": { name: "Medium", count: "500", level: 2 },
  "1000": { name: "Large", count: "1,000", level: 3 },
  "1000+": { name: "Extra large", count: "1,000+", level: 4 },
};

/** Four rising bars, filled up to the tier's level. */
function SizeBars({ level, active }: { level: number; active: boolean }) {
  return (
    <span className="flex h-4 items-end gap-[2px]" aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="w-[3px] rounded-sm"
          style={{ height: `${4 + i * 3}px`, background: i <= level ? (active ? "var(--color-ink, #111)" : "#9ca3af") : "#e5e7eb" }}
        />
      ))}
    </span>
  );
}

export function HotspotSizingPanel({
  peak,
  onPeak,
}: {
  peak: PeakChoice;
  onPeak: (peak: PeakChoice) => void;
}) {
  return (
    <div data-testid="hotspot-sizing" className="mt-4">
      <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink">
        How many people online at once?
        <InfoTip label="About network size">
          Pick the most people you expect online at the same time. Small: café or shop, up to 200 · Medium: hotel or venue, up to 500 · Large: mall or estate, up to 1,000 · Extra large: a whole community. The hotspot address is chosen to fit.
        </InfoTip>
      </p>
      <div
        role="radiogroup"
        aria-label="Users at peak"
        className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-soft-2 p-1 sm:grid-cols-4"
      >
        {PEAK_PLANS.map((tier) => {
          const active = peak === tier.id;
          const view = TIER_VIEW[tier.id];
          return (
            <button
              key={tier.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`peak-${tier.id}`}
              onClick={() => onPeak(tier.id)}
              title={TIER_BLURB[tier.id]}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                active ? "bg-surface shadow-sm ring-1 ring-line-strong" : "hover:bg-surface/60"
              }`}
            >
              <SizeBars level={view.level} active={active} />
              <span className="min-w-0 leading-tight">
                <span className={`block text-sm ${active ? "font-bold text-ink" : "font-semibold text-ink-2"}`}>{view.name}</span>
                <span className="block text-xs text-muted">{view.count} users</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
