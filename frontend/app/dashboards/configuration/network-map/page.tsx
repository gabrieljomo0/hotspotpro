"use client";

// Configuration → Network Map: a router's ports, what is plugged into each, what is behind that, and the people on it.

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Network, Search } from "lucide-react";
import { noConfiguration, useMe } from "@/components/dashboard/shared/useMe";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { DeviceList, type ListedRouter } from "@/components/dashboard/networkmap/DeviceList";
import { SiteMaps, type SiteGroup } from "@/components/dashboard/networkmap/SiteMaps";
import { FormPicker } from "@/components/dashboard/networkmap/MapForm";
import { NetworkMapPanel, Notice } from "@/components/dashboard/networkmap/NetworkMapPanel";

function NetworkMapInner() {
  const { routers, cloudGateways, businessLocations } = useDashboard();
  const me = useMe();
  const params = useSearchParams();
  const navigate = useRouter();
  const choices = [...routers, ...cloudGateways].filter((r) => r.provisioningToken);
  const wanted = params.get("router");
  const router = choices.find((r) => r.ip === wanted) ?? choices[0];
  const ip = router?.ip ?? "";
  // Several routers: all of them on one page first. A link to one router opens that one.
  const [chosen, setView] = useState<"all" | "map" | "list" | null>(null);
  const view = chosen ?? (choices.length > 1 && !wanted ? "all" : "map");
  const [again, setAgain] = useState(0);
  const [site, setSite] = useState("");
  const [list, setList] = useState<ListedRouter[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // The list, and all maps together, cover every router at once.
  useEffect(() => {
    if (view === "map") return;
    let live = true;
    const load = async () => {
      try {
        const response = await fetch("/api/routers/map", { cache: "no-store", credentials: "same-origin" });
        const json = (await response.json().catch(() => ({}))) as { routers?: ListedRouter[]; message?: string };
        if (!live) return;
        if (!response.ok || !json.routers) return setError(json.message || "The list could not be loaded.");
        // Working routers first, then the busiest.
        const weight = (r: ListedRouter) => Number(r.map.routerOnline) * 1e6 + r.map.online + r.map.waiting + r.map.devices.length;
        setList([...json.routers].sort((a, b) => weight(b) - weight(a)));
        setError(null);
      } catch {
        if (live) setError("Could not reach the server. Trying again.");
      }
    };
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, 10_000);
    return () => { live = false; window.clearTimeout(first); window.clearInterval(id); };
  }, [view, again]);

  // Every router under the site it stands on; the ones without a site last.
  const siteOf = (ip: string) => { const id = choices.find((r) => r.ip === ip)?.siteId; return businessLocations.find((s) => s.id === id); };
  const groups: SiteGroup[] = [];
  for (const r of list ?? []) {
    const at = siteOf(r.ip), id = at?.id ?? "";
    const group = groups.find((g) => g.id === id);
    if (group) group.routers.push(r);
    else groups.push({ id, name: at?.name ?? "No site", routers: [r] });
  }
  groups.sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const picked = site && groups.some((g) => (g.id || "none") === site) ? groups.filter((g) => (g.id || "none") === site) : groups;

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          Network Map
          <InfoTip label="About the network map">
            Every router and gateway you have connected: what is on it, and the clients on each device. A MikroTik also shows each of its ports. Tap a port, a device or a group of clients to see more. Clients are
            matched by their device, never by the name of the access point, so two access points with the same name are counted apart. A device shows
            as off a few minutes after it stops answering.
          </InfoTip>
        </h1>
        {choices.length > 0 && (
          <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="flex h-10 rounded-lg border border-line bg-surface p-1 text-sm font-semibold" role="group" aria-label="View">
              {(choices.length > 1 ? (["all", "map", "list"] as const) : (["map", "list"] as const)).map((v) => (
                <button key={v} type="button" data-testid={`map-view-${v}`} aria-pressed={view === v} onClick={() => { setError(null); setView(v); }} className={`rounded-md px-3 ${view === v ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-soft"}`}>
                  {v === "all" ? "All routers" : v === "map" ? (choices.length > 1 ? "One router" : "Map") : "List"}
                </button>
              ))}
            </div>
            {view !== "list" && <FormPicker />}
            {view !== "map" && groups.length > 1 && (
              <select aria-label="Site" data-testid="map-site-pick" value={picked === groups ? "" : site} onChange={(e) => setSite(e.target.value)} className="h-10 min-w-40 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm font-semibold text-ink sm:max-w-56">
                <option value="">All sites ({groups.length})</option>
                {groups.map((g) => <option key={g.id || "none"} value={g.id || "none"}>{g.name} ({g.routers.length})</option>)}
              </select>
            )}
            {view === "map" && <select
              aria-label="Router"
              data-testid="map-router-pick"
              value={ip}
              onChange={(e) => { navigate.replace(`/dashboards/configuration/network-map?router=${encodeURIComponent(e.target.value)}`); }}
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm font-semibold text-ink sm:max-w-64"
            >
              {choices.map((r) => <option key={r.ip} value={r.ip}>{r.name}</option>)}
            </select>}
            <label className="flex h-10 min-w-40 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm sm:flex-none">
              <Search size={14} className="shrink-0 text-faint" />
              <input value={query} data-testid="map-search" onChange={(e) => setQuery(e.target.value)} placeholder="Voucher, phone or device" className="w-full min-w-0 bg-transparent outline-none placeholder:text-faint sm:w-44" />
            </label>
          </div>
        )}
      </div>

      {error && <Notice testId="map-error">{error}</Notice>}
      {!router ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center" data-testid="map-empty">
          <Network size={28} className="mx-auto text-faint" />
          <p className="mt-2 text-sm font-semibold text-ink">No connected router yet</p>
          {!noConfiguration(me) && <Link href="/dashboards/configuration/routers" className="mt-1 inline-block text-xs font-semibold text-ink underline">Go to Routers</Link>}
        </div>
      ) : view === "all" ? (
        !list ? !error && <p className="py-16 text-center text-sm text-muted">Loading the maps…</p> : (
          <SiteMaps groups={picked} query={query} reload={() => setAgain((n) => n + 1)} open={(to) => { setView("map"); navigate.replace(`/dashboards/configuration/network-map?router=${encodeURIComponent(to)}`); }} />
        )
      ) : view === "list" ? (
        list ? <DeviceList routers={picked.flatMap((g) => g.routers)} query={query} /> : !error && <p className="py-16 text-center text-sm text-muted">Loading the list…</p>
      ) : <NetworkMapPanel key={ip} ip={ip} name={router.name} query={query} addHref={router.vendor === "Cloud" ? `/dashboards/configuration/virtual-gateway/${encodeURIComponent(ip)}` : undefined} />}
    </section>
  );
}

export default function NetworkMapPage() {
  return <Suspense><NetworkMapInner /></Suspense>;
}
