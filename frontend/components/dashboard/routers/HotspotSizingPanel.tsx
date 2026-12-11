"use client";

// Four small choices for how many people are online at once. The recommended
// address plan comes from that; the Add Router page can still let them pick
// their own IP.

import { Check, Coffee, Hotel, Store, Users } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";

import { PEAK_PLANS, type PeakChoice } from "./hotspotSizing";

const TIER_BLURB: Record<PeakChoice, string> = {
  "200": "Café or shop",
  "500": "Hotel or venue",
  "1000": "Mall or estate",
  "1000+": "Community",
};

// Size name, head count and picture shown on each card.
const TIER_VIEW: Record<PeakChoice, { name: string; count: string; Icon: typeof Coffee }> = {
  "200": { name: "Small", count: "200", Icon: Coffee },
  "500": { name: "Medium", count: "500", Icon: Hotel },
  "1000": { name: "Large", count: "1,000", Icon: Store },
  "1000+": { name: "Extra large", count: "1,000+", Icon: Users },
};

export function HotspotSizingPanel({
  peak,
  onPeak,
}: {
  peak: PeakChoice;
  onPeak: (peak: PeakChoice) => void;
}) {
  return (
    <div data-testid="hotspot-sizing" className="mt-4">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
        How many people online at once?
        <InfoTip label="About network size">
          Pick the most people you expect online at the same time. Small: café or shop, up to 200 · Medium: hotel or venue, up to 500 · Large: mall or estate, up to 1,000 · Extra large: a whole community. The hotspot address is chosen to fit.
        </InfoTip>
      </p>
      <div role="radiogroup" aria-label="Users at peak" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PEAK_PLANS.map((tier) => {
          const active = peak === tier.id;
          const { name, count, Icon } = TIER_VIEW[tier.id];
          return (
            <button
              key={tier.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`peak-${tier.id}`}
              onClick={() => onPeak(tier.id)}
              title={TIER_BLURB[tier.id]}
              className={`relative flex flex-col items-center rounded-xl border-2 bg-surface px-2 py-3 text-center transition ${
                active ? "border-primary" : "border-line hover:border-line-strong"
              }`}
            >
              {active && (
                <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-on-primary">
                  <Check size={10} strokeWidth={3} />
                </span>
              )}
              <Icon size={22} className={active ? "text-ink" : "text-muted"} aria-hidden />
              <span className="mt-1.5 text-xl font-bold leading-none text-ink">{count}</span>
              <span className="mt-1 text-xs text-muted">{name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
