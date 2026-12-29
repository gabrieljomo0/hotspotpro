"use client";

// The network as a list: each router, every access point, link and switch on it, and the clients on each.

import { ChevronRight } from "lucide-react";
import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { KIND_LABEL, type NetworkMapData, deviceText, type MapDevice, type MapPerson, onlineOf, personText } from "./layout";
import { PeopleTable } from "./MapDetails";
import { STATE_LABEL, stateLevel } from "./NetworkMapView";
import { clients } from "./tiles";
import { heard, SignalBar } from "./signals";

export type ListedRouter = { ip: string; name: string; map: NetworkMapData };
type Row = { id: string; title: string; sub: string; device?: MapDevice; people: MapPerson[]; waiting: MapPerson[] };

function rowsOf({ map }: ListedRouter): Row[] {
  const name = (mac: string) => map.devices.find((d) => d.mac === mac)?.name ?? mac;
  const rows: Row[] = map.devices.map((d) => ({
    id: d.mac, title: d.name, device: d, people: d.people, waiting: d.waiting,
    sub: [KIND_LABEL[d.kind], d.model, d.port && `${d.port}${d.parent ? ` through ${name(d.parent)}` : ""}`, d.ip, d.mac].filter(Boolean).join(" · "),
  }));
  for (const s of map.shared) rows.push({ id: s.id, title: `On one of: ${s.among.map(name).join(", ")}`, sub: `${s.port} · which one is not known yet`, people: s.people, waiting: s.waiting });
  for (const p of map.ports) if (p.people.length + p.waiting.length) rows.push({ id: p.name, title: p.wifi ? `${p.name}, the router's own Wi-Fi` : `Straight on ${p.name}`, sub: p.wifi ? "" : "No access point heard on this port", people: p.people, waiting: p.waiting });
  if (map.unplaced.length) rows.push({ id: "loose", title: "Port not reported", sub: "", people: map.unplaced, waiting: [] });
  // Faults first, then the busiest.
  const bad = (r: Row) => Number(r.device?.state === "off") * 2 + Number(r.device?.state === "cut");
  return rows.sort((a, b) => bad(b) - bad(a) || b.people.length + b.waiting.length - a.people.length - a.waiting.length || a.title.localeCompare(b.title));
}

export function DeviceList({ routers, query = "" }: { routers: ListedRouter[]; query?: string }) {
  const q = query.trim().toLowerCase();
  const shown = routers
    .map((r) => ({ r, rows: rowsOf(r).filter((x) => !q || r.name.toLowerCase().includes(q) || (x.device ? deviceText(x.device) : `${x.title} ${x.sub}`.toLowerCase()).includes(q) || [...x.people, ...x.waiting].some((p) => personText(p).includes(q))) }))
    .filter((x) => !q || x.rows.length);
  if (!shown.length) return <p className="rounded-2xl border border-line bg-surface px-5 py-10 text-center text-sm text-muted">Nothing matches.</p>;
  return (
    <div className="space-y-4" data-testid="device-list">
      {shown.map(({ r, rows }) => {
        const off = r.map.devices.filter((d) => d.state === "off" || d.state === "cut").length;
        const on = r.map.devices.filter((d) => d.state === "on").length;
        return (
          <article key={r.ip} className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="list-router">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-soft/60 px-4 py-3 text-sm text-ink-2">
              <h2 className="text-base font-bold text-ink">{r.name.split(" (")[0]}</h2>
              <HealthTag level={r.map.routerOnline ? "good" : r.map.byLogins ? "off" : "problem"} label={r.map.routerOnline ? "Online" : r.map.byLogins ? "Quiet" : "Offline"} testId="list-router-state" />
              <span className="ml-auto">{on} on{off ? ` · ${off} off` : ""} · {r.map.active} online, {r.map.online + r.map.waiting} connected</span>
            </div>
            {rows.length === 0 ? (
              <p className="px-4 py-5 text-sm text-faint">{r.map.byLogins ? "Nobody has signed in through this gateway lately." : !r.map.routerOnline ? "The router is offline, so nothing on it can be checked." : r.map.reportAt ? "No access points heard and nobody online." : "Waiting for the router's first report."}</p>
            ) : (
              rows.map((x) => (
                <details key={x.id} open={!!q || undefined} className="group border-t border-line-soft" data-testid="list-device">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-soft/50 [&::-webkit-details-marker]:hidden">
                    <ChevronRight size={16} className="shrink-0 text-faint transition group-open:rotate-90" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{x.title}</span>
                      <span className="block truncate text-xs text-muted">{x.device && x.device.state !== "on" ? x.device.note : x.sub}</span>
                    </span>
                    {(() => { const h = heard([...x.people, ...x.waiting]); return h.known > 0 && <span className="hidden w-32 shrink-0 text-right text-xs text-muted sm:block"><span className="tabular-nums">~{h.about} m</span>{h.strength.weak > 0 && <span className="is-off font-semibold"> · {h.strength.weak} weak</span>}<SignalBar h={h} className="mt-1" /></span>; })()}
                    <span className="shrink-0 text-sm tabular-nums text-ink-2">{x.device && !x.people.length && !x.waiting.length && x.device.total + x.device.waitingTotal ? `${clients(x.device.active, x.device.total + x.device.waitingTotal)} behind it` : clients(onlineOf(x.people), x.people.length + x.waiting.length)}</span>
                    <span className="flex w-24 shrink-0 justify-end">{x.device && <HealthTag level={stateLevel(x.device.state)} label={STATE_LABEL[x.device.state]} testId="list-state" />}</span>
                  </summary>
                  <div className="px-4 pb-4 sm:pl-11">
                    {x.device && x.device.state !== "on" && <p className="mb-2 text-xs text-muted">{x.sub}</p>}
                    <PeopleTable people={x.people} waiting={x.waiting} />
                  </div>
                </details>
              ))
            )}
          </article>
        );
      })}
    </div>
  );
}
