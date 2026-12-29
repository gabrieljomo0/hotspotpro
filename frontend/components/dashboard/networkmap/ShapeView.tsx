"use client";

// The map as a tree (internet at the top, everything under what it hangs on) or as a circle (the router in the middle,
// every device around it, and every client a dot around their device).

import { useMemo, useState, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { Cloud, Globe, Plug, Users } from "lucide-react";
import { RouterPicture } from "@/components/dashboard/routers/RouterPicture";
import { StatusLight } from "@/components/dashboard/routers/StatusLight";
import { STRENGTH } from "@/components/dashboard/signal/signalText";
import { factsOf } from "./facts";
import { crowdFlow, flowOf } from "./flow";
import { HoverCard, TONE_COLOR as COLOR } from "./HoverCard";
import { boardOf, deviceText, isLost, KIND_TAG, lineText, type MapPerson, type NetworkMapData, onlineOf, personText } from "./layout";
import { MapCanvas } from "./MapCanvas";
import { CARD_W, cardHeight, dotAt, drawCircle, drawTree, ISP_H, ISP_W, JACK_H, JACK_W, LEAF_H, LEAF_W, MAX_DOTS, NET_H, NET_W, NODE, NODE_W, type Spot, usedPort } from "./shapes";
import { heard, SignalBar, strengthOfPerson } from "./signals";
import { clients, Crowded, crowdName, ICON, paint, STATE_LABEL } from "./tiles";
import { Wires } from "./Wires";

/** "ether10" is written 10 on its jack, "sfp-sfpplus1" sfp+1. */
const short = (port: string) => port.replace(/^ether/i, "").replace(/^sfp-sfpplus/i, "sfp+");

/** What a box says: its kind, its name, a line below, and the people on it. */
function told(map: NetworkMapData, s: Spot): { tag: string; name: string; people: MapPerson[]; active: number; n: number; behind: boolean; off: string } {
  if (s.type === "device") {
    const d = s.device, own = [...d.people, ...d.waiting], n = d.total + d.waitingTotal;
    return { tag: KIND_TAG[d.kind], name: d.name, people: own, active: d.active, n, behind: !own.length && n > 0, off: d.state === "on" ? "" : STATE_LABEL[d.state] };
  }
  if (s.type === "people") { const all = [...s.crowd.people, ...s.crowd.waiting]; return { tag: "Clients", name: crowdName(map, s.pick, s.crowd), people: all, active: onlineOf(all), n: all.length, behind: false, off: "" }; }
  if (s.type === "line") return { tag: "Internet", name: s.line.label, people: [], active: 0, n: 0, behind: false, off: "" };
  return { tag: s.type === "plug" ? "Not known" : "", name: s.type === "plug" ? "A device is plugged in" : "Internet", people: [], active: 0, n: 0, behind: false, off: "" };
}

export function ShapeView({ form, map, routerName, picked, onPick, query, tallest, card: details, onClose, still }: { form: "tree" | "circle"; map: NetworkMapData; routerName: string; picked: string | null; onPick: (id: string) => void; query: string; tallest: number; card?: ReactNode; onClose?: () => void; still?: boolean }) {
  const [over, setOver] = useState<{ id: string; about: string; near: DOMRect } | null>(null);
  const draw = useMemo(() => (form === "tree" ? drawTree(map) : drawCircle(map)), [form, map]);
  const card = cardHeight(map);
  const q = query.trim().toLowerCase();

  const found = useMemo(() => {
    if (!q) return null;
    return draw.spots.filter((s) => {
      if (s.type === "line") return s.line.label.toLowerCase().includes(q);
      if (s.type !== "device" && s.type !== "people") return false;
      const who = s.type === "device" ? s.device : s.crowd;
      return (s.type === "device" && deviceText(s.device).includes(q)) || [...who.people, ...who.waiting].some((p) => personText(p).includes(q));
    }).map((s) => s.id).concat(map.ports.filter((p) => p.name.toLowerCase() === q).map((p) => `port:${p.name}`));
  }, [draw, map, q]);

  // The internet lines that carry the clients right now.
  const named = draw.spots.flatMap((s) => (s.type === "line" ? [s] : []));
  const busy = named.filter((s) => s.line.state === "up" && s.line.use !== "standby");
  const feeds = named.length ? (busy.length ? busy : named).map((s) => s.id) : draw.wires.filter((w) => w.id === "n:router").map((w) => w.to);
  /** A box, or everything on a port. */
  const boxesOf = (id: string) => (id === "router" ? ["router"] : draw.spots.some((s) => s.id === id) ? [id] : draw.spots.filter((s) => s.pick === id || draw.tags.some((t) => `port:${t.port}` === id && t.to === s.id)).map((s) => s.id));
  const wayOf = (ids: string[], under: boolean) => {
    const way = new Set<string>(ids);
    for (const start of ids.flatMap(boxesOf)) {
      for (let id: string | undefined = start; id; id = draw.parentOf.get(id)) way.add(id);
      if (named.some((s) => s.id === start)) way.add("router").add("net");
      else if (draw.parentOf.has(start) || start === "router") { way.add("router").add("net"); for (const f of feeds) way.add(f); }
      if (under) for (const s of draw.spots) for (let id: string | undefined = s.id; id; id = draw.parentOf.get(id)) if (id === start) { way.add(s.id); break; }
    }
    return way;
  };
  const lit = found ? wayOf(found, false) : picked ? wayOf([picked], true) : null;
  const strong = lit ?? (over ? wayOf([over.id], false) : null);
  const dim = (id: string) => (lit && !lit.has(id) ? "opacity-30" : "");
  const isPicked = (s: Spot) => picked !== null && s.type !== "net" && (picked === s.id || (picked === s.pick && s.type !== "plug"));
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
  const flow = (to: string) => (to.startsWith("p:") ? crowdFlow(map, to.slice(2)) : flowOf(map, to));
  const about = over ? factsOf(map, over.about, routerName) : null;
  const hit = found?.length ? draw.spots.find((s) => s.id === boxesOf(found[0])[0]) : undefined;
  const at = (x: number, y: number, w: number, h: number): CSSProperties => ({ left: x, top: y, width: w, height: h });
  const common = (s: Spot) => ({ type: "button" as const, "data-testid": s.type === "device" ? "map-device" : s.type === "people" ? "map-people" : s.type === "line" ? "map-line" : "map-plug", "aria-pressed": isPicked(s), onClick: () => onPick(s.pick), ...hover(s.id, s.pick) });

  const iconOf = (s: Spot, size: number) => {
    const Icon = s.type === "device" ? ICON[s.device.kind] : s.type === "people" ? Users : s.type === "line" ? Globe : s.type === "plug" ? Plug : Cloud;
    return <Icon size={size} style={{ color: s.type === "people" ? undefined : COLOR[s.tone] }} className="text-ink" />;
  };
  const sub = (s: Spot, t: ReturnType<typeof told>) =>
    s.type === "line" ? lineText(s.line) : s.type === "plug" ? "No clients on it yet" : t.off ? <span className={t.off === STATE_LABEL.unknown ? "" : "is-off font-semibold"}>{t.off}</span> : s.type === "device" && !t.people.length && map.shared.some((g) => g.among.includes(s.device.mac)) ? "Clients shared" : <Crowded all={t.people} active={t.active} n={t.n} behind={t.behind} />;

  return (
    <>
      <MapCanvas key={form} width={draw.width} height={draw.height} tallest={tallest} startX={0} middle={draw.middle} label={`Network map of ${routerName}`} card={details} cardKey={picked} onClose={onClose} still={still} goTo={hit ? { key: `${q}|${hit.id}`, x: hit.x + (form === "tree" ? LEAF_W / 2 : 0), y: hit.y + (form === "tree" ? LEAF_H / 2 : 0) } : null}>
        <Wires width={draw.width} height={draw.height} wires={draw.wires} strong={strong} faded={!!lit} flow={flow} arrows={form === "tree"} />

        {draw.spots.map((s) => {
          const t = told(map, s);
          if (s.type === "net") {
            const box = form === "tree" ? at(s.x, s.y, NET_W, NET_H) : at(s.x - NET_W / 2, s.y - NET_H / 2, NET_W, NET_H);
            return <div key={s.id} className={`absolute flex flex-col items-center justify-center rounded-xl bg-surface text-xs font-semibold text-ink-2 ${dim("net")}`} style={box} role="img" aria-label="Internet"><Cloud size={34} strokeWidth={1.6} className="text-ink" style={{ color: s.tone === "off" ? COLOR.off : undefined }} />Internet</div>;
          }
          if (form === "tree") {
            if (s.type === "line") {
              return (
                <button key={s.id} {...common(s)} data-port={s.line.port} className={`absolute flex items-center gap-2 rounded-xl border bg-surface px-2.5 text-left transition ${ring(isPicked(s), s.id)} ${dim(s.id)}`} style={{ ...at(s.x, s.y, ISP_W, ISP_H), ...paint(s.tone) }}>
                  {iconOf(s, 18)}
                  <span className="min-w-0 flex-1 leading-tight"><span className="block truncate text-sm font-bold text-ink">{t.name}</span><span className="block truncate text-xs text-ink-2">{sub(s, t)}</span></span>
                </button>
              );
            }
            const model = s.type === "device" ? s.device.model || s.device.brand : "";
            return (
              <button key={s.id} {...common(s)} data-state={s.type === "device" ? s.device.state : undefined} className={`absolute flex flex-col items-center justify-center rounded-xl border bg-surface px-2.5 text-center leading-tight transition ${s.guess ? "border-dashed" : ""} ${ring(isPicked(s), s.id)} ${dim(s.id)}`} style={{ ...at(s.x, s.y, LEAF_W, LEAF_H), ...paint(s.type === "people" ? "idle" : s.tone) }}>
                {iconOf(s, 28)}
                <span className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-muted" data-testid="map-tag">{t.tag}</span>
                <span className="block w-full truncate text-sm font-bold text-ink">{t.name}</span>
                {model && <span className="block w-full truncate text-xs text-muted">{model}</span>}
                <span className="mt-0.5 block w-full truncate text-xs text-ink-2">{sub(s, t)}</span>
                {!t.off && heard(t.people).known > 0 && <SignalBar h={heard(t.people)} className="mt-1 w-full" />}
              </button>
            );
          }
          const dots = s.type === "device" || s.type === "people" ? [...t.people].sort((a, b) => (Number(b.signal) || -999) - (Number(a.signal) || -999)).slice(0, MAX_DOTS) : [];
          return (
            <div key={s.id} data-with-name className={`absolute transition ${dim(s.id)}`} style={{ left: s.x - NODE_W / 2, top: s.y - NODE / 2, width: NODE_W }}>
              <svg width={NODE_W} height={NODE_W} className="pointer-events-none absolute left-0" style={{ top: NODE / 2 - NODE_W / 2 }} aria-hidden>
                {dots.map((p, i) => { const d = dotAt(i, dots.length), k = strengthOfPerson(p); return <circle key={p.mac} data-testid="map-client-dot" cx={NODE_W / 2 + d.x} cy={NODE_W / 2 + d.y} r={4} fill={k ? STRENGTH[k].color : COLOR.idle} className="stroke-surface" strokeWidth={1} />; })}
              </svg>
              <button {...common(s)} data-state={s.type === "device" ? s.device.state : undefined} aria-label={`${t.tag}: ${t.name}`} className={`relative mx-auto grid place-items-center rounded-full border-2 bg-surface transition ${s.guess ? "border-dashed" : ""} ${ring(isPicked(s), s.id)}`} style={{ width: NODE, height: NODE, ...paint(s.type === "people" ? "idle" : s.tone) }}>{iconOf(s, 26)}</button>
              <span className="pointer-events-none relative mx-auto block w-fit max-w-full rounded-lg bg-surface/90 px-1.5 text-center text-xs leading-tight" style={{ marginTop: dots.length > 18 ? 30 : dots.length ? 20 : 4 }}>
                <span className="block whitespace-nowrap text-[11px] font-semibold uppercase leading-4 tracking-wide text-muted" data-testid="map-tag">{t.tag}</span>
                <span className="block truncate text-[13px] font-bold leading-[18px] text-ink">{t.name}</span>
                <span className="block truncate text-ink-2">{t.off || s.type === "line" || s.type === "plug" || t.behind ? sub(s, t) : <>{clients(t.active, t.n)}{heard(t.people).strength.weak > 0 && <span className="is-off font-semibold"> · {heard(t.people).strength.weak} weak</span>}</>}</span>
              </span>
            </div>
          );
        })}

        {/* The router: its picture, name and model, and every port as it is on the front of it. */}
        <div className={`absolute rounded-2xl border-2 bg-surface ${picked === "router" ? "border-focus ring-2 ring-focus" : "border-line-strong"} ${dim("router")}`} style={at(draw.router.x, draw.router.y, CARD_W, card)} data-testid="map-router">
          <button type="button" data-testid="map-router-head" aria-pressed={picked === "router"} onClick={() => onPick("router")} {...hover("router")} className="flex h-[88px] w-full items-center gap-3 rounded-t-[14px] px-3 text-left hover:bg-soft" style={map.routerOnline || map.byLogins ? undefined : paint("off")}>
            <span className="grid h-16 w-20 shrink-0 place-items-center overflow-hidden"><RouterPicture router={{ ip: "", hardwareModel: boardOf(map) }} className="max-h-16 w-full" /></span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-base font-bold text-ink">{routerName}</span>
              {map.model && <span className="block truncate text-xs font-semibold text-muted" data-testid="map-model">{map.model}</span>}
              <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-2"><StatusLight level={map.routerOnline ? "good" : map.byLogins ? "off" : "problem"} size={7} />{map.routerOnline ? clients(map.active, map.online + map.waiting) : map.byLogins ? "Quiet" : "Offline"}</span>
            </span>
          </button>
          {map.ports.length > 0 && (
            <div className="flex flex-wrap justify-center gap-1 border-t border-line px-2 pt-1.5">
              {map.ports.map((p) => {
                const id = `port:${p.name}`, used = usedPort(map, p), up = map.routerOnline ? p.up : null;
                const lost = used && (isLost(map, p) || (p.role === "internet" && up === false));
                return (
                  <button key={p.name} type="button" data-testid="map-port" data-port={p.name} data-empty={!used} aria-pressed={picked === id} aria-label={`${p.name}: ${lost ? "no signal" : used ? "in use" : "not connected"}`} onClick={() => onPick(id)} {...hover(id)} className={`truncate rounded-md border px-0.5 text-center text-xs font-bold transition ${used ? "text-ink" : "border-dashed font-normal text-muted"} ${picked === id ? "border-focus ring-2 ring-focus" : "border-line-strong hover:border-ink-2"}`} style={{ width: JACK_W, height: JACK_H, ...paint(lost ? "off" : used && up ? "on" : "idle") }}>{short(p.name)}</button>
                );
              })}
            </div>
          )}
        </div>

        {draw.tags.map((t) => <span key={`${t.port}|${t.to}`} data-testid="map-port-tag" className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-line bg-surface px-2 text-[11px] font-semibold leading-5 text-ink-2 ${dim(t.to)}`} style={{ left: t.x, top: t.y }}>{t.port}</span>)}
      </MapCanvas>
      {about && over && <HoverCard facts={about} near={over.near} />}
    </>
  );
}
