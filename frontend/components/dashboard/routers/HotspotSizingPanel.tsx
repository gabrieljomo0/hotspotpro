"use client";

// Four small choices for how many people are online at once. The recommended
// address plan comes from that; the Add Router page can still let them pick
// their own IP.

import { InfoTip } from "@/components/dashboard/shared/InfoTip";

import { PEAK_PLANS, parseLanIp, type PeakChoice } from "./hotspotSizing";

const TIER_BLURB: Record<PeakChoice, string> = {
  "200": "Café or shop",
  "500": "Hotel or venue",
  "1000": "Mall or estate",
  "1000+": "Community",
};

/** Exact addresses the router's DHCP pool hands out for a plan (gateway range .1-.9 and broadcast excluded). */
function poolOf(lanIp: string) {
  const parsed = parseLanIp(lanIp);
  if ("error" in parsed) return null;
  const toInt = (ip: string) => ip.split(".").reduce((n, o) => n * 256 + Number(o), 0);
  return { prefix: parsed.prefix, count: toInt(parsed.poolEnd) - toInt(parsed.poolStart) + 1, start: parsed.poolStart, end: parsed.poolEnd };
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
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
        Address range for devices
        <InfoTip label="About network size">
          Each card is an address range. The number is exactly how many IP addresses (IPs) the router can hand out to phones and laptops at the same time (/24 suits a café or shop, /23 a hotel, /22 a mall or estate, /16 a whole community). Hover a card to see the range.
        </InfoTip>
      </p>
      <div role="radiogroup" aria-label="Users at peak" className="grid grid-cols-4 gap-1.5">
        {PEAK_PLANS.map((tier) => {
          const active = peak === tier.id;
          const pool = poolOf(tier.lanIp);
          return (
            <button
              key={tier.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`peak-${tier.id}`}
              onClick={() => onPeak(tier.id)}
              title={pool ? `${TIER_BLURB[tier.id]} · ${pool.start} – ${pool.end}` : TIER_BLURB[tier.id]}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-1.5 py-1.5 text-center transition ${
                active ? "border-primary bg-primary text-on-primary" : "border-line bg-surface text-ink-2 hover:border-line-strong"
              }`}
            >
              <span className="text-sm font-bold leading-none">{pool ? pool.count.toLocaleString("en-US") : "—"}</span>
              <span className={`font-mono text-[11px] leading-none ${active ? "opacity-80" : "text-muted"}`}>/{pool?.prefix ?? ""}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
