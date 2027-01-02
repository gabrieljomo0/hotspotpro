"use client";

// The card that opens on the map beside whatever was tapped: a device (what it is, where it hangs, who is on it and
// whether they have internet), a port, or a group of people.

import { Fragment, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Copy, X } from "lucide-react";
import { SetupTips } from "@/components/dashboard/accesspoints/SetupTips";
import { DevicePhotoButtons } from "@/components/dashboard/routers/devicePhotos";
import { DeviceImage } from "@/components/dashboard/routers/RouterPicture";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { canUse } from "@/components/dashboard/shared/features";
import { useMe } from "@/components/dashboard/shared/useMe";
import { DistanceMap } from "@/components/dashboard/signal/DistanceMap";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { HealthTag } from "@/components/dashboard/routers/StatusLight";
import { ACCESS, accessAbout, accessCounts, accessOf } from "./access";
import { DevicePageButton } from "./DevicePageButton";
import { factsOf } from "./facts";
import { FactRows } from "./HoverCard";
import { flowText, runs, shareText, speedText } from "./flow";
import { type DeviceKind, KIND_LABEL, type MapDevice, type MapPerson, type NetworkMapData, everyone, lineTone, onlineOf, onPort, placeOf, realLines, spareLine } from "./layout";
import { STATE_LABEL, stateLevel } from "./NetworkMapView";
import { clients } from "./tiles";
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

export function PeopleTable({ people, waiting }: { people: MapPerson[]; waiting: MapPerson[] }) {
  const [open, set] = useState<string | null>(null);
  const setOpen = (mac: string) => set(open === mac ? null : mac);
  // The weakest first: those are the ones to look at.
  const all = [...people, ...waiting].sort((a, b) => (Number(a.signal) || 0) - (Number(b.signal) || 0));
  if (!all.length) return <p className="text-sm text-faint" data-testid="map-nobody">Nobody here right now.</p>;
  const signal = all.some((p) => p.signal);
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full min-w-[560px] text-left text-sm" data-testid="map-people-table">
        <thead className="text-xs text-muted">
          <tr>{["Voucher", "Internet", "Device", ...(signal ? ["Distance", "Signal"] : []), "IP address", "MAC address"].map((h) => <th key={h} className="py-1.5 pr-4 font-semibold">{h === "Distance" ? <span className="inline-flex items-center gap-1">{h}<InfoTip label="About the distance">{DISTANCE_TIP}</InfoTip></span> : h}</th>)}</tr>
        </thead>
        <tbody>
          {all.map((p) => (
            <Fragment key={p.mac}>
            <tr onClick={() => signal && setOpen(p.mac)} data-testid="map-person" className={`border-t border-line-soft ${signal ? "cursor-pointer hover:bg-soft/60" : ""}`}>
              <td className="whitespace-nowrap py-1.5 pr-4 font-semibold text-ink">{signal && <button type="button" aria-expanded={open === p.mac} aria-label="How far and how strong" className="mr-1.5 align-middle text-muted"><ChevronDown size={14} className={open === p.mac ? "rotate-180" : ""} /></button>}{p.user ? <>{p.user}{p.online ? <span className="is-on font-normal"> online</span> : <span className="font-normal text-faint"> {p.resting ? "screen off" : "not online"}</span>}</> : (p.bound ? <>{p.bound.name} <span className="font-normal text-faint">{p.bound.type === "blocked" ? "blocked" : "no login needed"}</span></> : <span className="font-normal text-faint">Not signed in</span>)}</td>
              <td className="py-1.5 pr-4"><AccessTag p={p} /></td>
              <td className="py-1.5 pr-4 text-ink-2">{p.device || "—"}</td>
              {signal && <><Away p={p} /><Strong p={p} /></>}
              <td className="py-1.5 pr-4 tabular-nums text-ink-2">{p.ip || "—"}</td>
              <td className="py-1.5 pr-4 font-mono text-xs text-ink-2">{p.mac}</td>
            </tr>
            {signal && open === p.mac && <tr><td colSpan={8} className="pb-2.5 pl-5 pr-4 text-ink" data-testid="map-person-reach"><PersonReach p={p} all={all} /></td></tr>}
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
    <div className="grid grid-cols-2 gap-3" data-testid="map-settings">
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
          <InfoTip label="Who is told" align="right">Goes to the same phones and emails as &quot;router offline&quot; (Settings → SMS), after it has been off for three minutes. Access points start with this on. It is always written in Activity, with this on or off.</InfoTip>
        </label>
      </div>
      {map.canAllow && (
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink col-span-2">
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

/** Still on the map: a device can be hidden, or a port gone, while its card is open. */
export const isThere = (map: NetworkMapData, id: string) =>
  id === "router" || (id === "loose" && map.unplaced.length > 0) || map.devices.some((d) => `d:${d.mac}` === id) || map.ports.some((p) => `port:${p.name}` === id) || map.shared.some((s) => `s:${s.id}` === id);

const AccessTag = ({ p }: { p: MapPerson }) => { const a = ACCESS[accessOf(p)]; return <span data-testid="map-person-access" className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-semibold leading-5 text-ink" style={{ borderColor: `${a.color}80`, backgroundColor: `${a.color}18` }}><span className="h-2 w-2 rounded-full" style={{ background: a.color }} />{a.label}</span>; };

const FIRST = 40;
/** Every client in two short lines; a tap shows the rest of one. */
function Clients({ people, chosen, onChoose, on, onFar }: { people: MapPerson[]; chosen: string | null; onChoose: (mac: string | null) => void; /** What each of them is on, where that differs. */ on?: (mac: string) => string; /** Show the chosen one on the coverage map. */ onFar?: () => void }) {
  const [every, setEvery] = useState(false);
  if (!people.length) return <p className="py-2 text-sm text-muted" data-testid="map-nobody">Nobody here right now.</p>;
  // The weakest first: those are the ones to look at. The one looked for is always there.
  const all = [...people].sort((a, b) => (Number(a.signal) || 0) - (Number(b.signal) || 0));
  const shown = every ? all : all.filter((p, i) => i < FIRST || p.mac === chosen);
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2" data-testid="map-access">
        {accessCounts(people).map(({ k, n }) => <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: ACCESS[k].color }} /><b className="tabular-nums text-ink">{n}</b> {ACCESS[k].label.toLowerCase()}</span>)}
        <InfoTip label="What these mean">Paid: signed in with a voucher that was sold. Free: a giveaway, reward or free trial voucher, or a device you let through without logging in. No internet: on the Wi-Fi, but not signed in yet.</InfoTip>
      </p>
      <ul className="mt-2" data-testid="map-people-list">
        {shown.map((p) => {
          const s = strengthOfPerson(p), open = chosen === p.mac;
          const facts = [p.device, on?.(p.mac), p.distance ? `~${p.distance.about} m` : "", p.flow && runs(p.flow) ? [speedText(p.flow.down), shareText(p.flow, p.limit)?.replace(/ of .*/, "")].filter(Boolean).join(", ") : "", p.resting ? "screen off" : ""].filter(Boolean);
          return (
            <li key={p.mac} className="border-t border-line-soft">
              <button type="button" aria-expanded={open} onClick={() => onChoose(open ? null : p.mac)} data-testid="map-person" className="flex w-full items-center gap-2 rounded-lg py-2 text-left hover:bg-soft/60">
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm font-semibold text-ink">{p.user || p.bound?.name || p.device || "Not signed in"}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-2">
                    {facts.length > 0 && <span>{facts.join(" · ")}</span>}
                    {s && <span className="inline-flex items-center gap-1" data-testid="map-person-signal"><span className="h-2 w-2 rounded-full" style={{ background: STRENGTH[s].color }} />{STRENGTH[s].label} signal</span>}
                  </span>
                </span>
                <AccessTag p={p} />
                <ChevronDown size={15} className={`shrink-0 text-muted transition ${open ? "rotate-180" : ""}`} />
              </button>
              {open && (
                <div className="mb-2 rounded-xl bg-soft/60 px-3 py-2.5 text-sm text-ink" data-testid="map-person-reach">
                  <p>{accessAbout(p)}</p>
                  {s && <p className="mt-1.5"><PersonReach p={p} all={all} /></p>}
                  <FactRows className="mt-1.5 text-sm" rows={[...(p.flow ? [["Speed now", flowText(p.flow)] as [string, string]] : []), ...(p.limit ? [["Speed allowed", `${p.limit.down > 0 ? `${p.limit.down} Mbps` : "No limit"}${p.flow && runs(p.flow) && p.limit.down > 0 ? `, ${shareText(p.flow, p.limit)?.replace(/ of .*/, "")} used` : ""}${p.limit.slowed ? " (slowed down)" : ""}`] as [string, string]] : []), ...(p.user && p.device ? [["Device", p.device] as [string, string]] : []), ["IP address", p.ip || "Not reported"], ["MAC address", p.mac]]} />
                  {onFar && p.distance && <button type="button" onClick={onFar} data-testid="map-person-far" className="mt-2 h-8 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink-2 hover:bg-soft">Show how far</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length < all.length && <button type="button" onClick={() => setEvery(true)} data-testid="map-people-more" className="mt-2 h-9 w-full rounded-lg border border-line-strong text-sm font-semibold text-ink-2 hover:bg-soft">Show all {all.length}</button>}
    </>
  );
}

const SMALL = "inline-flex h-9 items-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft";

export function MapDetails({ ip, name, map, picked, onClose, save, busy, sought }: { /** The client that was searched for. */ sought?: string | null; ip: string; name: string; map: NetworkMapData; picked: string; onClose: () => void; save: (mac: string, change: Change) => void; busy: boolean }) {
  const me = useMe();
  const extras = canUse(me, "found-aps"); // photos and tips
  const [client, setClient] = useState<string | null>(sought ?? null);
  const [wanted, setTab] = useState<"clients" | "far" | "settings">("clients");
  const device = map.devices.find((d) => `d:${d.mac}` === picked);
  const port = map.ports.find((p) => `port:${p.name}` === picked);
  const line = port && realLines(map).find((l) => l.port === port.name);
  const spare = port && spareLine(map, port.name);
  const facts = port || picked === "router" ? factsOf(map, picked, name) : null;
  // The internet comes in here: nobody is on this port itself.
  const incoming = !!port && port.role === "internet";
  const shared = map.shared.find((s) => `s:${s.id}` === picked);
  const loose = picked === "loose" && map.unplaced.length ? { people: map.unplaced, waiting: [] } : null;
  if (!isThere(map, picked)) return null;
  const nameOf = (mac: string) => map.devices.find((d) => d.mac === mac)?.name ?? mac;
  const front = device?.parent ? map.devices.find((d) => d.mac === device.parent) : null;

  const title = device?.name ?? facts?.title ?? (shared ? `Shared between ${shared.among.map(nameOf).join(", ")}` : "Port not reported");
  // The router itself: everyone on it.
  const crowd = device ?? shared ?? loose ?? (port ? onPort(map, port) : { people: everyone(map), waiting: [] });
  const all = [...crowd.people, ...crowd.waiting];
  const measured = all.some((p) => p.distance);
  const alone = client ? all.find((p) => p.mac === client) : undefined;
  const canCopy = map.deviceScript && (shared ? shared.among.some((m) => map.devices.find((d) => d.mac === m)?.canReport) : device?.canReport);
  const tips = extras && device?.kind === "ap" ? <SetupTips key={device.mac} about={`${device.brand} ${device.model}`} /> : null;
  const behind = device ? device.total + device.waitingTotal - all.length : 0;
  // Every internet line is down: being signed in does not help then.
  const lines = realLines(map);
  const cut = map.routerOnline && lines.length > 0 && lines.every((l) => lineTone(l) === "off");

  const tabs = [
    ...(incoming ? [] : [{ id: "clients" as const, label: `Clients (${clients(device && !behind ? device.active : onlineOf(all), all.length)})` }]),
    ...(measured && !incoming ? [{ id: "far" as const, label: "How far" }] : []),
    ...(device && map.edit ? [{ id: "settings" as const, label: "Settings" }] : []),
  ];
  const tab = tabs.some((t) => t.id === wanted) ? wanted : tabs[0]?.id;

  return (
    <article className="p-3.5" data-testid="map-details">
      <div className="flex items-start gap-3">
        {device && <DeviceImage mac={device.mac} model={device.model} name={device.name} kind={device.kind} className="h-20 w-24 shrink-0" />}
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 break-words text-base font-bold text-ink">
            {title}
            {device && <HealthTag level={stateLevel(device.state)} label={STATE_LABEL[device.state]} testId="map-state" />}
          </h2>
          <p className="break-words text-xs text-muted">
            {device ? [KIND_LABEL[device.kind], device.model || device.brand, device.ip, device.mac, `${device.port || "port not known"}${front ? ` through ${front.name}` : ""}`].filter(Boolean).join(" · ") : facts?.status ?? ""}
          </p>
        </div>
        <button type="button" aria-label="Close" data-testid="map-close" onClick={onClose} className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-soft"><X size={17} /></button>
      </div>
      {device && device.state !== "on" && <p className="mt-2 text-sm font-semibold text-ink" data-testid="map-note">{device.note}</p>}
      {cut && <p className="mt-2 text-sm font-semibold is-off" data-testid="map-no-internet">The router has no internet right now, so nobody on it can browse.</p>}

      {device && map.edit && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 empty:hidden">
          {map.pages && canUse(me, "device-page") && <DevicePageButton key={device.mac} routerIp={ip} mac={device.mac} />}
          {device.addedId && <Link href={`/dashboards/configuration/access-points/${device.addedId}/edit`} className={SMALL}>Open</Link>}
          {device.state !== "on" && <button type="button" data-testid="map-hide" disabled={busy} onClick={() => save(device.mac, { hidden: true })} className={SMALL} title="It shows again by itself if it is plugged back in">Removed? Hide it</button>}
          {device.found && device.state === "on" && (
            <button type="button" data-testid="map-ignore" disabled={busy} onClick={() => void askConfirm(`Take "${device.name}" off the map? Do this when it is not part of your network, such as a customer's own device. To bring it back, add it on the Access Points page.`, "Take it off").then((ok) => { if (ok) { save(device.mac, { ignore: true }); onClose(); } })} className={SMALL}>Not mine</button>
          )}
        </div>
      )}

      {facts && facts.rows.length > 0 && <FactRows rows={facts.rows.filter(([label]) => !["Clients", "Internet", "Signal", "Distance"].includes(label))} className="mt-2.5 text-sm" />}
      {incoming && (spare || (line && line.state !== "up" && line.state)) && map.edit && (
        <p className="mt-3 text-sm text-ink-2" data-testid="map-spare">
          Customers and access points do not work on {port!.name} while it is kept for {(spare ?? line)!.label}. To use it for them, take that line out under{" "}
          <Link href={`/dashboards/configuration/routers/${encodeURIComponent(ip)}?tab=multiwan`} className="font-semibold text-ink underline underline-offset-2">Multi-WAN</Link>.
        </p>
      )}

      {tabs.length === 1 && <p className="mb-2 mt-3 text-sm font-bold text-ink">{tabs[0].label}</p>}
      {tabs.length > 1 && (
        <div className="mb-3 mt-3 flex gap-1 rounded-lg bg-soft p-1" role="tablist" data-testid="map-tabs">
          {tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} data-testid={`map-tab-${t.id}`} onClick={() => setTab(t.id)} className={`h-8 flex-1 whitespace-nowrap rounded-md px-2 text-sm font-semibold ${tab === t.id ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}>{t.label}</button>)}
        </div>
      )}

      {tab === "clients" && (
        <>
          {behind > 0 && <p className="mb-2 text-sm text-muted">{all.length + behind} with everything behind it</p>}
          <Clients people={all} chosen={client} onChoose={setClient} on={device || port?.wifi || loose ? undefined : (mac) => { const at = placeOf(map, mac)?.name; return at && at !== port?.name ? `on ${at}` : ""; }} onFar={measured ? () => setTab("far") : undefined} />
          {canCopy && (
            <div className="mt-3 rounded-xl bg-soft/60 px-3 py-2.5" data-testid="map-exact">
              <p className="mb-2 flex items-center gap-1.5 text-sm text-ink">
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
          {port?.hiddenSwitch && <p className="mt-3 text-sm text-muted">Several devices share this port, so there is a small switch or splitter on the cable that does not announce itself.</p>}
          {!map.edit && tips && <div className="mt-3">{tips}</div>}
        </>
      )}

      {tab === "far" && (
        <div data-testid="map-coverage">
          <div className="mb-2 flex min-h-8 items-center gap-2 text-sm font-bold text-ink">
            {alone ? alone.user || alone.device || alone.mac : "All clients"}
            <InfoTip label="How to read it">Each dot is a phone. The nearer to the middle, the nearer to the access point; green is a strong signal and red a weak one. Tap a dot to see that one alone: the coloured ring is where they most likely are. The signal says how far a phone is, not in which direction.</InfoTip>
            {alone && <button type="button" onClick={() => setClient(null)} data-testid="map-everyone" className="ml-auto h-8 rounded-lg border border-line-strong px-2.5 text-xs font-semibold text-ink-2 hover:bg-soft">All clients</button>}
          </div>
          <DistanceMap
            testId="map-rings"
            center={device?.name ?? (port?.wifi ? `${name}, its own Wi-Fi` : alone ? placeOf(map, alone.mac)?.name ?? name : "the access point each client is on")}
            focus={alone?.mac}
            onPick={(mac) => setClient((c) => (c === mac ? null : mac))}
            dots={all.map((p) => { const s = strengthOfPerson(p); return { id: p.mac, m: p.distance?.about ?? null, strength: s, range: p.distance, label: p.user || p.bound?.name || "Not signed in", lines: [ACCESS[accessOf(p)].label, p.device, p.distance ? `About ${p.distance.about} m` : "Distance not known", s ? `${STRENGTH[s].label} signal` : ""].filter(Boolean) }; })}
          />
          {alone ? <p className="mt-3 rounded-xl bg-soft/60 px-3 py-2.5 text-sm text-ink"><PersonReach p={alone} all={all} /></p> : <div className="mt-4"><SignalShares people={all} narrow /></div>}
        </div>
      )}

      {tab === "settings" && device && (
        <>
          <DeviceSettings key={`${device.mac}|${device.name}`} device={device} map={map} save={(c) => save(device.mac, c)} busy={busy} />
          {extras && <div className="mt-3"><DevicePhotoButtons key={device.mac} mac={device.mac} /></div>}
          {tips && <div className="mt-3">{tips}</div>}
        </>
      )}
    </article>
  );
}
