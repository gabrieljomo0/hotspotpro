"use client";

// How well the people on the map receive the Wi-Fi: counted for one device, one port or the whole router.

import { DISTANCE_TIP, STRENGTH, strengthOf, zoneOf, type Strength, type Zone } from "@/components/dashboard/signal/signalText";
import { Shares, zoneParts } from "@/components/dashboard/signal/DistanceMap";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import type { MapPerson } from "./layout";

const ORDER: Strength[] = ["strong", "good", "fair", "weak"];
export type Heard = { known: number; strength: Record<Strength, number>; zones: Record<Zone, number>; /** Metres, on average. */ about: number | null; farthest: number | null };

export const strengthOfPerson = (p: MapPerson): Strength | null => (Number(p.signal) ? strengthOf(Number(p.signal)) : null);

export function heard(people: MapPerson[]): Heard {
  const out: Heard = { known: 0, strength: { strong: 0, good: 0, fair: 0, weak: 0 }, zones: { near: 0, middle: 0, far: 0, beyond: 0 }, about: null, farthest: null };
  const metres: number[] = [];
  for (const p of people) {
    const s = strengthOfPerson(p);
    if (!s) continue;
    out.known += 1;
    out.strength[s] += 1;
    if (p.distance) {
      metres.push(p.distance.about);
      out.zones[zoneOf(p.distance.about)] += 1;
    }
  }
  if (metres.length) { out.about = Math.round(metres.reduce((a, b) => a + b, 0) / metres.length); out.farthest = Math.max(...metres); }
  return out;
}

/** "Mostly strong (6 of 9)": how the most people of a group receive the Wi-Fi. */
export function mostly(h: Heard): string {
  if (!h.known) return "";
  const top = [...ORDER].sort((a, b) => h.strength[b] - h.strength[a])[0];
  return `${h.strength[top] === h.known ? "All" : h.strength[top] * 2 > h.known ? "Mostly" : "Mixed, most often"} ${STRENGTH[top].label.toLowerCase()} (${h.strength[top]} of ${h.known})`;
}
export const farText = (h: Heard) => (h.about === null ? "" : `About ${h.about} m on average, farthest ${h.farthest} m`);

/** The four strengths as one thin bar. */
export function SignalBar({ h, className = "" }: { h: Heard; className?: string }) {
  return (
    <span className={`flex h-1 gap-px overflow-hidden rounded-full bg-soft ${className}`} title={ORDER.filter((s) => h.strength[s]).map((s) => `${h.strength[s]} ${STRENGTH[s].label.toLowerCase()}`).join(", ")} data-testid="map-signal-bar">
      {ORDER.map((s) => h.strength[s] > 0 && <span key={s} style={{ width: `${(h.strength[s] / h.known) * 100}%`, background: STRENGTH[s].color }} />)}
    </span>
  );
}

/** Distance and strength of a group of people, side by side. */
export function SignalShares({ people, narrow }: { people: MapPerson[]; narrow?: boolean }) {
  const h = heard(people);
  if (!people.length) return null;
  if (!h.known) return <p className="flex items-center gap-1.5 text-sm text-muted" data-testid="map-signal-none">Distance and signal are not reported here. <InfoTip label="Why">Only a MikroTik knows them: its own Wi-Fi, or a MikroTik access point that runs the copied command. Other brands do not tell the router how strong a phone&apos;s signal is.</InfoTip></p>;
  return (
    <div className={`grid gap-x-10 gap-y-4 ${narrow ? "" : "sm:grid-cols-2"}`} data-testid="map-signal">
      {h.known > 1 && <p className="text-sm font-semibold text-ink col-span-full" data-testid="map-mostly">{mostly(h)}{h.about !== null && <span className="font-normal text-ink-2"> · {farText(h)}</span>}</p>}
      <Shares title={h.known < people.length ? `Distance (${h.known} of ${people.length} known)` : "Distance"} parts={zoneParts(h.zones)} testId="map-distance" />
      <Shares title="Signal strength" parts={ORDER.map((s) => ({ label: STRENGTH[s].label, color: STRENGTH[s].color, count: h.strength[s] }))} testId="map-strength" />
    </div>
  );
}
export { DISTANCE_TIP };
