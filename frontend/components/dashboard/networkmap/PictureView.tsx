"use client";

// The map in pictures, made for a phone: the ports one under the other on a line, and what is on each port as a photo
// with a light, its name, its maker and how many clients it has. It grows with the page, so nothing has to be dragged.
// The details of what is tapped open right under its row.

import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { Cloud, Globe, Plug, Users } from "lucide-react";
import { DeviceImage, RouterPicture } from "@/components/dashboard/routers/RouterPicture";
import { StatusLight } from "@/components/dashboard/routers/StatusLight";
import { TONE_COLOR as COLOR } from "./HoverCard";
import { boardOf, type Crowd, deviceText, isLost, KIND_TAG, lineText, lineTone, type MapDevice, type MapPort, type NetworkMapData, onlineOf, personText, realLines, type Tone } from "./layout";
import { usedPort } from "./shapes";
import { heard } from "./signals";
import { clients, crowdName, STATE_LABEL, stateLevel } from "./tiles";

/** "ether3" is written 3 under PORT; Wi-Fi and other names stay as they are. */
const shortPort = (name: string) => name.replace(/^ether/i, "").replace(/^sfp-sfpplus/i, "SFP+").replace(/^sfp/i, "SFP");

export function PictureView({ map, routerName, picked, onPick, query, card }: { map: NetworkMapData; routerName: string; picked: string | null; onPick: (id: string) => void; query: string; card?: ReactNode }) {
  const q = query.trim().toLowerCase();
  const has = (c: Crowd) => [...c.people, ...c.waiting].some((p) => personText(p).includes(q));
  const dim = (hit: boolean) => (q && !hit ? "opacity-30" : "");
  const ring = (id: string) => (picked === id ? "border-focus ring-2 ring-focus" : "border-transparent hover:border-line-strong");

  /** A device and then everything behind it, so what belongs together stands together. */
  const inOrder = (list: MapDevice[]): MapDevice[] => {
    const here = new Set(list.map((d) => d.mac)), out: MapDevice[] = [];
    const add = (d: MapDevice) => { if (out.includes(d)) return; out.push(d); list.filter((x) => x.parent === d.mac).forEach(add); };
    list.filter((d) => !d.parent || !here.has(d.parent)).forEach(add);
    list.forEach(add);
    return out;
  };
  const sharing = new Set(map.shared.flatMap((s) => s.among));

  // The card is a whole row of its own; what comes after the tapped one moves up to fill the row above it.
  const grid = "mt-2 grid grid-flow-row-dense grid-cols-2 gap-1 -ml-9 sm:ml-0 sm:grid-cols-[repeat(auto-fill,132px)]";
  const shown = useRef<HTMLDivElement>(null);
  useEffect(() => { if (picked) shown.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [picked]);
  const details = (id: string) => picked === id && card && <div ref={shown} className="col-span-full my-2 max-w-xl scroll-mb-24 scroll-mt-20 rounded-2xl border border-line-strong bg-surface shadow-sm" data-testid="map-card">{card}</div>;

  const tile = "flex min-w-0 flex-col items-center rounded-xl border p-2 text-center leading-tight transition";
  const deviceTile = (d: MapDevice) => {
    const own = [...d.people, ...d.waiting], n = d.total + d.waitingTotal;
    const front = d.parent ? map.devices.find((x) => x.mac === d.parent) : undefined;
    const maker = [d.brand, d.name === d.model ? "" : d.model].filter(Boolean).join(" ") || KIND_TAG[d.kind];
    const weak = heard(own).strength.weak, id = `d:${d.mac}`;
    return (
      <Fragment key={d.mac}>
      <button type="button" data-testid="map-device" data-mac={d.mac} data-state={d.state} aria-pressed={picked === `d:${d.mac}`} onClick={() => onPick(`d:${d.mac}`)} className={`${tile} ${ring(`d:${d.mac}`)} ${dim(deviceText(d).includes(q) || has(d))}`}>
        <span className="relative">
          <DeviceImage mac={d.mac} model={d.model} name={d.name} kind={d.kind} className={`h-[72px] w-[84px] ${d.state === "on" ? "" : "opacity-60"}`} />
          <StatusLight level={stateLevel(d.state)} size={11} className="absolute! -right-1 -top-0.5" />
        </span>
        <span className="mt-1.5 line-clamp-2 w-full break-words text-sm font-bold text-ink">{d.name}</span>
        <span className="mt-0.5 line-clamp-2 w-full break-words text-xs text-muted">{maker}</span>
        <span className="mt-0.5 w-full text-xs text-ink-2">
          {d.state !== "on" ? <span className={d.state === "unknown" ? "" : "is-off font-semibold"}>{STATE_LABEL[d.state]}</span> : n > 0 ? <>{clients(d.active, n)}{!own.length && " behind it"}</> : d.kind === "ap" && !sharing.has(d.mac) ? clients(0, 0) : null}
        </span>
        {d.state === "on" && weak > 0 && <span className="is-off text-xs font-semibold">{weak} weak signal</span>}
        {front && <span className="mt-0.5 line-clamp-2 w-full break-words text-xs text-muted">{d.link === "guess" ? "likely through" : "through"} {front.name}</span>}
      </button>
      {details(id)}
      </Fragment>
    );
  };
  const crowdTile = (crowd: Crowd, pick: string) => {
    const n = crowd.people.length + crowd.waiting.length;
    return n > 0 && (
      <Fragment key={pick}>
      <button type="button" data-testid="map-people" data-shared={!!crowd.among} aria-pressed={picked === pick} onClick={() => onPick(pick)} className={`${tile} ${ring(pick)} ${dim(has(crowd))}`}>
        <span className="grid h-[72px] w-[72px] place-items-center rounded-full border border-line bg-soft text-ink"><Users size={28} strokeWidth={1.8} /></span>
        <span className="mt-1.5 text-sm font-bold text-ink">{clients(onlineOf(crowd.people), n)}</span>
        <span className="mt-0.5 text-xs text-muted">{crowd.among ? `shared by ${crowd.among.length} access points` : crowdName(map, pick, crowd)}</span>
      </button>
      {!pick.startsWith("port:") && details(pick)}
      </Fragment>
    );
  };

  const lines = realLines(map);
  const ways: { id: string; port: string; name: string; text: string; tone: Tone }[] = lines.length
    ? lines.map((l) => ({ id: `port:${l.port}`, port: l.port, name: l.label, text: lineText(l), tone: lineTone(l) }))
    : map.ports.filter((p) => p.role === "internet" && usedPort(map, p)).map((p) => { const up = map.routerOnline ? p.up : null; return { id: `port:${p.name}`, port: p.name, name: "Internet", text: up === null ? "Not checked" : up ? "Connected" : "No signal", tone: up === null ? "idle" : up ? "on" : "off" }; });
  const isWay = (p: MapPort) => ways.some((w) => w.port === p.name);
  const used = map.ports.filter((p) => !isWay(p) && usedPort(map, p));
  const empty = map.ports.filter((p) => !isWay(p) && !usedPort(map, p));
  const loose = map.devices.filter((d) => !map.ports.some((p) => p.name === d.port));
  const looseShared = map.shared.filter((s) => !map.ports.some((p) => p.name === s.port));
  const wire = map.routerOnline ? COLOR.on : COLOR.idle;
  const head = picked === "router" || (!!picked && (ways.some((w) => w.id === picked) || empty.some((p) => `port:${p.name}` === picked)));

  return (
    <div className="p-3 sm:p-5" role="group" aria-label={`Network map of ${routerName}`} data-testid="network-map" data-form="pictures">
      <div className="flex flex-wrap items-center gap-2">
        {ways.length === 0 && <span className="inline-flex items-center gap-2 px-1 text-sm font-semibold text-ink-2"><Cloud size={22} /> Internet</span>}
        {ways.map((w) => (
          <button key={w.id} type="button" data-testid="map-line" data-port={w.port} aria-pressed={picked === w.id} onClick={() => onPick(w.id)} className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 py-1.5 text-left leading-tight ${picked === w.id ? "border-focus ring-2 ring-focus" : "border-line-strong hover:border-ink-2"} ${dim(w.name.toLowerCase().includes(q))}`}>
            <Globe size={18} className="shrink-0" style={{ color: COLOR[w.tone] }} />
            <span><span className="block text-sm font-bold text-ink">{w.name}</span><span className="block text-xs text-ink-2">{w.text} · {w.port}</span></span>
          </button>
        ))}
      </div>
      <div className="ml-7 h-4 w-0 border-l-2 border-dashed" style={{ borderColor: wire }} aria-hidden />

      <button type="button" data-testid="map-router-head" aria-pressed={picked === "router"} onClick={() => onPick("router")} className={`flex w-full max-w-md items-center gap-3 rounded-2xl border p-3 text-left ${picked === "router" ? "border-focus ring-2 ring-focus" : "border-line-strong hover:border-ink-2"}`}>
        <span className="grid h-16 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-white p-1"><RouterPicture router={{ ip: "", hardwareModel: boardOf(map) }} className="max-h-14 w-full" /></span>
        <span className="min-w-0 leading-tight">
          <span className="block break-words text-base font-bold text-ink">{routerName}</span>
          {map.model && <span className="block text-xs text-muted" data-testid="map-model">{map.model}</span>}
          <span className="mt-1 flex items-center gap-1.5 text-xs text-ink-2"><StatusLight level={map.routerOnline ? "good" : map.byLogins ? "off" : "problem"} size={8} />{map.routerOnline ? clients(map.active, map.online + map.waiting) : map.byLogins ? "Quiet" : "Offline"}</span>
        </span>
      </button>
      {head && picked && details(picked)}

      {used.map((p, i) => {
        const id = `port:${p.name}`, up = map.routerOnline ? p.up : null, lost = isLost(map, p);
        const devices = inOrder(map.devices.filter((d) => d.port === p.name)), shared = map.shared.filter((s) => s.port === p.name);
        const own = p.people.length + p.waiting.length > 0;
        const unknown = !devices.length && !shared.length && !own;
        const tone: Tone = lost ? "off" : up ? "on" : "idle";
        return (
          <section key={p.name} className="relative pl-[68px] pt-5" data-testid="map-port-group" data-port={p.name}>
            <span className={`absolute left-7 top-0 w-0 border-l-2 border-dashed ${i === used.length - 1 ? "h-[52px]" : "h-full"}`} style={{ borderColor: wire }} aria-hidden />
            <span className="absolute left-7 top-[51px] w-10 border-t-2 border-dashed" style={{ borderColor: COLOR[tone] }} aria-hidden />
            <button type="button" data-testid="map-port" data-port={p.name} data-up={String(up)} aria-pressed={picked === id} onClick={() => onPick(id)} className={`relative flex h-16 min-w-16 flex-col items-center justify-center rounded-2xl border-2 bg-surface px-3 leading-none ${picked === id ? "ring-2 ring-focus" : ""}`} style={{ borderColor: COLOR[tone] }}>
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">{p.wifi ? "Wi-Fi" : "Port"}</span>
              <span className={`mt-1 font-bold text-ink ${/^\d+$/.test(shortPort(p.name)) ? "text-2xl" : "text-sm"}`}>{shortPort(p.name)}</span>
            </button>
            {lost && <span className="is-off ml-2 text-xs font-semibold">No signal</span>}
            <div className={grid}>
              {details(id)}
              {devices.map(deviceTile)}
              {shared.map((s) => crowdTile(s, `s:${s.id}`))}
              {own && crowdTile({ people: p.people, waiting: p.waiting }, id)}
              {unknown && (
                <button type="button" data-testid="map-plug" onClick={() => onPick(id)} className={`${tile} border-transparent hover:border-line-strong ${dim(false)}`}>
                  <span className="grid h-[72px] w-[72px] place-items-center rounded-full border border-dashed border-line-strong text-ink-2"><Plug size={26} /></span>
                  <span className="mt-1.5 text-sm font-bold text-ink">{p.role === "admin" ? "Admin port" : "A device is plugged in"}</span>
                  <span className="mt-0.5 text-xs text-muted">No clients on it yet</span>
                </button>
              )}
            </div>
          </section>
        );
      })}

      {(loose.length > 0 || looseShared.length > 0 || map.unplaced.length > 0) && (
        <section className="mt-6" data-testid="map-loose">
          <p className="text-sm font-bold text-ink">Port not known yet</p>
          <div className={`${grid} ml-0!`}>
            {inOrder(loose).map(deviceTile)}
            {looseShared.map((s) => crowdTile(s, `s:${s.id}`))}
            {crowdTile({ people: map.unplaced, waiting: [] }, "loose")}
          </div>
        </section>
      )}

      {empty.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-1.5 text-xs text-muted" data-testid="map-empty-ports">
          <span className="mr-1 font-semibold">Nothing on</span>
          {empty.map((p) => <button key={p.name} type="button" data-testid="map-port" data-port={p.name} data-empty aria-pressed={picked === `port:${p.name}`} onClick={() => onPick(`port:${p.name}`)} className={`h-8 rounded-lg border border-dashed px-2.5 font-semibold text-ink-2 ${picked === `port:${p.name}` ? "border-focus ring-2 ring-focus" : "border-line-strong hover:border-ink-2"}`}>{p.name}</button>)}
        </div>
      )}
    </div>
  );
}
