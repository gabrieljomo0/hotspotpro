// Small pieces that every form of the map shares.

import { HardDrive, Network, RadioTower, Router as RouterIcon, Wifi } from "lucide-react";
import type { HealthLevel } from "@/components/dashboard/routers/deviceHealth";
import { TONE_COLOR as COLOR } from "./HoverCard";
import type { Crowd, DeviceKind, MapDevice, MapPerson, NetworkMapData, Tone } from "./layout";
import { heard } from "./signals";

export const ICON: Record<DeviceKind, typeof Wifi> = { ap: Wifi, link: RadioTower, switch: Network, router: RouterIcon, other: HardDrive };
/** Green = on and working, red = off or cut off, grey = cannot be checked. */
export const stateLevel = (s: MapDevice["state"]): HealthLevel => (s === "on" ? "good" : s === "unknown" ? "off" : "problem");
export const STATE_LABEL: Record<MapDevice["state"], string> = { on: "On", off: "Off", cut: "Cut off", unknown: "Not checked" };
/** Light green = working, red = not working. */
export const paint = (tone: Tone) => (tone === "idle" ? {} : { borderColor: tone === "off" ? COLOR.off : `${COLOR.on}80`, backgroundImage: `linear-gradient(${COLOR[tone]}18, ${COLOR[tone]}18)` });
/** "4 online", or "3 of 5 online" when others are connected too. Online is what Active Users counts. */
export const clients = (active: number, n: number) => (n > active ? `${active} of ${n} online` : `${active} online`);

/** "10 of 12 online · about 14 m · 3 weak" */
export function Crowded({ all, active, n, behind }: { all: MapPerson[]; active: number; n: number; behind?: boolean }) {
  const h = heard(all);
  return (
    <>
      <span className="tabular-nums text-ink-2">{clients(active, n)}</span>{behind && " behind it"}
      {h.about !== null && <span className="tabular-nums"> · ~{h.about} m</span>}
      {h.strength.weak > 0 && <span className="is-off font-semibold tabular-nums"> · {h.strength.weak} weak</span>}
    </>
  );
}

/** Where a group of clients that is not on one device is. */
export const crowdName = (map: NetworkMapData, pick: string, crowd: Crowd): string =>
  crowd.among ? `On one of ${crowd.among.length} access points` : pick === "loose" ? "Port not reported" : map.byLogins ? "Signed in here" : map.ports.some((p) => p.wifi && `port:${p.name}` === pick) ? "Router's own Wi-Fi" : "Straight on this port";
