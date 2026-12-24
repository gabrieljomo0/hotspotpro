"use client";

// The drawing itself: internet, router with its ports, arrows to every device and to the people on it.

import { useCallback, useMemo } from "react";
import { Cable, Cloud, Globe, HardDrive, Network, RadioTower, Router as RouterIcon, Users, Wifi } from "lucide-react";
import { HEALTH_COLOR, type HealthLevel } from "@/components/dashboard/routers/deviceHealth";
import { StatusLight } from "@/components/dashboard/routers/StatusLight";
import { deviceText, drawMap, KIND_LABEL, LINE_H, LINE_W, LINE_X, lineText, lineTone, type DeviceKind, type MapDevice, type NetworkMapData, personText, ROUTER_W } from "./layout";

const ICON: Record<DeviceKind, typeof Wifi> = { ap: Wifi, link: RadioTower, switch: Network, router: RouterIcon, other: HardDrive };
/** Green = on and working, red = off or cut off, grey = cannot be checked. */
export const stateLevel = (s: MapDevice["state"]): HealthLevel => (s === "on" ? "good" : s === "unknown" ? "off" : "problem");
const paint = (tone: "on" | "off" | "idle") => (tone === "idle" ? {} : { borderColor: ARROW[tone], backgroundImage: `linear-gradient(${ARROW[tone]}1c, ${ARROW[tone]}1c)` });
export const STATE_LABEL: Record<MapDevice["state"], string> = { on: "On", off: "Off", cut: "Cut off", unknown: "Not checked" };
const ARROW: Record<"on" | "off" | "idle", string> = { on: HEALTH_COLOR.good, off: HEALTH_COLOR.problem, idle: "#94a3b8" };
const people = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

export function NetworkMapView({ map, routerName, picked, onPick, query }: { map: NetworkMapData; routerName: string; picked: string | null; onPick: (id: string) => void; query: string }) {
  const draw = useMemo(() => drawMap(map), [map]);
  const { routerX } = draw;
  // On a phone, start at the router so what hangs on its ports is in view (at the internet lines when there are several).
  const startX = draw.lines.length ? LINE_X - 6 : routerX - 6;
  const start = useCallback((el: HTMLDivElement | null) => { if (el && el.clientWidth < 500) el.scrollLeft = startX; }, [startX]);
  const q = query.trim().toLowerCase();
  // Searching lights up what was found and the way to it.
  const lit = useMemo(() => {
    if (!q) return null;
    const on = new Set<string>();
    for (const b of draw.boxes) {
      const hit = b.type === "device" ? deviceText(b.device).includes(q) : [...b.crowd.people, ...b.crowd.waiting].some((p) => personText(p).includes(q));
      for (let id: string | undefined = hit ? b.id : undefined; id; id = draw.parentOf.get(id)) on.add(id);
    }
    for (const p of draw.ports) if (p.port.name.toLowerCase() === q) on.add(`port:${p.port.name}`);
    for (const { line } of draw.lines) if (line.label.toLowerCase().includes(q) || line.port.toLowerCase() === q) on.add(`port:${line.port}`);
    return on;
  }, [draw, q]);
  // People known to be on one of several access points: those do not show a count of their own.
  const sharing = new Set(map.shared.flatMap((s) => s.among));
  const dim = (id: string) => (lit && !lit.has(id) ? "opacity-25" : "");
  const wan = draw.ports.filter((p) => p.port.role === "internet");
  const top = draw.lines.length ? (draw.lines[0].y + draw.lines[draw.lines.length - 1].y) / 2 : wan.length ? wan[0].y : 100;
  // With one line the arrow itself says how it is doing.
  const only = map.lines?.length === 1 ? map.lines[0] : undefined;
  const wanTone = (p: { port: { up: boolean | null; name: string } }) => (!map.routerOnline ? "idle" : p.port.up === false ? "off" : only?.port === p.port.name && only.state ? lineTone(only) : "on");

  return (
    <div ref={start} className="overflow-x-auto" data-testid="network-map" tabIndex={0} aria-label={`Network map of ${routerName}`}>
      <div className="relative" style={{ width: draw.width, height: draw.height }}>
        <svg width={draw.width} height={draw.height} className="absolute inset-0" aria-hidden>
          <defs>
            {(["on", "off", "idle"] as const).map((t) => (
              <marker key={t} id={`nm-${t}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0 0L8 4L0 8z" fill={ARROW[t]} />
              </marker>
            ))}
          </defs>
          {!draw.lines.length && wan.map((p) => (
            <path key={p.port.name} d={`M82 ${top}C98 ${top} 98 ${p.y} ${routerX - 3} ${p.y}`} fill="none" strokeWidth={2} stroke={ARROW[wanTone(p)]} markerEnd={`url(#nm-${wanTone(p)})`} />
          ))}
          {draw.lines.map(({ line, y, to }) => {
            // Grey while it waits: only the lines that carry customers are green.
            const tone = line.use === "standby" ? "idle" : lineTone(line);
            return (
              <g key={line.port} data-testid="map-line-arrow" data-tone={tone} className={dim(`port:${line.port}`)} fill="none" strokeWidth={2} stroke={ARROW[tone]}>
                <path d={`M82 ${top}C105 ${top} 105 ${y} ${LINE_X - 3} ${y}`} markerEnd={`url(#nm-${tone})`} />
                <path d={`M${LINE_X + LINE_W} ${y}C${LINE_X + LINE_W + 25} ${y} ${LINE_X + LINE_W + 25} ${to} ${routerX - 3} ${to}`} markerEnd={`url(#nm-${tone})`} />
              </g>
            );
          })}
          {draw.arrows.map((a) => {
            const mid = (a.x1 + a.x2) / 2;
            return (
              <path
                key={a.id}
                data-testid="map-arrow"
                data-guess={a.guess}
                data-tone={a.tone}
                className={dim(a.to)}
                d={`M${a.x1} ${a.y1}C${mid} ${a.y1} ${mid} ${a.y2} ${a.x2 - 3} ${a.y2}`}
                fill="none"
                stroke={ARROW[a.tone]}
                strokeWidth={2}
                strokeDasharray={a.guess ? "5 4" : undefined}
                markerEnd={`url(#nm-${a.tone})`}
              />
            );
          })}
        </svg>

        <div className="absolute flex w-20 flex-col items-center gap-1 text-xs font-semibold text-ink-2" style={{ left: 0, top: top - 20 }}>
          <Cloud size={36} strokeWidth={1.5} className="rounded-lg bg-surface text-ink" />
          Internet
        </div>
        {draw.lines.map(({ line, y }) => {
          const id = `port:${line.port}`;
          const tone = lineTone(line);
          return (
            <button
              key={line.port}
              type="button"
              data-testid="map-line"
              data-port={line.port}
              data-state={line.state ?? "unknown"}
              data-use={line.use ?? ""}
              aria-pressed={picked === id}
              onClick={() => onPick(id)}
              title={`${line.label} on ${line.port}: ${lineText(line)}`}
              className={`absolute flex items-center gap-2 rounded-xl border bg-surface px-2.5 text-left transition hover:border-line-strong ${picked === id ? "border-focus ring-1 ring-focus" : "border-line"} ${dim(id)}`}
              style={{ left: LINE_X, top: y - LINE_H / 2, width: LINE_W, height: LINE_H, ...paint(tone) }}
            >
              <Globe size={18} className="shrink-0" style={{ color: ARROW[tone] }} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-bold text-ink">{line.label}</span>
                <span className="block truncate text-[11px] font-semibold text-ink-2">{lineText(line)}</span>
              </span>
            </button>
          );
        })}

        <div className="absolute rounded-2xl border-2 border-line-strong bg-soft/50" style={{ left: routerX, top: 0, width: ROUTER_W, height: draw.height }} data-testid="map-router">
          <div className="flex items-center gap-2 rounded-t-xl border-b border-line px-3 py-2.5" style={map.routerOnline || map.byLogins ? undefined : paint("off")}>
            <RouterIcon size={20} className="shrink-0 text-ink" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink" title={routerName}>{routerName}</p>
              <p className="flex items-center gap-1.5 text-[11px] text-muted">
                <StatusLight level={map.routerOnline ? "good" : map.byLogins ? "off" : "problem"} size={7} />
                {map.routerOnline ? people(map.online + map.waiting) : map.byLogins ? "Quiet" : "Offline"}
              </p>
            </div>
          </div>
        </div>
        {draw.ports.map(({ port, y }) => {
          const id = `port:${port.name}`;
          const up = map.routerOnline ? port.up : null;
          // Dark, with a device that belongs there: that is a fault, not an empty port.
          const lost = up === false && map.devices.some((d) => d.port === port.name && d.state !== "on");
          const color = up ? HEALTH_COLOR.good : lost ? HEALTH_COLOR.problem : "#94a3b8";
          const Jack = port.wifi ? Wifi : Cable;
          return (
            <button
              key={port.name}
              type="button"
              data-testid="map-port"
              data-port={port.name}
              data-up={String(up)}
              aria-pressed={picked === id}
              onClick={() => onPick(id)}
              title={up === null ? "Not checked" : up ? port.wifi ? "Wi-Fi in use" : `Cable in${port.rate ? `, ${port.rate}` : ""}` : "Nothing plugged in, or no power at the other end"}
              className={`absolute flex h-9 items-center gap-2 rounded-lg border px-2 text-left text-xs transition ${picked === id ? "border-focus ring-1 ring-focus" : "border-line"} bg-surface hover:border-line-strong ${lit && !lit.has(id) ? "opacity-40" : ""}`}
              style={{ left: routerX + 8, top: y - 18, width: ROUTER_W - 16, ...paint(up ? "on" : lost ? "off" : "idle") }}
            >
              <Jack size={16} style={{ color }} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{port.name}</span>
              <span className="shrink-0 tabular-nums text-muted">{port.role === "internet" ? "Internet" : lost ? "No signal" : up === false ? "Empty" : port.total + port.waitingTotal ? people(port.total + port.waitingTotal) : port.role === "admin" ? "Admin" : up ? "Lit" : ""}</span>
            </button>
          );
        })}

        {draw.boxes.map((b) => {
          if (b.type === "people") {
            const { crowd } = b;
            const names = crowd.among?.map((m) => map.devices.find((d) => d.mac === m)?.name ?? m);
            return (
              <button
                key={b.id}
                type="button"
                data-testid="map-people"
                data-people={crowd.people.length}
                data-shared={!!crowd.among}
                aria-pressed={picked === b.pick}
                onClick={() => onPick(b.pick)}
                title={names ? `On one of: ${names.join(", ")}` : undefined}
                className={`absolute flex items-center gap-2 rounded-xl border bg-surface px-2.5 text-left transition hover:border-line-strong ${picked === b.pick ? "border-focus ring-1 ring-focus" : "border-line"} ${dim(b.id)}`}
                style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
              >
                <Users size={17} className="shrink-0 text-ink" />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-bold tabular-nums text-ink">{people(crowd.people.length + crowd.waiting.length)}</span>
                  {names && <span className="block truncate text-[11px] text-muted">on {names.length} access points</span>}
                  {crowd.waiting.length > 0 && <span className="block truncate text-[11px] text-muted">{crowd.people.length} signed in</span>}
                </span>
              </button>
            );
          }
          const d = b.device;
          const Icon = ICON[d.kind];
          return (
            <button
              key={b.id}
              type="button"
              data-testid="map-device"
              data-mac={d.mac}
              data-state={d.state}
              data-total={d.total}
              aria-pressed={picked === b.id}
              onClick={() => onPick(b.id)}
              title={d.note}
              className={`absolute flex items-center gap-2.5 rounded-xl border bg-surface px-2.5 text-left transition hover:border-line-strong ${picked === b.id ? "border-focus ring-1 ring-focus" : "border-line"} ${dim(b.id)}`}
              style={{ left: b.x, top: b.y, width: b.w, height: b.h, ...paint(d.state === "on" ? "on" : d.state === "unknown" ? "idle" : "off") }}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface">
                <Icon size={18} style={{ color: HEALTH_COLOR[stateLevel(d.state)] }} />
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-bold text-ink">{d.name}</span>
                <span className="block truncate text-[11px] text-muted">{KIND_LABEL[d.kind]}{map.devices.some((o) => o !== d && o.name === d.name) ? ` ${d.mac.slice(-5)}` : ""}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-ink-2">
                  <StatusLight level={stateLevel(d.state)} size={7} />
                  <span className="truncate">{STATE_LABEL[d.state]}{d.state !== "on" ? "" : sharing.has(d.mac) && !d.people.length ? " · clients shared" : ` · ${people(d.total + d.waitingTotal)}`}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
