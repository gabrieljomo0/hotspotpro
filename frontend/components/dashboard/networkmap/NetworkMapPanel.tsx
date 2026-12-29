"use client";

// One router's live map with everything under it: on the router's own page, on a gateway's page and on Network Map.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { ago } from "@/components/dashboard/accesspoints/apLive";
import { KIND_LABEL, type NetworkMapData, everyone, personText, placeOf, realLines } from "./layout";
import { CopyCommand, isThere, MapDetails } from "./MapDetails";
import { flowOf, flowText, measured, runs } from "./flow";
import { FormPicker, useMapForm } from "./MapForm";
import { NetworkMapView } from "./NetworkMapView";
import { heard } from "./signals";
import { STRENGTH, type Strength } from "@/components/dashboard/signal/signalText";

export function Notice({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return <p className="mb-4 rounded-xl border border-line bg-soft/60 px-4 py-3 text-sm text-ink" data-testid={testId}>{children}</p>;
}

/** One kind of line, for the legend. */
function Key({ children, color = "#16a34a", dash, moving }: { children: React.ReactNode; color?: string; dash?: boolean; moving?: boolean }) {
  return <span className="inline-flex items-center gap-1.5"><svg width="34" height="8" aria-hidden><path d="M1 4H33" stroke={color} strokeWidth="2" strokeDasharray={dash ? "5 4" : undefined} />{moving && [6, 17, 28].map((x) => <circle key={x} cx={x} cy="4" r="3.2" fill={color} />)}</svg>{children}</span>;
}

/** What the lines of the map mean. */
export function Legend({ moving, byLogins, guess, className = "" }: { moving: boolean; byLogins: boolean; guess: boolean; className?: string }) {
  const pictures = useMapForm() === "pictures";
  if (pictures) return null; // its lights and words say it all
  return (
    <p className={`flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted ${className}`} data-testid="map-legend">
      {moving ? <><Key moving>Data is running</Key><Key>Connected, no data right now</Key></> : <span className="inline-flex items-center gap-1"><Key>Connected</Key><InfoTip label="Why nothing moves">{byLogins ? "Dots run along a line while data runs through it. This gateway does not tell how much goes through it, so its lines stay still." : "Dots run along a line while data runs through it. That starts by itself about a minute after the router has sent its first counts."}</InfoTip></span>}
      <Key color="#dc2626">Off or no signal</Key>
      {guess && <Key dash>Worked out, not certain: tap the device to correct it</Key>}
    </p>
  );
}

/**
 * `query` comes from the page around it; without one the panel has its own search box. `feed`: the page loads the
 * maps of several routers at once, so this one is drawn small, under its own name.
 */
export function NetworkMapPanel({ ip, name, feed, query: given, addHref = `/dashboards/configuration/access-points/create?router=${encodeURIComponent(ip)}` }: { ip: string; name: string; feed?: { map: NetworkMapData; reload: () => void; open: () => void }; query?: string; addHref?: string }) {
  const asked = useSearchParams().get("device"); // opened from a list of devices
  const [data, setData] = useState<{ ip: string; map: NetworkMapData } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(asked ? `d:${asked}` : null);
  /** The client that was looked for and whose card was closed again. */
  const [shut, setShut] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const turn = useRef(0);
  const query = given ?? typed;

  const fed = !!feed;
  useEffect(() => {
    if (fed) return;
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
  }, [ip, again, fed]);

  async function save(mac: string, change: object) {
    setBusy(true);
    try {
      const response = await fetch(`/api/routers/map?ip=${encodeURIComponent(ip)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mac, ...change }) });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { message?: string }).message || "That was not saved.");
      setAgain((n) => n + 1);
      feed?.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const map = feed ? feed.map : data?.ip === ip ? data.map : null;
  // One client was looked for and found: open what they are on, with them on its coverage map.
  const q = query.trim().toLowerCase();
  const hits = map && q ? everyone(map).filter((p) => personText(p).includes(q)) : [];
  const sought = hits.length === 1 ? hits[0].mac : null;
  const open = picked ?? (map && sought && sought !== shut ? placeOf(map, sought)?.pick ?? null : null);
  const close = () => { setPicked(null); setShut(sought); };
  const bare = !!map && !map.ports.length && !map.devices.length && !map.online && !map.waiting;
  const h = map ? heard(everyone(map)) : null;
  const on = map?.devices.filter((d) => d.state === "on").length ?? 0;
  const off = map?.devices.filter((d) => d.state === "off") ?? [];
  const cut = map?.devices.filter((d) => d.state === "cut").length ?? 0;
  const isps = map ? realLines(map) : [];
  const data0 = map ? flowOf(map, "router") : null;
  const guess = map?.devices.some((d) => d.link === "guess") || !!map?.shared.length;

  return (
    <div data-testid="network-map-panel" data-ip={ip}>
      {given === undefined && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
        <FormPicker />
        <label className="flex h-10 w-full items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm sm:w-64">
          <Search size={14} className="shrink-0 text-faint" />
          <input value={typed} data-testid="map-search" onChange={(e) => setTyped(e.target.value)} placeholder="Voucher, phone or device" className="w-full min-w-0 bg-transparent outline-none placeholder:text-faint" />
        </label>
        </div>
      )}
      {error && <Notice testId="map-error">{error}</Notice>}
      {!map ? (
        !error && <p className="py-16 text-center text-sm text-muted">Loading the map…</p>
      ) : (
        <>
          {feed ? null : !map.collecting ? (
            <Notice testId="map-not-collecting">This business&apos;s routers do not send their ports yet. Give it early access to Network Map (Super admin → New features) to see its live map.</Notice>
          ) : map.byLogins ? (
            <Notice testId="map-by-logins">
              {map.routerOnline ? "This gateway does not report its ports or cables, so the map shows who is signed in through it and on which access point." : "Nobody has signed in through this gateway lately, so its devices cannot be checked right now."}
              {" "}
              <InfoTip label="What can be seen">
                Access points appear by themselves once a customer signs in through them, when the gateway names them. Add the others, and your
                point-to-point links, yourself. A MikroTik access point or link reports by itself after you paste a command on it: then you see
                when it is off and who is on it. For any device you can tap it and set what it is connected through.
              </InfoTip>
            </Notice>
          ) : !map.routerOnline ? (
            <Notice testId="map-offline">The router is offline, so its devices and clients cannot be checked right now. This is what was last known.</Notice>
          ) : !map.reportAt ? (
            <Notice testId="map-waiting">Waiting for the router&apos;s first report. It comes within about a minute.</Notice>
          ) : null}

          <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-2" data-testid="map-summary">
            {feed && <h2 className="text-base font-bold text-ink">{name.split(" (")[0]}{!map.routerOnline && <span className={`ml-2 text-sm font-semibold ${map.byLogins ? "text-muted" : "is-off"}`}>{map.byLogins ? "Quiet" : "Offline"}</span>}</h2>}
            <span className="inline-flex items-center gap-1.5">
              <b className="tabular-nums text-ink" data-testid="map-active">{map.active}</b> online
              <InfoTip label="Online, signed in and connected">Online: using the internet with a voucher now, the same number as on Active Users. Signed in: has a voucher that still works, also when the phone&apos;s screen is off. Connected: every phone on the network, signed in or not.</InfoTip>
            </span>
            {map.online > map.active && <span><b className="tabular-nums text-ink">{map.online}</b> signed in</span>}
            <span><b className="tabular-nums text-ink">{map.online + map.waiting}</b> connected</span>
            <span><b className="tabular-nums text-ink">{on}</b> {on === 1 ? "device" : "devices"} on</span>
            {off.length > 0 && <span className="font-semibold" style={{ color: "#dc2626" }}>{off.length} off: {off.map((d) => `${d.name}${d.port ? ` (${d.port})` : ""}`).join(", ")}</span>}
            {cut > 0 && <span>{cut} cut off</span>}
            {isps.length > 1 && (
              <span data-testid="map-lines-summary">
                {isps.some((l) => l.state) && <><b className="tabular-nums text-ink">{isps.filter((l) => l.state === "up").length}</b> of </>}
                {isps.length} internet lines{isps.some((l) => l.state) ? " working" : ""} · {map.mode}
              </span>
            )}
            {data0 && <span data-testid="map-data-now">Data now <b className="tabular-nums text-ink">{runs(data0) ? flowText(data0) : "none"}</b></span>}
            {h && h.known > 0 && (
              <span className="flex flex-wrap items-center gap-x-3" data-testid="map-signal-summary">
                Signal
                {(["strong", "good", "fair", "weak"] as Strength[]).filter((s) => h.strength[s]).map((s) => (
                  <span key={s} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STRENGTH[s].color }} /><b className="tabular-nums text-ink">{h.strength[s]}</b> {STRENGTH[s].label.toLowerCase()}</span>
                ))}
                <span>farthest <b className="tabular-nums text-ink">~{h.farthest} m</b></span>
              </span>
            )}
            {feed && <button type="button" onClick={feed.open} data-testid="map-open-one" className="ml-auto text-sm font-semibold text-ink underline-offset-2 hover:underline">Open</button>}
            <span className={feed ? "hidden" : "ml-auto text-xs text-faint"}>{map.reportAt ? `${map.byLogins ? "Last activity" : "Updated"} ${ago(map.reportAt)}` : ""}</span>
          </div>

          {bare ? <p className="rounded-2xl border border-line bg-surface px-4 py-5 text-sm text-muted" data-testid="map-bare">{map.byLogins ? "Its access points and clients show here once someone signs in through it." : "Its ports and devices show here once this router is set up and online."}</p> : <div className="rounded-2xl border border-line bg-surface pb-3">
            <NetworkMapView map={map} routerName={name.split(" (")[0]} picked={open} onPick={(id) => (id === open ? close() : setPicked(id))} query={query} tallest={feed ? 420 : 640} onClose={close} still={!picked}
              card={open && isThere(map, open) ? <MapDetails key={`${open}|${sought ?? ""}`} ip={ip} name={name.split(" (")[0]} map={map} picked={open} sought={sought} onClose={close} save={(mac, change) => void save(mac, change)} busy={busy} /> : null} />
            {!feed && <Legend className="mt-3 px-3" moving={measured(map)} byLogins={map.byLogins} guess={guess} />}
          </div>}

          {!feed && map.byLogins && map.edit && (
            <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="map-add">
              <Link href={addHref} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft"><Plus size={15} /> Add a device</Link>
              {map.deviceScript && <CopyCommand script={map.deviceScript} label="Copy command for a MikroTik device" />}
            </div>
          )}

          {!feed && map.events.length > 0 && (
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
    </div>
  );
}
