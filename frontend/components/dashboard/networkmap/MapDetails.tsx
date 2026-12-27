"use client";

// Under the map: whatever was tapped on it. A device (what it is, where it hangs, who is on it), a port, or a group of people.

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Copy, X } from "lucide-react";
import { SetupTips } from "@/components/dashboard/accesspoints/SetupTips";
import { DevicePhotoButtons } from "@/components/dashboard/routers/devicePhotos";
import { DevicePicture } from "@/components/dashboard/routers/RouterPicture";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { canUse } from "@/components/dashboard/shared/features";
import { useMe } from "@/components/dashboard/shared/useMe";
import { DistanceMap } from "@/components/dashboard/signal/DistanceMap";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { DevicePageButton } from "./DevicePageButton";
import { factsOf } from "./facts";
import { FactRows } from "./HoverCard";
import { type DeviceKind, KIND_LABEL, type MapDevice, type MapPerson, type NetworkMapData, everyone, onPort, placeOf, realLines, spareLine } from "./layout";
import { STATE_LABEL, stateLevel } from "./NetworkMapView";
import { DISTANCE_TIP, SignalShares, strengthOfPerson } from "./signals";
import { dbmText, rangeText, STRENGTH, type Strength } from "@/components/dashboard/signal/signalText";

const FIELD = "h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none focus:border-focus";
const LABEL = "mb-1 block text-xs font-semibold text-muted";

const Away = ({ p }: { p: MapPerson }) => <td className="whitespace-nowrap py-1.5 pr-4 tabular-nums text-ink">{p.distance ? <>~{p.distance.about} m <span className="text-xs text-faint">({rangeText(p.distance)})</span></> : <span className="text-faint">—</span>}</td>;
function Strong({ p }: { p: MapPerson }) {
  const s = strengthOfPerson(p);
  return <td className="whitespace-nowrap py-1.5 pr-4 text-ink" data-testid="map-person-signal">{s ? <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: STRENGTH[s].color }} />{STRENGTH[s].label} <span className="text-xs tabular-nums text-faint">{dbmText(Number(p.signal))}</span></span> : <span className="text-faint">—</span>}</td>;
}

const MEANS: Record<Strength, string> = {
  strong: "The Wi-Fi is fast and steady here.",
  good: "Good enough for video and calls.",
  fair: "It works, but can slow down when many people are online.",
  weak: "Pages load slowly and the connection can drop. Coming closer helps, or move an access point nearer to them.",
};
/** One client's Wi-Fi in words, beside the others in the same place. */
function PersonReach({ p, all }: { p: MapPerson; all: MapPerson[] }) {
  const s = strengthOfPerson(p);
  if (!s) return <>How far away this phone is, and how well it receives the Wi-Fi, is not reported here.</>;
  const others = all.filter((x) => x !== p && Number(x.signal));
  const better = others.filter((x) => Number(p.signal) > Number(x.signal)).length;
  return (
    <>
      {p.distance && <>About <b>{p.distance.about} m</b> away, most likely {rangeText(p.distance)}. </>}
      Signal <b>{STRENGTH[s].label.toLowerCase()}</b> ({dbmText(Number(p.signal))}). {MEANS[s]}
      {others.length > 0 && <> {better === 0 ? "One of the weakest here." : better === others.length ? "The strongest here." : `Stronger than ${better} of the ${others.length} others here.`}</>}
    </>
  );
}

/** `chosen` and `onChoose`: the coverage map beside it shows the same client. `on`: what each of them is on. */
export function PeopleTable({ people, waiting, chosen, onChoose, on }: { people: MapPerson[]; waiting: MapPerson[]; chosen?: string | null; onChoose?: (mac: string | null) => void; on?: (mac: string) => string }) {
  const [own, setOwn] = useState<string | null>(null);
  const open = onChoose ? chosen : own;
  const setOpen = (mac: string) => (onChoose ?? setOwn)(open === mac ? null : mac);
  // The weakest first: those are the ones to look at.
  const all = [...people, ...waiting].sort((a, b) => (Number(a.signal) || 0) - (Number(b.signal) || 0));
  if (!all.length) return <p className="text-sm text-faint" data-testid="map-nobody">Nobody here right now.</p>;
  const signal = all.some((p) => p.signal);
  return (
    <div className={`overflow-auto ${onChoose ? "max-h-96" : "max-h-80"}`}>
      <table className="w-full min-w-[560px] text-left text-sm" data-testid="map-people-table">
        <thead className="text-xs text-muted">
          <tr>{["Voucher", "Device", ...(on ? ["Connected to"] : []), ...(signal ? ["Distance", "Signal"] : []), "IP address", "MAC address"].map((h) => <th key={h} className="py-1.5 pr-4 font-semibold">{h === "Distance" ? <span className="inline-flex items-center gap-1">{h}<InfoTip label="About the distance">{DISTANCE_TIP}</InfoTip></span> : h}</th>)}</tr>
        </thead>
        <tbody>
          {all.map((p) => (
            <Fragment key={p.mac}>
            <tr onClick={() => signal && setOpen(p.mac)} data-testid="map-person" className={`border-t border-line-soft ${signal ? "cursor-pointer hover:bg-soft/60" : ""} ${onChoose && open === p.mac ? "bg-soft" : ""}`}>
              <td className="whitespace-nowrap py-1.5 pr-4 font-semibold text-ink">{signal && <button type="button" aria-expanded={open === p.mac} aria-label="How far and how strong" className="mr-1.5 align-middle text-muted"><ChevronDown size={14} className={open === p.mac ? "rotate-180" : ""} /></button>}{p.user ? <>{p.user}{p.resting && <span className="font-normal text-faint"> screen off</span>}</> : (p.bound ? <>{p.bound.name} <span className="font-normal text-faint">{p.bound.type === "blocked" ? "blocked" : "no login needed"}</span></> : <span className="font-normal text-faint">Not signed in</span>)}</td>
              <td className="py-1.5 pr-4 text-ink-2">{p.device || "—"}</td>
              {on && <td className="whitespace-nowrap py-1.5 pr-4 text-ink-2">{on(p.mac)}</td>}
              {signal && <><Away p={p} /><Strong p={p} /></>}
              <td className="py-1.5 pr-4 tabular-nums text-ink-2">{p.ip || "—"}</td>
              <td className="py-1.5 pr-4 font-mono text-xs text-ink-2">{p.mac}</td>
            </tr>
            {signal && !onChoose && open === p.mac && <tr><td colSpan={7} className="pb-2.5 pl-5 pr-4 text-ink" data-testid="map-person-reach"><PersonReach p={p} all={all} /></td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CopyCommand({ script, label = "Copy command" }: { script: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      data-testid="map-copy-command"
      onClick={() => void navigator.clipboard.writeText(script).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2500); }).catch(() => undefined)}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft"
    >
      {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : label}
    </button>
  );
}

type Change = Partial<{ name: string | null; kind: DeviceKind | null; under: string | null; hidden: boolean; alert: boolean; ignore: boolean; allow: boolean }>;

function DeviceSettings({ device: d, map, save, busy }: { device: MapDevice; map: NetworkMapData; save: (change: Change) => void; busy: boolean }) {
  const [name, setName] = useState(d.name);
  // Anything on the same port that is not itself behind this device.
  const behind = new Set<string>([d.mac]);
  for (let grew = true; grew; ) { grew = false; for (const x of map.devices) if (x.parent && behind.has(x.parent) && !behind.has(x.mac)) { behind.add(x.mac); grew = true; } }
  const options = map.devices.filter((x) => !behind.has(x.mac) && (!d.port || !x.port || x.port === d.port));
  const twin = (x: MapDevice) => map.devices.some((y) => y !== x && y.name === x.name);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="map-settings">
      <label>
        <span className={LABEL}>Name</span>
        <input value={name} maxLength={60} disabled={busy} data-testid="map-name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} onBlur={() => name.trim() !== d.name && save({ name: name.trim() })} className={FIELD} />
      </label>
      <label>
        <span className={LABEL}>What it is</span>
        <select value={d.kind} disabled={busy} data-testid="map-kind" onChange={(e) => save({ kind: e.target.value as DeviceKind })} className={FIELD}>
          {(Object.keys(KIND_LABEL) as DeviceKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <label>
        <span className={LABEL}>Connected through</span>
        <select value={d.link === "set" ? (d.parent ?? "port") : "auto"} disabled={busy} data-testid="map-under" onChange={(e) => save({ under: e.target.value === "auto" ? null : e.target.value })} className={FIELD}>
          <option value="auto">Work it out for me</option>
          <option value="port">Straight into the router{d.port ? ` (${d.port})` : ""}</option>
          {options.map((x) => <option key={x.mac} value={x.mac}>{x.name}{twin(x) ? ` (${x.mac.slice(-5)})` : ""}</option>)}
        </select>
      </label>
      <div>
        <span className={LABEL}>Tell me when it goes off</span>
        <label className="flex h-9 cursor-pointer items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={d.alert} disabled={busy} data-testid="map-alert" onChange={(e) => save({ alert: e.target.checked })} className="h-4 w-4 accent-current" />
          Text and email
          <InfoTip label="Who is told" align="right">Goes to the same phones and emails as &quot;router offline&quot; (Settings → SMS), after it has been off for three minutes. It is always written in Activity, with this on or off.</InfoTip>
        </label>
      </div>
      {map.canAllow && (
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink sm:col-span-2 lg:col-span-4">
          <input
            type="checkbox"
            checked={d.allowed}
            disabled={busy}
            data-testid="map-allow"
            onChange={(e) => {
              if (!e.target.checked) return save({ allow: false });
              void askConfirm(`Let "${d.name}" use the internet without logging in? Do this only if it works as an access point. If it is set up as a router, everyone on its Wi-Fi would browse free.`, "Let it through", { calm: true }).then((ok) => { if (ok) save({ allow: true }); });
            }}
            className="h-4 w-4 accent-current"
          />
          Let it skip the login page
          <InfoTip label="Why">So this device can reach its maker&apos;s app (Cudy, Omada, UniFi and others) and come back by itself after a power cut. Customers on its Wi-Fi still log in. The router does it at its next check-in.</InfoTip>
        </label>
      )}
    </div>
  );
}

export function MapDetails({ ip, name, map, picked, onClose, save, busy, sought, still }: { /** The client that was searched for. */ sought?: string | null; /** Opened by a search: do not move the page. */ still?: boolean; ip: string; name: string; map: NetworkMapData; picked: string; onClose: () => void; save: (mac: string, change: Change) => void; busy: boolean }) {
  const me = useMe();
  const extras = canUse(me, "found-aps"); // photos and tips
  const box = useRef<HTMLElement>(null);
  const [client, setClient] = useState<string | null>(sought ?? null);
  // Bring it into view when something is tapped (on a phone it opens below the screen).
  useEffect(() => { if (!still) box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [picked, still]);
  const device = map.devices.find((d) => `d:${d.mac}` === picked);
  const port = map.ports.find((p) => `port:${p.name}` === picked);
  const line = port && realLines(map).find((l) => l.port === port.name);
  const spare = port && spareLine(map, port.name);
  const facts = port || picked === "router" ? factsOf(map, picked, name) : null;
  // The internet comes in here: nobody is on this port itself.
  const incoming = !!port && port.role === "internet";
  const shared = map.shared.find((s) => `s:${s.id}` === picked);
  const loose = picked === "loose" && map.unplaced.length ? { people: map.unplaced, waiting: [] } : null;
  const whole = picked === "router"; // the router itself: everyone on it
  if (!device && !port && !shared && !loose && !whole) return null;
  const nameOf = (mac: string) => map.devices.find((d) => d.mac === mac)?.name ?? mac;
  const front = device?.parent ? map.devices.find((d) => d.mac === device.parent) : null;

  const title = device?.name ?? facts?.title ?? (shared ? `Shared between ${shared.among.map(nameOf).join(", ")}` : "Port not reported");
  const crowd = device ?? shared ?? loose ?? (port ? onPort(map, port) : { people: everyone(map).filter((p) => p.user), waiting: everyone(map).filter((p) => !p.user) });
  const all = [...crowd.people, ...crowd.waiting];
  const measured = all.some((p) => p.distance);
  const alone = client ? all.find((p) => p.mac === client) : undefined;
  const canCopy = map.deviceScript && (shared ? shared.among.some((m) => map.devices.find((d) => d.mac === m)?.canReport) : device?.canReport);

  return (
    <article ref={box} className="mt-4 scroll-mb-24 scroll-mt-20 rounded-2xl border border-line bg-surface p-4 sm:p-5" data-testid="map-details">
      <div className="mb-4 flex flex-wrap items-start gap-x-3 gap-y-2">
        {device && extras && <DevicePicture mac={device.mac} model={device.model || device.brand} kind={device.kind === "router" ? "router" : "ap"} className="h-16 w-20" />}
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">
            {title}
            {device && <HealthTag level={stateLevel(device.state)} label={STATE_LABEL[device.state]} testId="map-state" />}
          </h2>
          <p className="text-sm text-muted">
            {device
              ? [device.model || device.brand, device.ip, device.mac, `${device.port || "port not known"}${front ? ` through ${front.name}` : ""}`].filter(Boolean).join(" · ")
              : facts
                ? facts.status
                : ""}
          </p>
          {device && device.state !== "on" && <p className="mt-1 text-sm font-semibold text-ink" data-testid="map-note">{device.note}</p>}
          {device && map.edit && extras && <div className="mt-2"><DevicePhotoButtons key={device.mac} mac={device.mac} /></div>}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {device && device.state !== "on" && map.edit && (
            <button type="button" data-testid="map-hide" disabled={busy} onClick={() => save(device.mac, { hidden: true })} className="h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft" title="It shows again by itself if it is plugged back in">
              Removed? Hide it
            </button>
          )}
          {device?.found && device.state === "on" && map.edit && (
            <button type="button" data-testid="map-ignore" disabled={busy} onClick={() => void askConfirm(`Take "${device.name}" off the map? Do this when it is not part of your network, such as a customer's own device. To bring it back, add it on the Access Points page.`, "Take it off").then((ok) => { if (ok) { save(device.mac, { ignore: true }); onClose(); } })} className="h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft">
              Not mine
            </button>
          )}
          {device && map.edit && map.pages && canUse(me, "device-page") && <DevicePageButton key={device.mac} routerIp={ip} mac={device.mac} />}
          {device?.addedId && <Link href={`/dashboards/configuration/access-points/${device.addedId}/edit`} className="inline-flex h-9 items-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft">Open</Link>}
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-soft"><X size={17} /></button>
        </div>
      </div>

      {device && map.edit && <DeviceSettings key={`${device.mac}|${device.name}`} device={device} map={map} save={(c) => save(device.mac, c)} busy={busy} />}

      {facts && facts.rows.length > 0 && <FactRows rows={facts.rows.filter(([label]) => !["Clients", "Signal", "Distance"].includes(label))} className="max-w-xl text-sm" />}
      {incoming && (spare || (line && line.state !== "up" && line.state)) && map.edit && (
        <p className="mt-3 text-sm text-ink-2" data-testid="map-spare">
          Customers and access points do not work on {port!.name} while it is kept for {(spare ?? line)!.label}. To use it for them, take that line out under{" "}
          <Link href={`/dashboards/configuration/routers/${encodeURIComponent(ip)}?tab=multiwan`} className="font-semibold text-ink underline underline-offset-2">Multi-WAN</Link>.
        </p>
      )}

      {!incoming && <div className={(device && map.edit) || facts ? "mt-5" : ""}>
        <p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
          Clients {device ? "on it" : "here"} ({crowd.people.length + crowd.waiting.length})
          {device && device.total + device.waitingTotal > crowd.people.length + crowd.waiting.length && <span className="font-normal text-muted">{device.total + device.waitingTotal} with everything behind it</span>}
        </p>
        <div className={measured ? "flex flex-col gap-6 lg:flex-row" : ""}>
          {measured && (
            <div className="lg:w-[340px] lg:shrink-0" data-testid="map-coverage">
              <div className="mb-2 flex min-h-8 items-center gap-2 text-sm font-bold text-ink">
                Coverage: {alone ? alone.user || alone.device || alone.mac : "all clients"}
                <InfoTip label="How to read it">Each dot is a phone. The nearer to the middle, the nearer to the access point; green is a strong signal and red a weak one. Tap a dot, or a client in the list, to see that one alone: the coloured ring is where they most likely are. The signal says how far a phone is, not in which direction.</InfoTip>
                {alone && <button type="button" onClick={() => setClient(null)} data-testid="map-everyone" className="ml-auto h-8 rounded-lg border border-line-strong px-2.5 text-xs font-semibold text-ink-2 hover:bg-soft">All clients</button>}
              </div>
              <DistanceMap
                testId="map-rings"
                center={device?.name ?? (port?.wifi ? `${name}, its own Wi-Fi` : alone ? placeOf(map, alone.mac)?.name ?? name : "the access point each client is on")}
                focus={alone?.mac}
                onPick={(mac) => setClient((c) => (c === mac ? null : mac))}
                dots={all.map((p) => { const s = strengthOfPerson(p); return { id: p.mac, m: p.distance?.about ?? null, strength: s, range: p.distance, label: p.user || p.bound?.name || "Not signed in", lines: [p.device, p.distance ? `About ${p.distance.about} m` : "Distance not known", s ? `${STRENGTH[s].label} signal` : ""].filter(Boolean) }; })}
              />
              {alone && <p className="mt-3 rounded-xl bg-soft/60 px-3 py-2.5 text-sm text-ink" data-testid="map-person-reach"><PersonReach p={alone} all={all} /></p>}
            </div>
          )}
          <div className="min-w-0 flex-1">
            {all.length > 0 && <div className="mb-3"><SignalShares people={all} /></div>}
            <PeopleTable people={crowd.people} waiting={crowd.waiting} chosen={alone?.mac ?? null} onChoose={measured ? setClient : undefined} on={device || port?.wifi || loose ? undefined : (mac) => placeOf(map, mac)?.name ?? "—"} />
          </div>
        </div>
      </div>}

      {extras && device?.kind === "ap" && <div className="mt-4"><SetupTips key={device.mac} about={`${device.brand} ${device.model}`} /></div>}
      {port?.hiddenSwitch && <p className="mt-3 text-sm text-muted">Several devices share this port, so there is a small switch or splitter on the cable that does not announce itself.</p>}
      {canCopy && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-soft/60 px-3 py-2.5" data-testid="map-exact">
          <p className="flex min-w-0 flex-1 items-center gap-1.5 text-sm text-ink">
            {shared ? "See who is on which access point" : "Let this device say who is on it"}
            <InfoTip label="How it works">
              Open the access point in WinBox, go to New Terminal, paste the command and press Enter. Do it once on each MikroTik access point or link. It
              then reports who is on its Wi-Fi every half minute. If it has no internet address of its own, it asks the router for one; nothing else on it
              is changed. Other brands can do the same by switching on &quot;DHCP option 82&quot; with the access point&apos;s MAC.
            </InfoTip>
          </p>
          <CopyCommand script={map.deviceScript!} />
        </div>
      )}
      {shared && !canCopy && <p className="mt-3 text-sm text-muted">Switch on &quot;DHCP option 82&quot; (with the access point&apos;s MAC) on these access points to see who is on which.</p>}
    </article>
  );
}
