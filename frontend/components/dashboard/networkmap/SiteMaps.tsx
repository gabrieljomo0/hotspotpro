"use client";

// Every router of the business with its own map, under the site it stands on.

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { StatusLight } from "@/components/dashboard/routers/StatusLight";
import type { ListedRouter } from "./DeviceList";
import { everyone, onMap } from "./layout";
import { measured } from "./flow";
import { Legend, NetworkMapPanel } from "./NetworkMapPanel";
import { heard } from "./signals";

export type SiteGroup = { id: string; name: string; routers: ListedRouter[] };
const spot = (ip: string) => `map-of-${ip.replace(/[^A-Za-z0-9]/g, "-")}`;

/** Straight there, and again once the maps around it are drawn and have their real height. */
const goTo = (ip: string) => { for (const wait of [0, 150, 500]) window.setTimeout(() => document.getElementById(spot(ip))?.scrollIntoView({ block: "start" }), wait); };

/** With fifty routers only the maps near the screen are drawn. Once drawn, a map stays. */
function WhenNear({ id, always, children }: { id: string; always: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const seen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setNear(true); }, { rootMargin: "600px" });
    seen.observe(el);
    return () => seen.disconnect();
  }, [near]);
  return <div ref={box} id={id} className="scroll-mt-20" style={near || always ? undefined : { minHeight: 420 }}>{(near || always) && children}</div>;
}

export function SiteMaps({ groups, query, reload, open }: { groups: SiteGroup[]; query: string; reload: () => void; open: (ip: string) => void }) {
  const [closed, setClosed] = useState<string[]>([]);
  const q = query.trim().toLowerCase();
  const shown = groups.map((g) => ({ ...g, routers: g.routers.filter((r) => onMap(r.name, r.map, q)) })).filter((g) => g.routers.length);
  const maps = shown.flatMap((g) => g.routers.map((r) => r.map));
  // One nameless group: the business does not use sites, so there is nothing to head.
  const headed = groups.length > 1 || !!groups[0]?.id;
  if (!shown.length) return <p className="rounded-2xl border border-line bg-surface px-5 py-10 text-center text-sm text-muted" data-testid="map-no-match">Nothing matches.</p>;
  return (
    <div className="space-y-6" data-testid="map-all">
      <Legend moving={maps.some(measured)} byLogins={maps.every((m) => m.byLogins)} guess={maps.some((m) => m.shared.length > 0 || m.devices.some((d) => d.link === "guess"))} />
      {shown.map((g, nth) => {
        const isOpen = !!q || !closed.includes(g.id);
        const online = g.routers.filter((r) => r.map.routerOnline).length;
        const clients = g.routers.reduce((n, r) => n + r.map.online + r.map.waiting, 0);
        const off = g.routers.reduce((n, r) => n + r.map.devices.filter((d) => d.state === "off").length, 0);
        const weak = heard(g.routers.flatMap((r) => everyone(r.map))).strength.weak;
        return (
          <section key={g.id} data-testid="map-site" data-site={g.id}>
            {headed && (
              <button type="button" aria-expanded={isOpen} onClick={() => setClosed((c) => (c.includes(g.id) ? c.filter((x) => x !== g.id) : [...c, g.id]))} className="mb-3 flex w-full flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl border border-line bg-soft/60 px-4 py-3 text-left text-sm text-ink-2 hover:bg-soft" data-testid="map-site-head">
                <span className="flex items-center gap-2 text-lg font-bold text-ink"><ChevronDown size={18} className={`transition ${isOpen ? "" : "-rotate-90"}`} />{g.name}</span>
                <span><b className="tabular-nums text-ink">{online}</b> of {g.routers.length} {g.routers.length === 1 ? "router" : "routers"} online</span>
                <span><b className="tabular-nums text-ink">{clients}</b> {clients === 1 ? "client" : "clients"}</span>
                {off > 0 && <span className="is-off font-semibold">{off} {off === 1 ? "device" : "devices"} off</span>}
                {weak > 0 && <span className="is-off font-semibold">{weak} with a weak signal</span>}
              </button>
            )}
            {isOpen && g.routers.length > 2 && (
              <div className="mb-4 flex flex-wrap gap-2" data-testid="map-jump">
                {g.routers.map((r) => (
                  <button key={r.ip} type="button" onClick={() => goTo(r.ip)} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink hover:border-line-strong">
                    <StatusLight level={r.map.routerOnline ? "good" : r.map.byLogins ? "off" : "problem"} size={7} />{r.name.split(" (")[0]}<span className="font-normal tabular-nums text-muted">{r.map.online + r.map.waiting}</span>
                  </button>
                ))}
              </div>
            )}
            {isOpen && (
              <div className="space-y-6">
                {g.routers.map((r, i) => (
                  <WhenNear key={r.ip} id={spot(r.ip)} always={!!q || (nth === 0 && i < 2)}>
                    <NetworkMapPanel ip={r.ip} name={r.name} query={query} feed={{ map: r.map, reload, open: () => open(r.ip) }} />
                  </WhenNear>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
