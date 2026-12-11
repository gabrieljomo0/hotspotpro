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
        Network size
        <InfoTip label="About network size">
          How many people will be online at the same time. Café or shop: up to 200 · Hotel or venue: up to 500 · Mall or estate: up to 1000 · Community: more than 1000. The recommended hotspot address follows from this.
        </InfoTip>
      </p>
      <div role="radiogroup" aria-label="Users at peak" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PEAK_PLANS.map((tier) => {
          const active = peak === tier.id;
          return (
            <button
              key={tier.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`peak-${tier.id}`}
              onClick={() => onPeak(tier.id)}
              title={TIER_BLURB[tier.id]}
              className={`rounded-xl border-2 px-2.5 py-2.5 text-center ${
                active ? "border-focus bg-soft" : "border-line bg-surface hover:bg-soft-2"
              }`}
            >
              <p className="text-sm font-bold text-ink">{tier.label.replace("Up to ", "")}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
