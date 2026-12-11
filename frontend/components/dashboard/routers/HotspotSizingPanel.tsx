"use client";

// Four small choices for how many people are online at once. The recommended
// address plan comes from that; the Add Router page can still let them pick
// their own IP.

import { Check, Coffee, Hotel, Store, Users } from "lucide-react";

import { InfoTip } from "@/components/dashboard/shared/InfoTip";

import { PEAK_PLANS, parseLanIp, type PeakChoice } from "./hotspotSizing";

const TIER_BLURB: Record<PeakChoice, string> = {
  "200": "Café or shop",
  "500": "Hotel or venue",
  "1000": "Mall or estate",
  "1000+": "Community",
};

const TIER_ICON: Record<PeakChoice, typeof Coffee> = { "200": Coffee, "500": Hotel, "1000": Store, "1000+": Users };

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
          Each card is an address range. The number is exactly how many IP addresses the router can hand out to phones and laptops at the same time (/24 suits a café or shop, /23 a hotel, /22 a mall or estate, /16 a whole community). Hover a card to see the range.
        </InfoTip>
      </p>
      <div role="radiogroup" aria-label="Users at peak" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PEAK_PLANS.map((tier) => {
          const active = peak === tier.id;
          const Icon = TIER_ICON[tier.id];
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
              className={`relative flex flex-col items-center rounded-xl border-2 bg-surface px-2 py-3 text-center transition ${
                active ? "border-primary" : "border-line hover:border-line-strong"
              }`}
            >
              {active && (
                <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-on-primary">
                  <Check size={10} strokeWidth={3} />
                </span>
              )}
              <Icon size={20} className={active ? "text-ink" : "text-muted"} aria-hidden />
              <span className="mt-1.5 text-xl font-bold leading-none text-ink">{pool ? pool.count.toLocaleString("en-US") : "—"}</span>
              <span className="mt-1 text-xs text-muted">IPs</span>
              <span className={`mt-1.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${active ? "bg-primary text-on-primary" : "bg-soft text-ink-2"}`}>
                /{pool?.prefix ?? ""}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
