// Network map: works out what is plugged into each router port, what is behind it, and which customers
// are on which access point. Pure: everything it needs is passed in (see networkMap.ts for where it comes from).
//
// What can really be known:
//  - the router's bridge table says on which PORT each device is: people per port are always exact;
//  - a MikroTik device that reports for itself (see networkMapScripts.ts) says who is on its own Wi-Fi and
//    what is behind each of its ports: exact, and the links between devices are known;
//  - an access point that stamps DHCP requests (option 82) names itself on each customer's lease: exact;
//  - an access point that never announces itself is recognised by its maker (deviceMakers.ts);
//  - otherwise, with one access point on a cable everyone on that cable is on it; with several, the people
//    are shown as shared between them. They are never divided by guessing.

import { type Equipment, equipmentOf } from "./deviceMakers";
import { type Band, distanceOf } from "./wifiSignal";

/** Data on the move, in bits a second. down = towards the customers. */
export type Flow = { down: number; up: number };
/** Bytes counted so far, or bits a second, in and out as the router sees it. */
export type InOut = { in: number; out: number };
export type LivePort = { name: string; up: boolean; rate: string };
export type HotRow = { mac: string; ip: string; user: string; bypassed: boolean };
export type LeaseRow = { mac: string; ip: string; host: string; option82: string };
export type LiveTable = { at: number; self: string[]; ports: LivePort[]; hosts: Map<string, string>; hot: HotRow[]; leases: Map<string, LeaseRow>; /** The router's own address on each interface, and the box that gives that interface its internet. */ nets?: Map<string, { ip: string; gateway: string }>; /** Bytes so far by interface and by MAC, when they were counted, and the speed since the report before. */ bytes?: Map<string, InOut>; used?: Map<string, InOut>; countedAt?: number; speed?: { ports: Map<string, InOut>; people: Map<string, InOut> }; /** On the router's own Wi-Fi right now. Missing = it has none, or an older report that did not say. */ wifi?: Map<string, { iface: string; signal: string; band?: "" | "2" | "5" | "6" }> };
/** What one MikroTik access point / link says about itself. */
export type DeviceReport = {
  at: number;
  identity: string;
  model: string;
  macs: string[];
  /** Device MAC -> the port or radio of this device it is on. */
  hosts: Map<string, string>;
  /** Connected to its own Wi-Fi right now: MAC -> signal. */
  wifi: Map<string, { iface: string; signal: string; band?: "" | "2" | "5" | "6" }>;
};
export type DeviceKind = "ap" | "link" | "switch" | "router" | "other";
/** What the owner set on the map for one device (kept on the router row, by MAC), plus what the server remembers. */
export type Place = {
  name?: string;
  kind?: DeviceKind;
  /** MAC of the device it is plugged in behind, or "port" for straight into the router. Missing = work it out. */
  under?: string;
  hidden?: boolean;
  alert?: boolean;
  lastPort?: string;
  state?: "on" | "off";
  /** Signed in with a voucher while announcing itself: a laptop or phone, not equipment. */
  person?: boolean;
  /** A device that reported for itself: kept so it shows as off, instead of vanishing, when it goes silent. */
  seen?: { name: string; model: string; macs: string[]; at: string; brand?: string };
  /** You said it is not part of your network. */
  ignore?: boolean;
  /** It may use the internet without logging in, to reach its maker's app. */
  allow?: boolean;
};
/** Set by the owner, so it is equipment whatever else it does. */
export const ownerSet = (p: Place | undefined) => !!p && !!(p.name || p.kind || p.under || p.hidden || p.alert !== undefined || p.allow);
/** A device not heard from for this long is forgotten (the same as the router's own neighbour list). */
export const SEEN_KEEP_MS = 7 * 86_400_000;
export type Neighbor = { mac: string; address: string; identity: string; board: string; platform: string; iface: string; firstSeenAt?: string; lastSeenAt?: string; online?: boolean };
export type AddedDevice = { id: string; name: string; macAddress: string; ipAddress: string; model: string; brand?: string };

export type MapPerson = { mac: string; ip: string; user: string; device: string; signal?: string; /** Worked out from the signal, in metres. */ distance?: { about: number; from: number; to: number }; /** Online now, as on Active Users. Missing = not online (screen off, gone, or not signed in). */ online?: boolean; /** Signed in, its screen is off: it carries on by itself when it is used. */ resting?: boolean; /** How they got their voucher; missing = not one of ours. */ pay?: "paid" | "free"; /** In IP Binding: it skips the login page, or is blocked. */ bound?: { name: string; type: "bypassed" | "blocked" }; /** What they use right now. */ /** The speed its package allows now, in Mbps (0 = no limit). */ limit?: { down: number; up: number; slowed: boolean }; flow?: Flow };
export type MapDevice = {
  mac: string;
  name: string;
  model: string;
  brand: string;
  ip: string;
  kind: DeviceKind;
  kindSet: boolean;
  port: string;
  /** MAC of the device it is behind; null = straight on the router's port. */
  parent: string | null;
  /** known = proved; set = you said so; guess = worked out from the kinds of device on that cable. */
  link: "known" | "set" | "guess";
  /** cut = it cannot answer because something before it is off. */
  state: "on" | "off" | "cut" | "unknown";
  note: string;
  lastSeenAt: string | null;
  /** It reports for itself, so its people are exact. */
  reports: boolean;
  /** A MikroTik that could report for itself. */
  canReport: boolean;
  addedId: string | null;
  /** Found by its maker: nobody added it and it does not announce itself. */
  found: boolean;
  allowed: boolean;
  people: MapPerson[];
  waiting: MapPerson[];
  /** Everyone on it and on everything behind it. */
  total: number;
  /** Connected without being signed in, on it and behind it. */
  waitingTotal: number;
  /** Customers online now, on it and behind it, the way Active Users counts them: one for each voucher. */
  active: number;
  alert: boolean;
};
export type MapShared = { id: string; port: string; parent: string | null; among: string[]; people: MapPerson[]; waiting: MapPerson[] };
export type MapPort = { name: string; role: "internet" | "admin" | "network"; wifi: boolean; up: boolean | null; rate: string; people: MapPerson[]; waiting: MapPerson[]; total: number; waitingTotal: number; active: number; hiddenSwitch: boolean; /** The router's own address on this port, when it has one. */ ip?: string; /** Data through it right now. Missing = not measured. */ flow?: Flow };
export type NetworkMap = {
  ports: MapPort[];
  devices: MapDevice[];
  shared: MapShared[];
  /** Signed in, but the router did not say on which port. */
  unplaced: MapPerson[];
  /** Signed in, screen off or not. */
  online: number;
  waiting: number;
  /** Online now: the same number as this router has on Active Users. */
  active: number;
};

export type MapInput = {
  /** How far the Wi-Fi of an access point (by the name it gives itself; "" = the router) reaches, if that was set. */
  reach?: (ap: string) => number | undefined;
  /** false = do not look for access points that never announce themselves. */
  quiet?: boolean;
  /** Phones the router signed out while their screen is off, with the voucher that is still theirs. */
  resting?: Map<string, string>;
  /** Who Active Users says is online on this router: voucher (upper case) -> its phone. */
  onlineNow?: Map<string, { user: string; mac: string; ip: string }>;
  routerOnline: boolean;
  live: LiveTable | null;
  reports: DeviceReport[];
  neighbors: Neighbor[];
  added: AddedDevice[];
  /** Ping answers by IP. */
  pings: Record<string, { online: boolean; lastSeenAt?: string }>;
  places: Record<string, Place>;
  portNames: string[];
  wanPorts: string[];
  adminPort: string;
  /**
   * A gateway that does not report its ports (Ruijie, Omada, …): the one port everything is drawn on. What is known
   * comes from the sign-ins, so nothing is guessed about cables, and a quiet access point is not called off.
   */
  loginPort?: string;
  /** With loginPort: when each access point (by MAC) last had a customer. */
  apSeen?: Record<string, string>;
};

export const normMac = (s: unknown): string => {
  const hex = String(s ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase();
  return hex.length === 12 ? hex.match(/../g)!.join(":") : "";
};
export const isWifiPort = (name: string) => /^(wlan|wifi|cap)/i.test(name);

const LINK = /sxt|lhg|disc|wireless ?wire|wap ?60|cube|nray|dynadish|\bldf\b|sextant|qrt|nanobeam|litebeam|powerbeam|nanostation|loco|airfiber|\bltu\b|gigabeam|\b[lnpg]be[- ]|building.?bridge|\bubb\b|cpe\d{3}|wbs\d{3}|\best\d|airmetro|\bptp\b|\bepmp\b|force ?\d{3}/i;
const SWITCH = /\b[ef]s\d{3}|\bgs\d{3,4}|\bgwn78\d|\bcrs\d|\bcss\d|switch|\busw\b|\bes-\d|\bnbs\d|\bs\d{4}|tl-s[gfx]|\bsg\d{3}|jetstream/i;
const ROUTER = /\bccr\d|\brb\d{3,4}|\bhex\b|\bhap\b|\bl009|chateau|gateway|\bedgerouter|\budm\b|\busg\b|\beg\d{3}|\bgwn70\d|router/i;

/** What a device most likely is, from the model it announces. The owner can correct it. */
export function guessKind(model: string): DeviceKind {
  if (LINK.test(model)) return "link";
  if (SWITCH.test(model)) return "switch";
  if (/\bcap\b|\bwap\b|access point|\beap\d|\buap\b|\bu6|\bu7|\brap\d/i.test(model)) return "ap";
  if (ROUTER.test(model)) return "router";
  return "ap";
}

function ago(iso: string | null, now: number): string {
  const ms = iso ? now - Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return "";
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export const REPORT_FRESH_MS = 2 * 60_000;
/** A device reports every half minute: two missed ones and it counts as silent. */
const DEVICE_FRESH_MS = 80_000;

export function buildNetworkMap(input: MapInput, now = Date.now()): NetworkMap {
  const live = input.live && now - input.live.at < REPORT_FRESH_MS && input.routerOnline ? input.live : null;
  const reports = input.reports.filter((r) => now - r.at < DEVICE_FRESH_MS && input.routerOnline);
  const self = new Set((input.live?.self ?? []).map(normMac));
  const wan = new Set(input.wanPorts);
  const signedIn = new Set((live?.hot ?? []).filter((h) => h.user && !h.bypassed).map((h) => h.mac));
  const known = new Set([...input.portNames, ...(input.live?.ports ?? []).map((p) => p.name)]);
  const portOfIface = (iface: string) => {
    const parts = iface.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    return parts.find((p) => known.has(p)) ?? parts.find((p) => /^(ether|sfp|combo|qsfp|wlan|wifi)/i.test(p)) ?? "";
  };

  // ---- the devices ----
  type Dev = MapDevice & { macs: Set<string>; heard?: Neighbor; added?: AddedDevice; report?: DeviceReport; seen?: Place["seen"]; silent?: Equipment; place: Place; via: string };
  const devs: Dev[] = [];
  const byMac = new Map<string, Dev>();
  const place = (macs: Iterable<string>): Place => {
    let any: Place = {};
    for (const m of macs) { const p = input.places[m]; if (ownerSet(p)) return p; if (p && !Object.keys(any).length) any = p; }
    return any;
  };
  const add = (mac: string): Dev => {
    const existing = byMac.get(mac);
    if (existing) return existing;
    const d: Dev = {
      mac, name: "", model: "", brand: "", ip: "", kind: "ap", kindSet: false, port: "", parent: null, link: "known", state: "unknown", note: "", lastSeenAt: null,
      reports: false, canReport: false, addedId: null, found: false, allowed: false, people: [], waiting: [], total: 0, waitingTotal: 0, active: 0, alert: false, macs: new Set([mac]), place: {}, via: "",
    };
    devs.push(d);
    byMac.set(mac, d);
    return d;
  };
  for (const a of input.added) {
    const mac = normMac(a.macAddress);
    if (mac && !self.has(mac)) add(mac).added = a;
  }
  for (const n of input.neighbors) {
    const mac = normMac(n.mac);
    if (!mac || self.has(mac) || wan.has(portOfIface(n.iface))) continue;
    // A laptop can announce itself too: a signed-in customer is a person, not equipment, unless you added it.
    if (!byMac.has(mac) && (signedIn.has(mac) || input.places[mac]?.person) && !ownerSet(input.places[mac])) continue;
    const sameIp = n.address ? devs.find((d) => d.added && !d.heard && d.added.ipAddress.trim() === n.address) : undefined;
    const d = byMac.get(mac) ?? sameIp ?? add(mac);
    d.macs.add(mac);
    byMac.set(mac, d);
    d.heard = n;
  }
  for (const r of reports) {
    const macs = r.macs.map(normMac).filter((m) => m && !self.has(m));
    if (!macs.length) continue;
    const d = macs.map((m) => byMac.get(m)).find(Boolean) ?? add(macs[0]);
    d.report = r;
    for (const m of macs) { d.macs.add(m); if (!byMac.has(m)) byMac.set(m, d); }
  }
  // The ones that say nothing: recognised by their maker. Never a signed-in customer, a gadget on an access point's Wi-Fi, or what you took off.
  if (live && !input.loginPort && input.quiet !== false) {
    const address = (mac: string) => live.leases.get(mac)?.ip || live.hot.find((h) => h.mac === mac)?.ip || "";
    const near = (a: string, b: string) => a.slice(0, 14) === b.slice(0, 14) && Math.abs(parseInt(a.slice(15), 16) - parseInt(b.slice(15), 16)) <= 8;
    const quiet = [...live.hosts].filter(([mac, port]) => !byMac.has(mac) && !self.has(mac) && !wan.has(port) && !signedIn.has(mac) && !input.places[mac]?.ignore && (!input.places[mac]?.person || ownerSet(input.places[mac])) && !reports.some((r) => r.wifi.has(mac)));
    for (const [mac] of quiet.sort(([a], [b]) => Number(!!address(b)) - Number(!!address(a)))) {
      const what = equipmentOf(mac, live.leases.get(mac)?.host);
      // One access point can use a few addresses in a row (one per radio): only the one with an IP address is it.
      if (!what || (!address(mac) && [...byMac.keys()].some((m) => near(m, mac)))) continue;
      const d = add(mac);
      d.silent = what;
      d.ip = address(mac);
    }
  }
  for (const [mac, p] of Object.entries(input.places)) {
    if (p.ignore || (p.seen?.brand && input.quiet === false) || !p.seen || p.person || self.has(mac) || !(now - Date.parse(p.seen.at) < SEEN_KEEP_MS)) continue;
    const macs = [mac, ...p.seen.macs].filter((m) => !self.has(m));
    const d = macs.map((m) => byMac.get(m)).find(Boolean) ?? add(mac);
    d.seen ??= p.seen;
    for (const m of macs) { d.macs.add(m); if (!byMac.has(m)) byMac.set(m, d); }
  }
  for (const d of [...devs]) {
    d.place = place(d.macs);
    const { added, heard, report, seen, silent } = d;
    const lastReport = input.reports.filter((r) => r.macs.some((m) => d.macs.has(m))).reduce((t, r) => Math.max(t, r.at), 0);
    d.model = added?.model?.trim() || heard?.board || report?.model || (silent?.sure && silent.name !== `${silent.brand} ${d.mac.slice(-5)}` ? silent.name : "") || seen?.model || "";
    d.brand = heard?.platform || (report ? "MikroTik" : silent?.brand ?? seen?.brand ?? (seen ? "MikroTik" : added?.brand ?? ""));
    d.name = d.place.name || added?.name || report?.identity || heard?.identity || silent?.name || seen?.name || d.model || d.brand || `Device ${d.mac.slice(-5)}`;
    d.ip = heard?.address || added?.ipAddress || d.ip;
    d.kind = d.place.kind ?? guessKind(`${d.model} ${d.brand} ${heard?.identity ?? ""}`);
    d.kindSet = !!d.place.kind;
    d.reports = !!report;
    d.canReport = !report && /mikrotik/i.test(d.brand);
    d.addedId = added?.id ?? null;
    d.found = !added && !heard && !report && (!!silent || !!seen?.brand);
    d.allowed = d.place.allow === true;
    // An access point that goes off is told about unless you said no.
    d.alert = d.place.alert ?? (d.kind === "ap" && !d.place.hidden);
    const table = [...d.macs].map((m) => live?.hosts.get(m)).find(Boolean);
    d.port = table ?? (heard ? portOfIface(heard.iface) : "") ?? "";
    if (!d.port) d.port = d.place.lastPort ?? "";
    if (!d.port && input.loginPort) d.port = input.loginPort;
    const customer = input.apSeen ? [...d.macs].map((m) => input.apSeen![m]).find(Boolean) : undefined;
    // On or off: anything that proves it is alive wins.
    const ping = added?.ipAddress ? input.pings[added.ipAddress.trim()] : undefined;
    d.lastSeenAt = [customer, ping?.lastSeenAt, heard?.lastSeenAt, lastReport ? new Date(lastReport).toISOString() : undefined, seen?.at].filter((x): x is string => !!x).sort().pop() ?? null;
    if (!input.routerOnline) { d.state = "unknown"; d.note = input.loginPort ? "Nobody signed in through this gateway lately, so it cannot be checked." : "The router is offline, so nothing can be checked."; }
    else if (live && !table && live.ports.find((p) => p.name === d.port)?.up === false) {
      d.state = "off"; // the port went dark: no need to wait for the device to be missed
      d.note = `Last seen ${ago(d.lastSeenAt, now) || "earlier"}. Check its power and cable.`;
    } else if (ping && !ping.online && ping.lastSeenAt && !heard?.online && !report) {
      // It used to answer and stopped. The router's own table keeps a device for minutes after it is gone.
      d.state = "off";
      d.note = `Last seen ${ago(d.lastSeenAt, now)}. Check its power and cable.`;
    } else if (table || heard?.online || ping?.online || report) { d.state = "on"; d.note = "Answering now."; }
    else if (input.loginPort && !seen) d.note = customer ? `Last customer ${ago(customer, now)}. This gateway does not say whether it is off or just quiet.` : "No customer has come through it yet.";
    else if (heard || ping || (live && (d.place.state || seen))) {
      d.state = "off";
      d.note = d.lastSeenAt ? `Last seen ${ago(d.lastSeenAt, now)}. Check its power and cable.` : "Not answering. Check its power and cable.";
    } else d.note = "Waiting for the router to hear it.";
    if (d.port && wan.has(d.port)) d.port = "";
  }
  // Only the maker is known (it could be a plug): next to a real access point it must not share that one's customers.
  for (const d of devs) if (d.silent && !d.silent.sure && !d.added && !d.kindSet && devs.some((o) => o !== d && o.kind === "ap" && o.port === d.port && (!o.silent || o.silent.sure))) d.kind = "other";
  // Hidden by you, until it is back.
  const shown = devs.filter((d) => !(d.place.hidden && d.state !== "on"));
  const gone = new Set(devs.filter((d) => !shown.includes(d)));

  // ---- which device is behind which ----
  const uplink = new Map<Dev, string>();
  for (const d of shown) {
    if (!d.report) continue;
    for (const m of self) { const p = d.report.hosts.get(m); if (p) { uplink.set(d, p); break; } }
  }
  /** Where device a sees this MAC on its far side (Wi-Fi or a port that is not the way to the router). */
  const sees = (a: Dev, macs: Iterable<string>): { iface: string; wifi: boolean; signal?: string; band?: Band } | null => {
    if (!a.report) return null;
    const up = uplink.get(a);
    for (const m of macs) {
      const w = a.report.wifi.get(m);
      if (w && w.iface !== up) return { iface: w.iface, wifi: true, signal: w.signal, band: w.band };
      const p = a.report.hosts.get(m);
      if (p && up && p !== up) return { iface: p, wifi: false };
    }
    return null;
  };
  const reporting = shown.filter((d) => d.report);
  const above = new Map(shown.map((d) => [d, reporting.filter((a) => a !== d && sees(a, d.macs) && !sees(d, a.macs))]));
  /** The closest reporting device in front of these MACs. */
  const closest = (list: Dev[]) => [...list].sort((a, b) => above.get(b)!.length - above.get(a)!.length)[0];
  const isInfra = (d: Dev) => d.kind === "link" || d.kind === "switch";
  const place0 = new Map<string, Dev[]>(); // not proved yet, by slot (a router port, or a port of a reporting device)
  const slotKey = (parent: Dev | null, iface: string) => `${parent?.mac ?? ""}|${iface}`;
  for (const d of shown) {
    const near = closest(above.get(d)!);
    if (near) { d.parent = near.mac; d.via = sees(near, d.macs)!.iface; d.port = near.port || d.port; }
    else d.via = d.port;
  }
  for (const d of shown) {
    const front = d.parent ? byMac.get(d.parent)! : null;
    const under = d.place.under;
    if (under === "port") { if (!front) d.link = "set"; else { d.link = "known"; } continue; }
    const wanted = under ? byMac.get(normMac(under)) : undefined;
    // What you set holds as long as both are still on the same cable, and nothing proves otherwise.
    if (wanted && wanted !== d && shown.includes(wanted) && (!d.port || !wanted.port || wanted.port === d.port)) {
      const proof = sees(wanted, d.macs);
      if (!front || proof || wanted.parent === front.mac) { d.parent = wanted.mac; d.link = proof ? "known" : "set"; d.port = d.port || wanted.port; continue; }
    }
    const key = slotKey(front, d.via);
    place0.set(key, [...(place0.get(key) ?? []), d]);
  }
  const order = (a: Dev, b: Dev) => Number(b.kind === "switch") - Number(a.kind === "switch") || (a.heard?.firstSeenAt ?? "").localeCompare(b.heard?.firstSeenAt ?? "") || a.mac.localeCompare(b.mac);
  for (const list of place0.values()) {
    if (list.length < 2 || !list[0].via || (input.loginPort && !list[0].parent)) continue;
    // One cable carries one device first. If a link or a switch is on it, the rest most likely comes through it.
    let front: Dev | null = null;
    for (const d of list.filter(isInfra).sort(order)) {
      if (front && !(front.state !== "on" && d.state === "on")) { d.parent = front.mac; d.link = "guess"; }
      front = front && front.state === "on" && d.state !== "on" ? front : d;
    }
    for (const d of list) {
      if (isInfra(d)) continue;
      // Something that is on cannot be behind something that is off.
      if (front && (front.state === "on" || d.state !== "on")) { d.parent = front.mac; d.link = "guess"; }
    }
  }
  // Never a circle, whatever was set.
  for (const d of shown) {
    const seen = new Set<string>([d.mac]);
    for (let p = d.parent; p; p = byMac.get(p)!.parent) {
      if (seen.has(p)) { d.parent = null; break; }
      seen.add(p);
    }
  }
  const kids = new Map<string | null, Dev[]>();
  for (const d of shown) kids.set(d.parent, [...(kids.get(d.parent) ?? []), d]);
  const depth = (d: Dev): number => (d.parent ? 1 + depth(byMac.get(d.parent)!) : 0);
  // Something behind it still works, so it is on even if it does not answer by itself.
  for (const d of [...shown].sort((a, b) => depth(b) - depth(a))) {
    if (d.state === "off" && (kids.get(d.mac) ?? []).some((k) => k.state === "on" && k.link !== "guess")) {
      d.state = "on";
      d.note = "It does not answer by itself, but what is behind it works.";
    }
  }
  const portUp = new Map((live?.ports ?? []).map((p) => [p.name, p]));
  for (const d of [...shown].sort((a, b) => depth(a) - depth(b))) {
    if (d.state !== "off") continue;
    const front = d.parent ? byMac.get(d.parent)! : null;
    if (front && (front.state === "off" || front.state === "cut")) {
      d.state = "cut";
      d.note = `Cut off because ${front.name} is off.`;
    } else if (!front && d.port && portUp.get(d.port)?.up === false) {
      d.note = `Port ${d.port} has no signal: its cable is out or it has no power.${d.lastSeenAt ? ` Last seen ${ago(d.lastSeenAt, now)}.` : ""}`;
    }
  }

  // ---- the people ----
  const deviceMacs = new Set(byMac.keys());
  const ports: MapPort[] = [];
  const portNames = [...new Set([...(input.live?.ports ?? []).map((p) => p.name), ...input.portNames, ...shown.map((d) => d.port).filter(Boolean), ...(live ? live.hosts.values() : []), ...[...(live?.wifi?.values() ?? [])].map((w) => w.iface)])].filter((p) => !/bridge/i.test(p));
  for (const name of portNames) {
    const p = portUp.get(name);
    ports.push({
      name, role: wan.has(name) ? "internet" : name === input.adminPort ? "admin" : "network", wifi: isWifiPort(name),
      up: p ? p.up : [...(live?.wifi?.values() ?? [])].some((w) => w.iface === name) ? true : null, rate: p?.rate ?? "", people: [], waiting: [], total: 0, waitingTotal: 0, active: 0, hiddenSwitch: false,
    });
  }
  const portRow = new Map(ports.map((p) => [p.name, p]));
  const shared = new Map<string, MapShared>();
  const unplaced: MapPerson[] = [];
  let online = 0;
  let waiting = 0;
  /** Which access point a DHCP lease names (option 82 carries its MAC). */
  const named = (lease: LeaseRow | undefined) => {
    const hex = (lease?.option82 ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase();
    if (hex.length < 12) return undefined;
    return shown.find((d) => !isInfra(d) && [...d.macs].some((m) => hex.includes(m.replace(/:/g, ""))));
  };
  const under = (root: Dev): Dev[] => [root, ...(kids.get(root.mac) ?? []).flatMap(under)];
  // The router remembers a hotspot session for 20 minutes after the phone has left. Its own Wi-Fi and its bridge
  // say who is really in range. (A very long bridge table is cut short, so then a missing line proves nothing.)
  const own = live?.wifi;
  const here = (mac: string) => {
    if (!own || own.has(mac)) return true;
    const port = live!.hosts.get(mac);
    return port ? !isWifiPort(port) : live!.hosts.size > 500;
  };
  // On the Wi-Fi without a hotspot session: just joined, or signed out while its screen is off.
  const joined: HotRow[] = [...(own?.keys() ?? [])].filter((mac) => !live!.hot.some((h) => h.mac === mac)).map((mac) => ({ mac, ip: live!.leases.get(mac)?.ip ?? "", user: "", bypassed: false }));
  // The port report comes every half minute; who is online comes every two seconds, so that one decides.
  const onlineNow = input.routerOnline ? input.onlineNow ?? new Map<string, { user: string; mac: string; ip: string }>() : new Map<string, { user: string; mac: string; ip: string }>();
  const isOnline = (user: string) => !!user && onlineNow.has(user.toUpperCase());
  const byPhone = new Map([...onlineNow.values()].filter((o) => o.mac).map((o) => [o.mac, o]));
  const userOf = (h: HotRow) => h.user || byPhone.get(h.mac)?.user || (input.resting?.get(h.mac) ?? "");
  const connected = [...(live?.hot ?? []).filter((x) => here(x.mac) || isOnline(userOf(x))), ...joined];
  const counted = new Set(connected.filter((h) => !deviceMacs.has(h.mac) && !self.has(h.mac) && !h.bypassed).map((h) => userOf(h).toUpperCase()));
  const missed: HotRow[] = [...onlineNow].filter(([code]) => !counted.has(code)).map(([, o]) => ({ mac: o.mac || o.user, ip: o.ip, user: o.user, bypassed: false }));
  for (const h of [...connected, ...missed]) {
    if (!missed.includes(h) && (deviceMacs.has(h.mac) || self.has(h.mac) || h.bypassed)) continue;
    const lease = live?.leases.get(h.mac);
    const user = userOf(h);
    const person: MapPerson = { mac: h.mac, ip: h.ip, user, device: lease?.host ?? "", ...(isOnline(user) ? { online: true } : user && !h.user ? { resting: true } : {}) };
    const put = (t: { people: MapPerson[]; waiting: MapPerson[] }) => (user ? t.people : t.waiting).push(person);
    if (user) online += 1; else waiting += 1;
    const heard = (signal: string | undefined, band: Band | undefined, ap = "") => { person.signal = signal; if (Number(signal)) person.distance = distanceOf(Number(signal), band ?? "", input.reach?.(ap)); };
    const radio = own?.get(h.mac);
    if (radio) { heard(radio.signal, radio.band); const row = portRow.get(radio.iface); if (row) { put(row); continue; } }
    const near = closest(reporting.filter((a) => sees(a, [h.mac])));
    const spot = near ? sees(near, [h.mac])! : null;
    if (near && spot?.wifi) { heard(spot.signal, spot.band, near.report?.identity || near.report?.macs[0]); put(near); continue; }
    const byLease = named(lease);
    if (byLease) { put(byLease); continue; }
    const port = near ? near.port : (live?.hosts.get(h.mac) ?? "");
    if (!near && (!port || wan.has(port))) { if (user) unplaced.push(person); continue; }
    if (!near && input.loginPort) { put(portRow.get(port) ?? ports[0]); continue; }
    // Everything on that cable that could be serving them and does not report for itself.
    const roots = (near ? kids.get(near.mac) ?? [] : kids.get(null) ?? []).filter((d) => (near ? d.via === spot!.iface : d.port === port));
    const cable = roots.flatMap(under).filter((d) => !d.report && d.state !== "off" && d.state !== "cut" && !gone.has(d));
    const serving = cable.filter((d) => !isInfra(d) && d.kind !== "other");
    if (serving.length === 1) { put(serving[0]); continue; }
    if (serving.length > 1) {
      const parents = new Set(serving.map((d) => d.parent));
      const parent = parents.size === 1 ? serving[0].parent : near?.mac ?? null;
      const id = `${port}|${near?.mac ?? ""}|${near ? spot!.iface : ""}`;
      let g = shared.get(id);
      if (!g) shared.set(id, (g = { id, port, parent, among: serving.map((d) => d.mac), people: [], waiting: [] }));
      put(g);
      continue;
    }
    const last = cable.sort((a, b) => depth(b) - depth(a))[0] ?? near;
    if (last) put(last);
    else {
      let row = portRow.get(port);
      if (!row) { row = { name: port, role: "network", wifi: isWifiPort(port), up: true, rate: "", people: [], waiting: [], total: 0, waitingTotal: 0, active: 0, hiddenSwitch: false }; ports.push(row); portRow.set(port, row); }
      put(row);
    }
  }
  const groupOnDevice = (mac: string) => [...shared.values()].filter((g) => g.parent === mac).reduce((n, g) => n + g.people.length, 0);
  const total = (d: Dev): number => d.people.length + groupOnDevice(d.mac) + (kids.get(d.mac) ?? []).reduce((n, k) => n + total(k), 0);
  const unsigned = (d: Dev): number => d.waiting.length + [...shared.values()].filter((g) => g.parent === d.mac).reduce((n, g) => n + g.waiting.length, 0) + (kids.get(d.mac) ?? []).reduce((n, k) => n + unsigned(k), 0);
  /** Vouchers online on these: one with two phones is one customer. */
  const codes = (...lists: MapPerson[][]) => new Set(lists.flat().filter((p) => p.online).map((p) => p.user.toUpperCase()));
  const groupsOn = (mac: string) => [...shared.values()].filter((g) => g.parent === mac).map((g) => g.people);
  const everyoneOn = (d: Dev): MapPerson[][] => [d.people, ...groupsOn(d.mac), ...(kids.get(d.mac) ?? []).flatMap(everyoneOn)];
  for (const d of shown) { d.total = total(d); d.waitingTotal = unsigned(d); d.active = codes(...everyoneOn(d)).size; }
  for (const p of ports) {
    const top = (kids.get(null) ?? []).filter((d) => d.port === p.name);
    p.hiddenSwitch = top.length > 1 && !p.wifi && !input.loginPort;
    p.total = p.people.length + top.reduce((n, d) => n + d.total, 0) + [...shared.values()].filter((g) => !g.parent && g.port === p.name).reduce((n, g) => n + g.people.length, 0);
    p.active = codes(p.people, ...top.flatMap(everyoneOn), ...[...shared.values()].filter((g) => !g.parent && g.port === p.name).map((g) => g.people)).size;
    p.waitingTotal = p.waiting.length + top.reduce((n, d) => n + d.waitingTotal, 0) + [...shared.values()].filter((g) => !g.parent && g.port === p.name).reduce((n, g) => n + g.waiting.length, 0);
  }
  const natural = (s: string) => s.replace(/\d+/g, (x) => x.padStart(4, "0"));
  ports.sort((a, b) => (input.loginPort ? Number(b.role === "internet") - Number(a.role === "internet") : 0) || Number(a.wifi) - Number(b.wifi) || natural(a.name).localeCompare(natural(b.name)));
  return {
    ports,
    devices: shown.map((d) => {
      const { macs: _m, heard: _h, added: _a, report: _r, seen: _s, silent: _q, place: _p, via: _v, ...rest } = d;
      void _m; void _h; void _a; void _r; void _s; void _q; void _p; void _v;
      return rest;
    }),
    shared: [...shared.values()],
    unplaced,
    online,
    waiting,
    active: codes(unplaced, ...ports.map((p) => p.people), ...shown.map((d) => d.people), ...[...shared.values()].map((g) => g.people)).size,
  };
}
