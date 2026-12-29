// What is known about one thing on the map, as short lines: shown when the mouse is on it, and under the map when it is tapped.

import { isLost, KIND_LABEL, lineText, lineTone, type MapPerson, type NetworkMapData, onlineOf, onPort, realLines, spareLine, type Tone, toneOf } from "./layout";
import { flowOf, flowText } from "./flow";
import { accessText } from "./access";
import { clients } from "./tiles";
import { farText, heard, mostly } from "./signals";

export type Facts = { title: string; tone: Tone; status: string; rows: [string, string][] };

export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const NO_IP = "Not reported yet";

/** "3.4 Mbps down, 0.4 Mbps up"; no row where it is not measured. */
const data = (map: NetworkMapData, id: string): [string, string][] => { const f = flowOf(map, id); return f ? [["Data now", flowText(f)]] : []; };

const crowd = (all: MapPerson[], total = all.length, active = onlineOf(all)): [string, string][] => {
  const h = heard(all);
  return [["Clients", clients(active, total)], ...(all.length ? [["Internet", accessText(all)] as [string, string]] : []), ...(h.known ? [["Signal", mostly(h)] as [string, string]] : []), ...(h.about !== null ? [["Distance", farText(h)] as [string, string]] : [])];
};

/** `id` as the map names it: port:ether1, d:MAC, s:shared, x:ether3, loose, router. */
export function factsOf(map: NetworkMapData, id: string, routerName: string): Facts | null {
  if (id === "router") {
    return {
      title: routerName, tone: map.routerOnline ? "on" : map.byLogins ? "idle" : "off", status: map.routerOnline ? "Online" : map.byLogins ? "Quiet" : "Offline",
      rows: [...(map.model ? [["Model", map.model] as [string, string]] : []), ...(map.lanIp ? [["IP address", map.lanIp] as [string, string]] : []), ["Ports in use", `${map.ports.filter((p) => p.up).length} of ${map.ports.length}`], ["Clients", clients(map.active, map.online + map.waiting)], ...data(map, id)],
    };
  }
  const device = map.devices.find((d) => id === `d:${d.mac}`);
  if (device) {
    const front = device.parent ? map.devices.find((d) => d.mac === device.parent) : null;
    return {
      title: device.name, tone: toneOf(device.state), status: { on: "Working", off: "Off", cut: "Cut off", unknown: "Not checked" }[device.state],
      rows: [
        ["What it is", [KIND_LABEL[device.kind], device.model || device.brand].filter(Boolean).join(", ")],
        ["IP address", device.ip || NO_IP],
        ["Connected to", `${device.port || "Port not known"}${front ? `, through ${front.name}` : ""}`],
        ...(device.state === "off" || device.state === "cut" ? [["Problem", device.note] as [string, string]] : crowd([...device.people, ...device.waiting], device.total + device.waitingTotal, device.active)),
        ...data(map, id),
      ],
    };
  }
  const name = id.startsWith("port:") ? id.slice(5) : id.startsWith("x:") ? id.slice(2) : "";
  const port = map.ports.find((p) => p.name === name);
  const line = realLines(map).find((l) => l.port === name);
  if (line) {
    return {
      title: `${line.label} on ${line.port}`, tone: lineTone(line), status: lineText(line),
      rows: [
        ["IP address", line.ip || port?.ip || (line.state === "up" || !line.state ? NO_IP : "None")],
        ...(line.gateway ? [["Provider's box", line.gateway] as [string, string]] : []),
        ...(port?.up && port.rate ? [["Cable speed", port.rate] as [string, string]] : []),
        ...(line.since ? [["Since", when(line.since)] as [string, string]] : []),
        ...data(map, `port:${name}`),
      ],
    };
  }
  if (port) {
    const spare = spareLine(map, port.name);
    const up = map.routerOnline ? port.up : null;
    const direct = map.devices.filter((d) => d.port === port.name && !d.parent);
    const { people, waiting } = onPort(map, port);
    const lost = isLost(map, port);
    return {
      title: port.name, tone: up ? "on" : lost ? "off" : "idle",
      status: up ? (port.wifi ? "Wi-Fi in use" : `Connected${port.rate ? ` at ${port.rate}` : ""}`) : lost ? "No signal" : port.wifi && map.routerOnline ? "Nobody on this Wi-Fi" : up === false ? "Nothing connected" : "Not checked",
      rows: [
        ...(up && direct.length ? [["What is on it", direct.map((d) => d.name).join(", ")] as [string, string]] : up && !port.wifi && !people.length && !waiting.length && port.role !== "internet" ? [["What is on it", "A device that does not say what it is"] as [string, string]] : []),
        ...(port.ip ? [["IP address", port.ip] as [string, string]] : up && port.role === "internet" ? [["IP address", NO_IP] as [string, string]] : up && map.lanIp && port.role === "network" ? [["Router's address here", map.lanIp] as [string, string]] : []),
        ...(up && port.role !== "internet" ? crowd([...people, ...waiting]) : []),
        ...(up ? data(map, `port:${name}`) : []),
        ...(spare ? [["Kept for", `${spare.label}, which is not connected`] as [string, string]] : port.role === "admin" ? [["Kept for", "You, to manage the router"] as [string, string]] : []),
      ],
    };
  }
  const group = map.shared.find((s) => id === `s:${s.id}`);
  if (group) return { title: `On one of ${group.among.length} access points`, tone: "on", status: group.among.map((m) => map.devices.find((d) => d.mac === m)?.name ?? m).join(", "), rows: crowd([...group.people, ...group.waiting]) };
  if (id === "loose" && map.unplaced.length) return { title: "Port not reported", tone: "idle", status: "Signed in, but the router did not say on which port", rows: crowd(map.unplaced) };
  return null;
}
