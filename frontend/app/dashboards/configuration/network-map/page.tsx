"use client";

// Configuration → Network Map: a router's ports, what is plugged into each, what is behind that, and the people on it.

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Network, Search } from "lucide-react";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { ago } from "@/components/dashboard/accesspoints/apLive";
import { DeviceList, type ListedRouter } from "@/components/dashboard/networkmap/DeviceList";
import { MapDetails } from "@/components/dashboard/networkmap/MapDetails";
import { NetworkMapView } from "@/components/dashboard/networkmap/NetworkMapView";
import { KIND_LABEL, type NetworkMapData } from "@/components/dashboard/networkmap/layout";

function Notice({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return <p className="mb-4 rounded-xl border border-line bg-soft/60 px-4 py-3 text-sm text-ink" data-testid={testId}>{children}</p>;
}

function NetworkMapInner() {
  const { routers } = useDashboard();
  const params = useSearchParams();
  const navigate = useRouter();
  const choices = routers.filter((r) => r.provisioningToken && (r as { vendor?: string }).vendor !== "Ruijie");
  const wanted = params.get("router");
  const router = choices.find((r) => r.ip === wanted) ?? choices[0];
  const ip = router?.ip ?? "";
  const [view, setView] = useState<"map" | "list">("map");
  const [list, setList] = useState<ListedRouter[] | null>(null);
  const [data, setData] = useState<{ ip: string; map: NetworkMapData } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const turn = useRef(0);

  useEffect(() => {
    if (!ip) return;
    if (view === "list") return;
    let live = true;
    const load = async () => {
      const mine = ++turn.current;
      try {
        const response = await fetch(`/api/routers/map?ip=${encodeURIComponent(ip)}`, { cache: "no-store", credentials: "same-origin" });
        const json = (await response.json().catch(() => ({}))) as NetworkMapData & { message?: string };
        if (!live || mine !== turn.current) return; // a newer answer is on its way
        if (!response.ok) return setError(json.message || "The map could not be loaded.");
        setData({ ip, map: json });
        setError(null);
      } catch {
        if (live && mine === turn.current) setError("Could not reach the server. Trying again.");
      }
    };
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, 8000);
    return () => { live = false; window.clearTimeout(first); window.clearInterval(id); };
  }, [ip, again, view]);

  // The list covers every router at once.
  useEffect(() => {
    if (view !== "list") return;
    let live = true;
    const load = async () => {
      try {
        const response = await fetch("/api/routers/map", { cache: "no-store", credentials: "same-origin" });
        const json = (await response.json().catch(() => ({}))) as { routers?: ListedRouter[]; message?: string };
        if (!live) return;
        if (!response.ok || !json.routers) return setError(json.message || "The list could not be loaded.");
        setList(json.routers);
        setError(null);
      } catch {
        if (live) setError("Could not reach the server. Trying again.");
      }
    };
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, 10_000);
    return () => { live = false; window.clearTimeout(first); window.clearInterval(id); };
  }, [view]);

  async function save(mac: string, change: object) {
    setBusy(true);
    try {
      const response = await fetch(`/api/routers/map?ip=${encodeURIComponent(ip)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mac, ...change }) });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { message?: string }).message || "That was not saved.");
      setAgain((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const map = data?.ip === ip ? data.map : null;
  const on = map?.devices.filter((d) => d.state === "on").length ?? 0;
  const off = map?.devices.filter((d) => d.state === "off") ?? [];
  const cut = map?.devices.filter((d) => d.state === "cut").length ?? 0;
  const guess = map?.devices.some((d) => d.link === "guess") || !!map?.shared.length;

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-ink md:text-4xl">
          Network Map
          <InfoTip label="About the network map">
            Each port of the router, what is plugged into it, and the clients on it. Tap a port, a device or a group of clients to see more. Clients are
            matched by their device, never by the name of the access point, so two access points with the same name are counted apart. A device shows
            as off a few minutes after it stops answering.
          </InfoTip>
        </h1>
        {choices.length > 0 && (
          <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="flex h-10 rounded-lg border border-line bg-surface p-1 text-sm font-semibold" role="group" aria-label="View">
              {(["map", "list"] as const).map((v) => (
                <button key={v} type="button" data-testid={`map-view-${v}`} aria-pressed={view === v} onClick={() => { setError(null); setView(v); }} className={`rounded-md px-3 ${view === v ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-soft"}`}>
                  {v === "map" ? "Map" : "List"}
                </button>
              ))}
            </div>
            {view === "map" && <select
              aria-label="Router"
              data-testid="map-router-pick"
              value={ip}
              onChange={(e) => { setPicked(null); navigate.replace(`/dashboards/configuration/network-map?router=${encodeURIComponent(e.target.value)}`); }}
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm font-semibold text-ink sm:max-w-64"
            >
              {choices.map((r) => <option key={r.ip} value={r.ip}>{r.name}</option>)}
            </select>}
            <label className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm sm:flex-none">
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
          <Link href="/dashboards/configuration/routers" className="mt-1 inline-block text-xs font-semibold text-ink underline">Go to Routers</Link>
        </div>
      ) : view === "list" ? (
        list ? <DeviceList routers={list} query={query} /> : !error && <p className="py-16 text-center text-sm text-muted">Loading the list…</p>
      ) : !map ? (
        !error && <p className="py-16 text-center text-sm text-muted">Loading the map…</p>
      ) : (
        <>
          {!map.collecting ? (
            <Notice testId="map-not-collecting">This business&apos;s routers do not send their ports yet. Give it early access to Network Map (Super admin → New features) to see its live map.</Notice>
          ) : !map.routerOnline ? (
            <Notice testId="map-offline">The router is offline, so its devices and clients cannot be checked right now. This is what was last known.</Notice>
          ) : !map.reportAt ? (
            <Notice testId="map-waiting">Waiting for the router&apos;s first report. It comes within about a minute.</Notice>
          ) : null}

          <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-2" data-testid="map-summary">
            <span><b className="tabular-nums text-ink">{map.online}</b> online</span>
            {map.waiting > 0 && <span><b className="tabular-nums text-ink">{map.waiting}</b> not signed in</span>}
            <span><b className="tabular-nums text-ink">{on}</b> {on === 1 ? "device" : "devices"} on</span>
            {off.length > 0 && <span className="font-semibold" style={{ color: "#b91c1c" }}>{off.length} off: {off.map((d) => `${d.name}${d.port ? ` (${d.port})` : ""}`).join(", ")}</span>}
            {cut > 0 && <span>{cut} cut off</span>}
            <span className="ml-auto text-xs text-faint">{map.reportAt ? `Updated ${ago(map.reportAt)}` : ""}</span>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-3 sm:p-5">
            <NetworkMapView map={map} routerName={router.name.split(" (")[0]} picked={picked} onPick={(id) => setPicked((p) => (p === id ? null : id))} query={query} />
            {guess && (
              <p className="mt-3 flex items-center gap-2 text-xs text-muted" data-testid="map-legend">
                <svg width="30" height="6" aria-hidden><path d="M0 3H30" stroke="#16a34a" strokeWidth="2" strokeDasharray="5 4" /></svg>
                Worked out, not certain. Tap the device to correct it.
              </p>
            )}
          </div>

          {picked && <MapDetails map={map} picked={picked} onClose={() => setPicked(null)} save={(mac, change) => void save(mac, change)} busy={busy} />}

          {map.events.length > 0 && (
            <article className="mt-4 rounded-2xl border border-line bg-surface p-4 sm:p-5" data-testid="map-events">
              <h2 className="mb-2 text-base font-bold text-ink">Went off or came back</h2>
              <ul className="grid gap-x-8 text-sm md:grid-cols-2">
                {map.events.slice(0, 10).map((e, i) => (
                  <li key={`${e.at}${i}`} className="flex items-center gap-2 border-b border-line-soft py-1.5">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: e.off ? "#dc2626" : "#16a34a" }} />
                    <span className="min-w-0 flex-1 truncate text-ink">{e.name} <span className="text-muted">{KIND_LABEL[e.kind]}{e.port ? `, ${e.port}` : ""}</span></span>
                    <span className="shrink-0 text-xs text-muted">{e.off ? "Off" : "Back on"} · {new Date(e.at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  </li>
                ))}
              </ul>
            </article>
          )}
        </>
      )}
    </section>
  );
}

export default function NetworkMapPage() {
  return <Suspense><NetworkMapInner /></Suspense>;
}
