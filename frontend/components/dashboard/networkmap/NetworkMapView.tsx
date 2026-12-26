"use client";

// The drawing itself: internet, router, its ports in use, and every device with how many people are on it, how far
// they are and how strong their signal is.

import { useEffect, useMemo, useRef, useState } from "react";
import { Cable, Cloud, Globe, HardDrive, Network, RadioTower, Router as RouterIcon, Users, Wifi } from "lucide-react";
import { HEALTH_COLOR, type HealthLevel } from "@/components/dashboard/routers/deviceHealth";
import { StatusLight } from "@/components/dashboard/routers/StatusLight";
import { CLOUD, deviceText, drawMap, isLost, KIND_LABEL, LINE_H, LINE_W, lineText, lineTone, type DeviceKind, type MapDevice, type MapPerson, type MapPort, type NetworkMapData, personText, PORT_H, PORT_W, ROUTER_H, ROUTER_W, type Tone, toneOf } from "./layout";
import { heard, SignalBar } from "./signals";

const ICON: Record<DeviceKind, typeof Wifi> = { ap: Wifi, link: RadioTower, switch: Network, router: RouterIcon, other: HardDrive };
/** Green = on and working, red = off or cut off, grey = cannot be checked. */
export const stateLevel = (s: MapDevice["state"]): HealthLevel => (s === "on" ? "good" : s === "unknown" ? "off" : "problem");
export const STATE_LABEL: Record<MapDevice["state"], string> = { on: "On", off: "Off", cut: "Cut off", unknown: "Not checked" };
const COLOR: Record<Tone, string> = { on: HEALTH_COLOR.good, off: HEALTH_COLOR.problem, idle: "#94a3b8" };
/** Only what is wrong is coloured in: that is what the eye should find first. */
const paint = (tone: Tone) => (tone === "off" ? { borderColor: COLOR.off, backgroundImage: `linear-gradient(${COLOR.off}18, ${COLOR.off}18)` } : {});
const people = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

/** "12 clients · about 14 m · 3 weak" */
function Crowded({ all, n, behind }: { all: MapPerson[]; n: number; behind?: boolean }) {
  const h = heard(all);
  return (
    <>
      <span className="tabular-nums text-ink-2">{people(n)}</span>{behind && " behind it"}
      {h.about !== null && <span className="tabular-nums"> · ~{h.about} m</span>}
      {h.strength.weak > 0 && <span className="is-off font-semibold tabular-nums"> · {h.strength.weak} weak</span>}
    </>
  );
}

export function NetworkMapView({ map, routerName, picked, onPick, query }: { map: NetworkMapData; routerName: string; picked: string | null; onPick: (id: string) => void; query: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(1000);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setRoom(Math.round(el.clientWidth / 20) * 20));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const draw = useMemo(() => drawMap(map, room), [map, room]);
  const q = query.trim().toLowerCase();
  // Searching lights up what was found and the way to it.
  const lit = useMemo(() => {
    if (!q) return null;
    const on = new Set<string>();
    for (const b of draw.boxes) {
      const crowd = b.type === "device" ? b.device : b.crowd;
      const hit = (b.type === "device" && deviceText(b.device).includes(q)) || [...crowd.people, ...crowd.waiting].some((p) => personText(p).includes(q));
      for (let id: string | undefined = hit ? b.id : undefined; id; id = draw.parentOf.get(id)) on.add(id);
    }
    for (const p of map.ports) if (p.name.toLowerCase() === q) on.add(`port:${p.name}`);
    for (const { line } of draw.lines) if (line.label.toLowerCase().includes(q)) on.add(`port:${line.port}`);
    return on;
  }, [draw, map, q]);
  // People known to be on one of several access points: those do not show a count of their own.
  const sharing = new Set(map.shared.flatMap((s) => s.among));
  const dim = (...ids: string[]) => (lit && !ids.some((id) => lit.has(id)) ? "opacity-25" : "");
  const ring = (id: string) => (picked === id ? "border-focus ring-1 ring-focus" : "border-line hover:border-line-strong");
  const portTitle = (port: MapPort, up: boolean | null) => `${port.name}: ${up === null ? "not checked" : up ? (port.wifi ? "Wi-Fi in use" : `cable in${port.rate ? `, ${port.rate}` : ""}`) : "nothing plugged in, or no power at the other end"}`;

  return (
    <div ref={frame} className="overflow-x-auto" data-testid="network-map" tabIndex={0} aria-label={`Network map of ${routerName}`}>
      <div className="relative" style={{ width: draw.width, height: draw.height }}>
        {draw.frames.map((f) => <div key={f.id} className="absolute rounded-2xl border border-line-soft bg-soft/60" style={{ left: f.x, top: f.y, width: f.w, height: f.h }} data-testid="map-group" />)}
        <svg width={draw.width} height={draw.height} className="pointer-events-none absolute inset-0" aria-hidden>
          {draw.wires.map((w) => (
            <path key={w.id} data-testid="map-arrow" data-to={w.to} data-guess={w.guess} data-tone={w.tone} className={dim(w.to, ...(w.all ?? []))} d={w.d} fill="none" stroke={COLOR[w.tone]} strokeWidth={2} strokeLinecap="round" strokeDasharray={w.guess ? "5 4" : undefined} />
          ))}
        </svg>

        <div className="absolute grid place-items-center rounded-full border border-line bg-surface text-ink" style={{ left: draw.cloud.x, top: draw.cloud.y - CLOUD / 2, width: CLOUD, height: CLOUD }} role="img" aria-label="Internet" title="Internet"><Cloud size={20} /></div>

        {draw.lines.map(({ line, x, y }) => {
          const id = `port:${line.port}`, tone = lineTone(line);
          return (
            <button key={line.port} type="button" data-testid="map-line" data-port={line.port} data-state={line.state ?? "unknown"} data-use={line.use ?? ""} aria-pressed={picked === id} onClick={() => onPick(id)} title={`${line.label} on ${line.port}: ${lineText(line)}`} className={`absolute flex items-center gap-2 rounded-xl border bg-surface px-2.5 text-left transition ${ring(id)} ${dim(id)}`} style={{ left: x, top: y - LINE_H / 2, width: LINE_W, height: LINE_H, ...paint(tone) }}>
              <Globe size={16} className="shrink-0" style={{ color: COLOR[tone] }} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[13px] font-bold text-ink">{line.label}</span>
                <span className="block truncate text-[11px] text-muted">{lineText(line)}</span>
              </span>
            </button>
          );
        })}

        <div className="absolute flex items-center gap-2.5 rounded-xl border-2 border-ink bg-surface px-2.5" style={{ left: draw.router.x, top: draw.router.y - ROUTER_H / 2, width: ROUTER_W, height: ROUTER_H, ...(map.routerOnline || map.byLogins ? {} : paint("off")) }} data-testid="map-router">
          <RouterIcon size={20} className="shrink-0 text-ink" />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-bold text-ink" title={routerName}>{routerName}</p>
            <p className="flex items-center gap-1.5 text-[11px] text-muted">
              <StatusLight level={map.routerOnline ? "good" : map.byLogins ? "off" : "problem"} size={7} />
              {map.routerOnline ? people(map.online + map.waiting) : map.byLogins ? "Quiet" : "Offline"}
            </p>
          </div>
        </div>

        {draw.ports.map(({ port, x, y }) => {
          const id = `port:${port.name}`;
          const up = map.routerOnline ? port.up : null;
          const lost = isLost(map, port) || (port.role === "internet" && up === false);
          const n = port.total + port.waitingTotal;
          const Jack = port.wifi ? Wifi : Cable;
          return (
            <button key={port.name} type="button" data-testid="map-port" data-port={port.name} data-up={String(up)} aria-pressed={picked === id} onClick={() => onPick(id)} title={portTitle(port, up)} className={`absolute flex items-center gap-1 rounded-full border bg-surface px-2 text-left text-xs transition ${ring(id)} ${dim(id)}`} style={{ left: x, top: y - PORT_H / 2, width: PORT_W, height: PORT_H, ...paint(lost ? "off" : "on") }}>
              <Jack size={13} style={{ color: up ? COLOR.on : lost ? COLOR.off : COLOR.idle }} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{port.name}</span>
              {n > 0 && <span className="shrink-0 font-bold tabular-nums text-ink" title={people(n)}>{n}</span>}
            </button>
          );
        })}

        {draw.boxes.map((b) => {
          const at = { left: b.x, top: b.y, width: b.w, height: b.h };
          if (b.type === "people") {
            const { crowd } = b;
            const all = [...crowd.people, ...crowd.waiting];
            const names = crowd.among?.map((m) => map.devices.find((d) => d.mac === m)?.name ?? m);
            return (
              <button key={b.id} type="button" data-testid="map-people" data-people={crowd.people.length} data-shared={!!crowd.among} aria-pressed={picked === b.pick} onClick={() => onPick(b.pick)} title={names ? `On one of: ${names.join(", ")}` : undefined} className={`absolute flex items-center gap-2.5 rounded-xl border bg-surface px-2.5 text-left transition ${b.guess ? "border-dashed" : ""} ${ring(b.pick)} ${dim(b.id)}`} style={at}>
                <Users size={17} className="shrink-0 text-ink" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[13px] font-bold text-ink">{names ? `On one of ${names.length} access points` : b.pick === "loose" ? "Port not reported" : map.byLogins ? "Signed in here" : map.ports.some((p) => p.wifi && `port:${p.name}` === b.pick) ? "Router's own Wi-Fi" : "Straight on this port"}</span>
                  <span className="block truncate text-[11px] text-muted"><Crowded all={all} n={all.length} /></span>
                  {heard(all).known > 0 && <SignalBar h={heard(all)} className="mt-1" />}
                </span>
              </button>
            );
          }
          const d = b.device;
          const Icon = ICON[d.kind];
          const own = [...d.people, ...d.waiting], n = d.total + d.waitingTotal;
          const h = heard(own);
          return (
            <button key={b.id} type="button" data-testid="map-device" data-mac={d.mac} data-state={d.state} data-total={d.total} aria-pressed={picked === b.id} onClick={() => onPick(b.id)} title={d.state === "on" ? `${d.name}: ${KIND_LABEL[d.kind]}` : d.note} className={`absolute flex items-center gap-2.5 rounded-xl border bg-surface px-2.5 text-left transition ${b.guess ? "border-dashed" : ""} ${ring(b.id)} ${dim(b.id)}`} style={{ ...at, ...paint(toneOf(d.state)) }}>
              <Icon size={17} className="shrink-0" style={{ color: HEALTH_COLOR[stateLevel(d.state)] }} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[13px] font-bold text-ink">{d.name}{map.devices.some((o) => o !== d && o.name === d.name) ? <span className="font-normal text-muted"> {d.mac.slice(-5)}</span> : null}</span>
                <span className="block truncate text-[11px] text-muted">
                  {d.state !== "on" ? <span className={d.state === "unknown" ? "" : "is-off font-semibold"}>{STATE_LABEL[d.state]}</span> : sharing.has(d.mac) && !own.length ? "Clients shared" : <Crowded all={own} n={n} behind={!own.length && n > 0} />}
                </span>
                {d.state === "on" && h.known > 0 && <SignalBar h={h} className="mt-1" />}
              </span>
            </button>
          );
        })}
      </div>
      {draw.empty.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted" data-testid="map-empty-ports">
          Nothing on
          {draw.empty.map((port) => (
            <button key={port.name} type="button" data-testid="map-port" data-port={port.name} data-up={String(map.routerOnline ? port.up : null)} aria-pressed={picked === `port:${port.name}`} onClick={() => onPick(`port:${port.name}`)} title={portTitle(port, map.routerOnline ? port.up : null)} className={`rounded-full border px-2 py-0.5 font-semibold ${ring(`port:${port.name}`)} ${dim(`port:${port.name}`)}`}>{port.name}{port.role === "admin" ? " (admin)" : ""}</button>
          ))}
        </p>
      )}
    </div>
  );
}
