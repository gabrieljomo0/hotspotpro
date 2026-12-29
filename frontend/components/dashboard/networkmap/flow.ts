// Whether data runs through a port or a device right now. The router counts its ports and its clients every half
// minute; nothing here is guessed: what was not measured stays null and does not move on the map.

import type { Flow, MapDevice, MapPerson, NetworkMapData } from "./layout";

/** Below this it is only the devices saying hello to each other. */
const RUNS = 10_000;
export const runs = (f: Flow | null | undefined): boolean => !!f && f.down + f.up >= RUNS;

const sum = (people: MapPerson[]): Flow | null => {
  const known = people.filter((p) => p.flow);
  return known.length ? known.reduce((n, p) => ({ down: n.down + p.flow!.down, up: n.up + p.flow!.up }), { down: 0, up: 0 }) : null;
};

/** Everyone on a device and on what is behind it. */
function behind(map: NetworkMapData, d: MapDevice): MapPerson[] {
  return [
    ...d.people,
    ...map.shared.filter((s) => s.parent === d.mac).flatMap((s) => s.people),
    ...map.devices.filter((x) => x.parent === d.mac).flatMap((x) => behind(map, x)),
  ];
}

/** `id` as the map names it (see factsOf); "router" is everything from and to the internet. */
export function flowOf(map: NetworkMapData, id: string): Flow | null {
  if (id === "router") {
    const wan = map.ports.filter((p) => p.role === "internet" && p.flow);
    return wan.length ? wan.reduce((n, p) => ({ down: n.down + p.flow!.down, up: n.up + p.flow!.up }), { down: 0, up: 0 }) : null;
  }
  const port = (name: string) => map.ports.find((p) => p.name === name);
  if (id.startsWith("port:") || id.startsWith("x:")) return port(id.slice(id.indexOf(":") + 1))?.flow ?? null;
  if (id === "loose") return sum(map.unplaced);
  const group = map.shared.find((s) => id === `s:${s.id}`);
  if (group) return sum(group.people);
  const d = map.devices.find((x) => id === `d:${x.mac}`);
  if (!d || d.state !== "on") return null;
  const p = port(d.port);
  // Alone on its cable: all that goes through the port goes through it.
  const alone = !d.parent && p && !p.people.length && !p.waiting.length && map.devices.filter((x) => x.port === d.port && !x.parent).length === 1 && !map.shared.some((s) => s.port === d.port && !s.parent);
  return (alone && p.flow) || sum(behind(map, d));
}

/** The clients straight on a port, without the devices on it. */
export const crowdFlow = (map: NetworkMapData, pick: string): Flow | null => {
  const port = pick.startsWith("port:") ? map.ports.find((p) => p.name === pick.slice(5)) : null;
  return port ? sum(port.people) ?? (map.devices.some((d) => d.port === port.name) ? null : port.flow ?? null) : flowOf(map, pick);
};

/** "3.4 Mbps", "850 kbps" */
export const speedText = (bps: number): string => (bps >= 1e9 ? `${(bps / 1e9).toFixed(1)} Gbps` : bps >= 1e6 ? `${(bps / 1e6).toFixed(bps < 1e8 ? 1 : 0)} Mbps` : `${Math.round(bps / 1000)} kbps`);
export type SpeedLimit = { down: number; up: number; slowed: boolean };
/** "42% of 5 Mbps": the measured download against what the package allows now. Null: no limit to compare with. */
export const shareText = (f: Flow, limit: SpeedLimit | undefined | null): string | null => (limit && limit.down > 0 ? `${Math.round((f.down / (limit.down * 1e6)) * 100)}% of ${limit.down} Mbps` : null);
export const flowText = (f: Flow): string => (runs(f) ? `${speedText(f.down)} down, ${speedText(f.up)} up` : "Nothing right now");
/** Seconds one dot takes to the next: the more data, the faster. */
export const pace = (f: Flow): number => (f.down + f.up >= 2e7 ? 0.45 : f.down + f.up >= 2e6 ? 0.8 : 1.4);
/** Has this router told how much goes through it? */
export const measured = (map: NetworkMapData): boolean => map.ports.some((p) => p.flow);
