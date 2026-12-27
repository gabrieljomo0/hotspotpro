"use client";

// The drawing itself: internet, the router with its ports in order, and a line of its own to every device, with how many
// people are on it, how far they are and how strong their signal is. Tap anything and its whole way to the internet lights up.

import { useId, useMemo, useState, type CSSProperties, type FocusEvent, type PointerEvent } from "react";
import { Cable, Cloud, Globe, HardDrive, Network, Plug, RadioTower, Router as RouterIcon, Users, Wifi } from "lucide-react";
import { type HealthLevel, HEALTH_COLOR } from "@/components/dashboard/routers/deviceHealth";
import { StatusLight } from "@/components/dashboard/routers/StatusLight";
import { factsOf } from "./facts";
import { HoverCard, TONE_COLOR as COLOR } from "./HoverCard";
import { CLOUD_W, deviceText, drawMap, isLost, LINE_H, LINE_W, lineText, lineTone, type DeviceKind, KIND_TAG, type MapDevice, type MapPerson, type NetworkMapData, personText, ROUTER_W, type Tone, toneOf } from "./layout";
import { MapCanvas } from "./MapCanvas";
import { heard, SignalBar } from "./signals";

const ICON: Record<DeviceKind, typeof Wifi> = { ap: Wifi, link: RadioTower, switch: Network, router: RouterIcon, other: HardDrive };
/** Green = on and working, red = off or cut off, grey = cannot be checked. */
export const stateLevel = (s: MapDevice["state"]): HealthLevel => (s === "on" ? "good" : s === "unknown" ? "off" : "problem");
export const STATE_LABEL: Record<MapDevice["state"], string> = { on: "On", off: "Off", cut: "Cut off", unknown: "Not checked" };
/** Light green = working, red = not working. */
const paint = (tone: Tone) => (tone === "idle" ? {} : { borderColor: tone === "off" ? COLOR.off : `${COLOR.on}80`, backgroundImage: `linear-gradient(${COLOR[tone]}18, ${COLOR[tone]}18)` });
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

/** What kind of thing a box is, above its name. */
const Tag = ({ children }: { children: string }) => <span className="mb-0.5 block truncate text-[11px] font-semibold uppercase tracking-wide text-muted" data-testid="map-tag">{children}</span>;

const LINE_X = CLOUD_W + 56;
/** The lit way: dots that run from the internet to the device. */
const FLOW = "@keyframes nm-flow{to{stroke-dashoffset:-16}}.nm-flow{stroke-dasharray:1 15;animation:nm-flow .7s linear infinite}@media (prefers-reduced-motion:reduce){.nm-flow{animation:none}}";

export function NetworkMapView({ map, routerName, picked, onPick, query, tallest = 640 }: { map: NetworkMapData; routerName: string; picked: string | null; onPick: (id: string) => void; query: string; tallest?: number }) {
  const mark = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [over, setOver] = useState<{ id: string; /** As the map names it, for its card. */ about: string; near: DOMRect } | null>(null);
  const draw = useMemo(() => drawMap(map), [map]);
  const { routerX } = draw;
  const q = query.trim().toLowerCase();

  // Searching lights up what was found and the way to it.
  const found = useMemo(() => {
    if (!q) return null;
    const hits: string[] = [];
    for (const b of draw.boxes) {
      if (b.type === "plug") continue;
      const crowd = b.type === "device" ? b.device : b.crowd;
      if ((b.type === "device" && deviceText(b.device).includes(q)) || [...crowd.people, ...crowd.waiting].some((p) => personText(p).includes(q))) hits.push(b.id);
    }
    for (const p of map.ports) if (p.name.toLowerCase() === q) hits.push(`port:${p.name}`);
    for (const { line } of draw.lines) if (line.label.toLowerCase().includes(q)) hits.push(`port:${line.port}`);
    return hits;
  }, [draw, map, q]);

  /** The internet lines that carry the customers. */
  const feeds = useMemo(() => {
    if (draw.lines.length) {
      const busy = draw.lines.filter(({ line }) => line.state === "up" && line.use !== "standby");
      return (busy.length ? busy : draw.lines).map(({ line }) => `port:${line.port}`);
    }
    return map.ports.filter((p) => p.role === "internet").map((p) => `port:${p.name}`);
  }, [draw, map]);
  /** From these up to the internet, and with "under" also all that hangs on them. */
  const wayOf = (ids: string[], under: boolean) => {
    const way = new Set<string>();
    const isFeed = (id: string) => draw.lines.some(({ line }) => `port:${line.port}` === id) || map.ports.some((p) => p.role === "internet" && `port:${p.name}` === id);
    for (const start of ids) {
      for (let id: string | undefined = start; id; id = draw.parentOf.get(id)) way.add(id);
      if (isFeed(start)) way.add("router");
      else if (draw.parentOf.has(start) || start === "router") for (const f of feeds) way.add(f);
    }
    if (under) for (const b of draw.boxes) for (let id: string | undefined = b.id; id; id = draw.parentOf.get(id)) if (ids.includes(id)) { way.add(b.id); break; }
    return way;
  };
  // A group of people is picked by its own name, not by its box.
  const boxOf = (id: string | null) => (id ? draw.boxes.find((b) => b.id === id || (b.type === "people" && b.pick === id && !id.startsWith("port:")))?.id ?? (id.startsWith("port:") ? id : null) : null);
  const chosen = boxOf(picked);
  // An empty port leads nowhere, so it lights up alone.
  const empties = new Set(draw.ports.filter((p) => p.empty).map((p) => `port:${p.port.name}`));
  const lit = found ? wayOf(found, false) : chosen && !empties.has(chosen) ? wayOf([chosen], true) : null;
  const strong = lit ?? (over && !empties.has(over.id) ? wayOf([over.id], false) : null);

  // People known to be on one of several access points: those do not show a count of their own.
  const sharing = new Set(map.shared.flatMap((s) => s.among));
  const dim = (id: string) => (lit && !lit.has(id) ? "opacity-30" : "");
  const ring = (on: boolean, id: string) => (on ? "border-focus ring-2 ring-focus" : strong?.has(id) ? "border-ink-2" : "border-line-strong hover:border-ink-2");
  const hover = (id: string, about = id) => {
    const show = (el: Element) => setOver({ id, about, near: el.getBoundingClientRect() });
    return {
      onPointerEnter: (e: PointerEvent) => { if (e.pointerType === "mouse" && !e.buttons) show(e.currentTarget); },
      onPointerDown: () => setOver(null),
      onPointerLeave: () => setOver(null),
      onFocus: (e: FocusEvent) => { if (e.currentTarget.matches(":focus-visible")) show(e.currentTarget); },
      onBlur: () => setOver(null),
    };
  };
  const card = over ? factsOf(map, over.about, routerName) : null;

  // The way in words, under the map.
  const trail: string[] = [];
  if (chosen && !found && !empties.has(chosen)) {
    for (let id: string | undefined = chosen; id && id !== "router"; id = draw.parentOf.get(id)) {
      const b = draw.boxes.find((x) => x.id === id);
      const port = id.startsWith("port:") ? id.slice(5) : "";
      trail.unshift(b?.type === "device" ? b.device.name : b?.type === "plug" ? "Device" : b ? people(b.crowd.people.length + b.crowd.waiting.length) : port ? draw.lines.find(({ line }) => line.port === port)?.line.label ?? port : id === "loose" ? "port not reported" : "");
    }
    const incoming = feeds.includes(chosen) || draw.lines.some(({ line }) => `port:${line.port}` === chosen);
    if (incoming) trail.push(routerName);
    else {
      trail.unshift(routerName);
      const one = draw.lines.length && feeds.length === 1 ? draw.lines.find(({ line }) => `port:${line.port}` === feeds[0]) : undefined;
      if (one) trail.unshift(one.line.label);
    }
    trail.unshift("Internet");
  }

  const hit = found?.[0];
  const spot = hit ? draw.boxes.find((b) => b.id === hit) : undefined;
  // The lit way is drawn last, on top. The faded lines fade together, so where they overlap they are not darker.
  const layers = [draw.wires.filter((w) => !strong?.has(w.to)), draw.wires.filter((w) => strong?.has(w.to))];
  const cloudOff = map.routerOnline && draw.lines.length > 0 && draw.lines.every(({ line }) => lineTone(line) === "off");
  const at = (x: number, y: number, w: number, h: number): CSSProperties => ({ left: x, top: y, width: w, height: h });

  return (
    <>
      <MapCanvas
        width={draw.width}
        height={draw.height}
        tallest={tallest}
        startX={routerX - 8}
        goTo={spot ? { key: `${q}|${spot.id}`, x: spot.x + spot.w / 2, y: spot.y + spot.h / 2 } : null}
        label={`Network map of ${routerName}`}
        foot={trail.length > 0 && trail.map((step, i) => <span key={i} className="inline-flex items-center gap-1.5">{i > 0 && <span className="text-faint" aria-hidden>→</span>}{step}</span>)}
      >
        <svg width={draw.width} height={draw.height} className="pointer-events-none absolute inset-0" aria-hidden>
          <style>{FLOW}</style>
          <defs>
            {(["on", "off", "idle"] as const).map((t) => (
              <marker key={t} id={`${mark}-${t}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" fill={COLOR[t]} /></marker>
            ))}
          </defs>
          {layers.map((wires, top) => <g key={top} className={!top && lit ? "opacity-30" : ""}>{wires.map((w) => {
            const on = top === 1;
            return (
              <g key={w.id} fill="none" strokeLinejoin="round">
                <path data-testid="map-arrow" data-to={w.to} data-guess={w.guess} data-tone={w.tone} data-lit={on} d={w.d} stroke={COLOR[w.tone]} strokeWidth={on ? 4 : 2} strokeDasharray={w.guess ? "6 5" : undefined} markerEnd={`url(#${mark}-${w.tone})`} />
                {on && w.tone === "on" && <path d={w.d} stroke="#fff" strokeWidth={2.5} strokeLinecap="round" className="nm-flow" />}
              </g>
            );
          })}</g>)}
        </svg>

        <div className="absolute flex flex-col items-center justify-center gap-0.5 rounded-xl bg-surface text-xs font-semibold text-ink-2" style={at(0, draw.cloudY - 28, CLOUD_W, 56)} role="img" aria-label="Internet"><Cloud size={32} strokeWidth={1.6} style={{ color: cloudOff ? COLOR.off : undefined }} className="text-ink" />Internet</div>

        {draw.lines.map(({ line, y }) => {
          const id = `port:${line.port}`, tone = lineTone(line);
          return (
            <button key={line.port} type="button" data-testid="map-line" data-port={line.port} data-state={line.state ?? "unknown"} data-use={line.use ?? ""} aria-pressed={picked === id} onClick={() => onPick(id)} {...hover(id)} className={`absolute flex items-center gap-2 rounded-xl border bg-surface px-2.5 text-left transition ${ring(picked === id, id)} ${dim(id)}`} style={{ ...at(LINE_X, y - LINE_H / 2, LINE_W, LINE_H), ...paint(tone) }}>
              <Globe size={18} className="shrink-0" style={{ color: COLOR[tone] }} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-bold text-ink">{line.label}</span>
                <span className="block truncate text-xs text-ink-2">{lineText(line)}</span>
              </span>
            </button>
          );
        })}

        <div className="absolute rounded-2xl border-2 border-line-strong bg-soft" style={at(routerX, 0, ROUTER_W, draw.height)} data-testid="map-router" {...hover("router")}>
          <button type="button" data-testid="map-router-head" aria-pressed={picked === "router"} onClick={() => onPick("router")} className={`flex h-14 w-full items-center gap-2.5 rounded-t-xl border-b border-line bg-surface px-3 text-left hover:bg-soft ${picked === "router" ? "ring-2 ring-focus" : ""}`} style={map.routerOnline || map.byLogins ? undefined : paint("off")}>
            <RouterIcon size={22} className="shrink-0 text-ink" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-bold text-ink">{routerName}</span>
              <span className="flex items-center gap-1.5 text-xs text-ink-2">
                <StatusLight level={map.routerOnline ? "good" : map.byLogins ? "off" : "problem"} size={7} />
                {map.routerOnline ? people(map.online + map.waiting) : map.byLogins ? "Quiet" : "Offline"}
              </span>
            </span>
          </button>
        </div>
        {draw.ports.map(({ port, y, h, empty }) => {
          const id = `port:${port.name}`;
          const up = map.routerOnline ? port.up : null;
          const lost = !empty && (isLost(map, port) || (port.role === "internet" && up === false));
          const n = port.total + port.waitingTotal;
          const Jack = port.wifi ? Wifi : Cable;
          return (
            <button key={port.name} type="button" data-testid="map-port" data-port={port.name} data-up={String(up)} aria-pressed={picked === id} onClick={() => onPick(id)} {...hover(id)} data-empty={empty} className={`absolute flex items-center gap-2 rounded-lg border px-2.5 text-left text-xs transition ${empty ? "bg-transparent" : "bg-surface"} ${empty && picked !== id ? "border-dashed border-line-strong hover:border-ink-2" : ring(picked === id, id)} ${dim(id)}`} style={{ ...at(routerX + 8, y - h / 2, ROUTER_W - 16, h), ...paint(lost ? "off" : up ? "on" : "idle") }}>
              <Jack size={16} style={{ color: up ? COLOR.on : lost ? COLOR.off : COLOR.idle }} className="shrink-0" />
              <span className={`min-w-0 flex-1 truncate text-[13px] font-bold ${empty ? "text-muted" : "text-ink"}`}>{port.name}</span>
              <span className={`shrink-0 tabular-nums ${lost ? "is-off font-semibold" : empty ? "text-muted" : "text-ink-2"}`}>{lost ? "No signal" : empty ? (up === null && !(port.wifi && map.routerOnline) ? "Not checked" : port.wifi ? "Nobody on it" : "Not connected") : port.role === "internet" ? "Internet" : n > 0 ? people(n) : port.role === "admin" ? "Admin" : up ? "Connected" : ""}</span>
            </button>
          );
        })}

        {draw.boxes.map((b) => {
          const spotAt = at(b.x, b.y, b.w, b.h);
          if (b.type === "plug") {
            const id = `port:${b.port}`;
            return (
              <button key={b.id} type="button" data-testid="map-plug" data-port={b.port} aria-pressed={picked === id} onClick={() => onPick(id)} {...hover(b.id)} className={`absolute flex items-center gap-2.5 rounded-xl border bg-surface px-3 text-left transition ${ring(false, b.id)} ${dim(b.id)}`} style={{ ...spotAt, ...paint("on") }}>
                <Plug size={20} className="shrink-0" style={{ color: COLOR.on }} />
                <span className="min-w-0 flex-1 leading-tight">
                  <Tag>Not known</Tag>
                  <span className="block truncate text-sm font-bold text-ink">A device is plugged in</span>
                  <span className="block truncate text-xs text-ink-2">No clients on it yet</span>
                </span>
              </button>
            );
          }
          if (b.type === "people") {
            const { crowd } = b;
            const all = [...crowd.people, ...crowd.waiting];
            const names = crowd.among?.map((m) => map.devices.find((d) => d.mac === m)?.name ?? m);
            return (
              <button key={b.id} type="button" data-testid="map-people" data-people={crowd.people.length} data-shared={!!crowd.among} aria-pressed={picked === b.pick} onClick={() => onPick(b.pick)} {...hover(b.id, b.pick)} className={`absolute flex items-center gap-2.5 rounded-xl border bg-surface px-3 text-left transition ${b.guess ? "border-dashed" : ""} ${ring(picked === b.pick, b.id)} ${dim(b.id)}`} style={spotAt}>
                <Users size={20} className="shrink-0 text-ink" />
                <span className="min-w-0 flex-1 leading-tight">
                  <Tag>Clients</Tag>
                  <span className="block truncate text-sm font-bold text-ink">{names ? `On one of ${names.length} access points` : b.pick === "loose" ? "Port not reported" : map.byLogins ? "Signed in here" : map.ports.some((p) => p.wifi && `port:${p.name}` === b.pick) ? "Router's own Wi-Fi" : "Straight on this port"}</span>
                  <span className="block truncate text-xs text-ink-2"><Crowded all={all} n={all.length} /></span>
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
            <button key={b.id} type="button" data-testid="map-device" data-mac={d.mac} data-state={d.state} data-total={d.total} aria-pressed={picked === b.id} onClick={() => onPick(b.id)} {...hover(b.id)} className={`absolute flex items-center gap-2.5 rounded-xl border bg-surface px-3 text-left transition ${b.guess ? "border-dashed" : ""} ${ring(picked === b.id, b.id)} ${dim(b.id)}`} style={{ ...spotAt, ...paint(toneOf(d.state)) }}>
              <Icon size={20} className="shrink-0" style={{ color: HEALTH_COLOR[stateLevel(d.state)] }} />
              <span className="min-w-0 flex-1 leading-tight">
                <Tag>{KIND_TAG[d.kind]}</Tag>
                <span className="block truncate text-sm font-bold text-ink">{d.name}{map.devices.some((o) => o !== d && o.name === d.name) ? <span className="font-normal text-muted"> {d.mac.slice(-5)}</span> : null}</span>
                <span className="block truncate text-xs text-ink-2">
                  {d.state !== "on" ? <span className={d.state === "unknown" ? "" : "is-off font-semibold"}>{STATE_LABEL[d.state]}</span> : sharing.has(d.mac) && !own.length ? "Clients shared" : <Crowded all={own} n={n} behind={!own.length && n > 0} />}
                </span>
                {d.state === "on" && h.known > 0 && <SignalBar h={h} className="mt-1" />}
              </span>
            </button>
          );
        })}
      </MapCanvas>
      {card && over && <HoverCard facts={card} near={over.near} />}
    </>
  );
}
