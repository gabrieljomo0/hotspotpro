// The network map as the server sends it (/api/routers/map), and where each box is drawn.
// Left to right: internet -> router (its ports, one under the other) -> what is on each port -> what is behind it -> people.

export type DeviceKind = "ap" | "link" | "switch" | "router" | "other";
/** Data on the move, in bits a second. down = towards the clients. */
export type Flow = { down: number; up: number };
export type MapPerson = { mac: string; ip: string; user: string; device: string; signal?: string; /** Worked out from the signal, in metres. */ distance?: { about: number; from: number; to: number }; /** Online now, as on Active Users. */ online?: boolean; /** Signed in, screen off. */ resting?: boolean; /** How they got their voucher. */ pay?: "paid" | "free"; /** In IP Binding. */ bound?: { name: string; type: "bypassed" | "blocked" }; /** What they use right now. */ flow?: Flow; /** The speed their package allows now, in Mbps (0 = no limit). */ limit?: { down: number; up: number; slowed: boolean } };
export type MapDevice = {
  mac: string; name: string; model: string; brand: string; ip: string; kind: DeviceKind; kindSet: boolean; port: string; parent: string | null;
  link: "known" | "set" | "guess"; state: "on" | "off" | "cut" | "unknown"; note: string; lastSeenAt: string | null; reports: boolean; canReport: boolean;
  addedId: string | null; /** Recognised by its maker only. */ found: boolean; /** Skips the login page. */ allowed: boolean; people: MapPerson[]; waiting: MapPerson[]; total: number; /** Connected but not signed in, on it and behind it. */ waitingTotal: number; /** Customers online now, on it and behind it. */ active: number; alert: boolean;
};
export type MapShared = { id: string; port: string; parent: string | null; among: string[]; people: MapPerson[]; waiting: MapPerson[] };
export type MapPort = { name: string; role: "internet" | "admin" | "network"; wifi: boolean; up: boolean | null; rate: string; people: MapPerson[]; waiting: MapPerson[]; total: number; waitingTotal: number; active: number; hiddenSwitch: boolean; /** The router's own address on this port. */ ip?: string; /** Data through it right now. Missing = not measured. */ flow?: Flow };
/** One internet line. unused = nothing plugged in and it never worked. */
export type MapLine = { port: string; label: string; state: "up" | "cable" | "address" | "dead" | "unused" | null; since: string | null; use: "share" | "main" | "standby" | null; /** false = only written in the settings, nothing was ever connected. */ here?: boolean; ip?: string; gateway?: string };
export const LINE_LABEL = { up: "Working", cable: "No cable", address: "No address from provider", dead: "No internet", unused: "Nothing plugged in" } as const;
export const LINE_USE = { share: "sharing", main: "in use", standby: "standby" } as const;
export const lineTone = (l: MapLine): "on" | "off" | "idle" => (l.state === "up" ? "on" : !l.state || l.state === "unused" ? "idle" : "off");
export const lineText = (l: MapLine) => (l.state ? `${LINE_LABEL[l.state]}${l.use ? `, ${LINE_USE[l.use]}` : ""}` : "Not checked");
export type NetworkMapData = {
  /** How the internet lines are used together, as named on the Multi-WAN tab. */
  /** Make and model of the router. */ model?: string; mode?: string; lines?: MapLine[]; /** The router's address towards the customers. */ lanIp?: string;
  ports: MapPort[]; devices: MapDevice[]; shared: MapShared[]; unplaced: MapPerson[]; /** Signed in, screen off or not. */ online: number; waiting: number; /** Online now: this router's number on Active Users. */ active: number;
  events: { at: string; name: string; kind: DeviceKind; port: string; off: boolean }[];
  /** Its devices' own settings pages can be opened from here. */ pages?: boolean;
  reportAt: string | null; routerOnline: boolean; /** A gateway that does not report by itself: known only from its sign-ins. */ byLogins: boolean; canAllow: boolean; edit: boolean; collecting: boolean; deviceScript: string | null;
};

/** The board name without its make, as the pictures are filed. */
export const boardOf = (map: NetworkMapData): string => (map.model ?? "").replace(/^MikroTik ?/, "");
/** The internet lines that are really there. */
export const realLines = (map: NetworkMapData) => (map.lines ?? []).filter((l) => l.here !== false);
/** The line this port is kept for, while nothing is connected to it. */
export const spareLine = (map: NetworkMapData, port: string) => map.lines?.find((l) => l.port === port && l.here === false);
/** Everyone on a port: on it, on every device on it, and shared between those. */
export const onPort = (map: NetworkMapData, port: MapPort): Crowd => {
  const all = [port, ...map.devices.filter((d) => d.port === port.name), ...map.shared.filter((s) => s.port === port.name)];
  return { people: all.flatMap((x) => x.people), waiting: all.flatMap((x) => x.waiting) };
};

export const KIND_LABEL: Record<DeviceKind, string> = { ap: "Access point", link: "Point-to-point (P2P) link", switch: "Switch", router: "Router", other: "Other device" };

/** On the map itself, above the name. */
export const KIND_TAG: Record<DeviceKind, string> = { ap: "Access point", link: "P2P link", switch: "Switch", router: "Router", other: "Other device" };
/** How many of these customers are online now: one for each voucher. */
export const onlineOf = (all: MapPerson[]) => new Set(all.filter((p) => p.online).map((p) => p.user.toUpperCase())).size;
/** Everyone the map knows, once. */
export const everyone = (map: NetworkMapData): MapPerson[] => [...map.ports, ...map.devices, ...map.shared].flatMap((x) => [...x.people, ...x.waiting]).concat(map.unplaced);
/** What someone is on: how the map names it, and in words. */
export function placeOf(map: NetworkMapData, mac: string): { pick: string; name: string } | null {
  const has = (x: { people: MapPerson[]; waiting: MapPerson[] }) => [...x.people, ...x.waiting].some((p) => p.mac === mac);
  const d = map.devices.find(has);
  if (d) return { pick: `d:${d.mac}`, name: d.name };
  const s = map.shared.find(has);
  if (s) return { pick: `s:${s.id}`, name: `One of ${s.among.length} access points` };
  const p = map.ports.find(has);
  if (p) return { pick: `port:${p.name}`, name: p.wifi ? "Router's own Wi-Fi" : p.name };
  return map.unplaced.some((x) => x.mac === mac) ? { pick: "loose", name: "Port not reported" } : null;
}

/** People that are not proved to be on one device: on the port itself, or shared between access points. */
export type Crowd = { people: MapPerson[]; waiting: MapPerson[]; among?: string[] };
export type Box = { id: string; x: number; y: number; w: number; h: number; guess: boolean } & (
  | { type: "device"; device: MapDevice }
  | { type: "people"; crowd: Crowd; pick: string }
  /** A cable is in, but what is at the other end does not say what it is. */
  | { type: "plug"; port: string }
);
/** empty = nothing on it: a lower row, without a line. */
export type PortBox = { port: MapPort; y: number; h: number; empty: boolean };
export type Tone = "on" | "off" | "idle";
/** A line to one box ("to"), from whatever it hangs on. guess = worked out, not proved. */
export type Wire = { id: string; to: string; d: string; tone: Tone; guess: boolean };
export type LineBox = { line: MapLine; y: number };
export type Drawing = {
  width: number; height: number; cloudY: number; routerX: number;
  lines: LineBox[]; ports: PortBox[]; boxes: Box[]; wires: Wire[];
  /** What each thing hangs on, up to "router". */
  parentOf: Map<string, string>;
};

export const CLOUD_W = 64, ROUTER_W = 196, PORT_H = 36, EMPTY_H = 28, LINE_W = 172, LINE_H = 50, TILE_W = 216, TILE_H = 74;
/** From here on, devices on one port stand on both sides of one line, so the map stays half as high. */
const MANY = 8;
const GAP = 12, COL = 56, TOP = 88, SIDE = 26, RAIL = 18;

export const toneOf = (s: MapDevice["state"]): Tone => (s === "on" ? "on" : s === "unknown" ? "idle" : "off");
export const isLost = (map: NetworkMapData, port: MapPort) => map.routerOnline && port.up === false && map.devices.some((d) => d.port === port.name && d.state !== "on");

type Point = [number, number];
/** Straight lines with rounded corners through the points. */
function path(points: Point[]): string {
  const p = points.filter((q, i) => !i || q[0] !== points[i - 1][0] || q[1] !== points[i - 1][1]);
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 1; i < p.length; i++) {
    const [x, y] = p[i], next = p[i + 1], [px, py] = p[i - 1];
    if (!next) { d += `L${x} ${y}`; break; }
    const inLen = Math.hypot(x - px, y - py), outLen = Math.hypot(next[0] - x, next[1] - y);
    const r = Math.min(9, inLen / 2, outLen / 2);
    d += `L${x - ((x - px) / inLen) * r} ${y - ((y - py) / inLen) * r}Q${x} ${y} ${x + ((next[0] - x) / outLen) * r} ${y + ((next[1] - y) / outLen) * r}`;
  }
  return d;
}

/**
 * Where everything goes, from left to right: internet, router with its ports in order, what is plugged into each port,
 * what is behind that. Every device has a line of its own that can be followed back to its port, and lines never cross.
 * People are counted on their device; only those not proved to be on one device have a box of their own.
 */
export function drawMap(map: NetworkMapData): Drawing {
  const boxes: Box[] = [], wires: Wire[] = [], ports: PortBox[] = [], lines: LineBox[] = [];
  const parentOf = new Map<string, string>();
  const kids = (mac: string | null, port?: string) => map.devices.filter((d) => d.parent === mac && (port === undefined || d.port === port));
  const isps = realLines(map);
  const several = isps.length > 0;
  const routerX = several ? CLOUD_W + COL + LINE_W + COL : CLOUD_W + COL;
  let width = routerX + ROUTER_W;

  type Item = { id: string; guess: boolean; tone: Tone; device?: MapDevice; crowd?: Crowd; plug?: string; pick: string; leaf: boolean };
  /** One line still to be drawn from the box before: through these points. */
  type End = { to: string; via: Point[]; tone: Tone; guess: boolean };
  const itemsOf = (from: string, devices: MapDevice[], crowds: { crowd: Crowd; pick: string }[]): Item[] => [
    ...devices.map((d): Item => ({ id: `d:${d.mac}`, guess: d.link === "guess", tone: toneOf(d.state), device: d, pick: `d:${d.mac}`, leaf: !kids(d.mac).length && !map.shared.some((g) => g.parent === d.mac) })),
    ...crowds.map(({ crowd, pick }): Item => ({ id: `p:${pick}:${from}`, guess: !!crowd.among, tone: "on", crowd, pick, leaf: true })),
  ];
  const place = (it: Item, x: number, y: number) => {
    const at = { id: it.id, x, y, w: TILE_W, h: TILE_H, guess: it.guess };
    boxes.push(it.plug ? { ...at, type: "plug", port: it.plug } : it.device ? { ...at, type: "device", device: it.device } : { ...at, type: "people", crowd: it.crowd!, pick: it.pick });
    width = Math.max(width, x + TILE_W);
  };
  const connect = (x: number, y: number, ends: End[]) => {
    for (const e of ends) {
      const [bx, by] = e.via[0];
      const turn = bx - COL / 2;
      wires.push({ id: e.to, to: e.to, d: path([[x, y], [turn, y], [turn, by], ...e.via]), tone: e.tone, guess: e.guess });
    }
  };
  const middle = (ends: End[]) => (ends[0].via[0][1] + ends[ends.length - 1].via[0][1]) / 2;

  /** Draws everything that hangs on one box, from top down. */
  const after = (from: string, x: number, top: number, items: Item[]): { height: number; ends: End[] } => {
    for (const it of items) parentOf.set(it.id, from);
    let y = top;
    const ends: End[] = [];
    const leaves = items.filter((i) => i.leaf);
    const both = leaves.length >= MANY;
    for (const it of both ? items.filter((i) => !i.leaf) : items) {
      const d = it.device;
      const inX = x + TILE_W + COL;
      const inner = it.leaf || !d ? { height: 0, ends: [] as End[] } : after(it.id, inX, y, itemsOf(it.id, kids(d.mac), map.shared.filter((g) => g.parent === d.mac).map((s) => ({ crowd: s, pick: `s:${s.id}` }))));
      const h = Math.max(TILE_H, inner.height);
      const mid = Math.max(y + TILE_H / 2, inner.ends.length ? middle(inner.ends) : 0);
      place(it, x, mid - TILE_H / 2);
      connect(x + TILE_W, mid, inner.ends);
      ends.push({ to: it.id, via: [[x, mid]], tone: it.tone, guess: it.guess });
      y += Math.max(h, mid + TILE_H / 2 - y) + GAP;
    }
    if (both) {
      const pairs = Math.ceil(leaves.length / 24);
      const rows = Math.ceil(leaves.length / (pairs * 2));
      const rail = y + 6, first = rail + RAIL;
      leaves.forEach((it, i) => {
        const pair = Math.floor(i / (rows * 2)), row = Math.floor((i % (rows * 2)) / 2), right = i % 2 === 1;
        const left = x + pair * ((TILE_W + SIDE) * 2 + 20), spine = left + TILE_W + SIDE;
        const cy = first + row * (TILE_H + GAP) + TILE_H / 2;
        place(it, right ? spine + SIDE : left, cy - TILE_H / 2);
        ends.push({ to: it.id, via: [[x, rail], [spine, rail], [spine, cy], [right ? spine + SIDE : left + TILE_W, cy]], tone: it.tone, guess: it.guess });
      });
      y = first + rows * (TILE_H + GAP);
    }
    return { height: Math.max(0, y - top - GAP), ends };
  };

  // An internet port with nothing in it is an empty port like any other.
  const inUse = (p: MapPort) => !!((p.role === "internet" && !spareLine(map, p.name)) || p.people.length || p.waiting.length || p.up || isLost(map, p) || map.devices.some((d) => d.port === p.name) || map.shared.some((s) => s.port === p.name));
  const devX = routerX + ROUTER_W + COL;
  let y = TOP;
  for (const port of map.ports) {
    const id = `port:${port.name}`;
    parentOf.set(id, "router");
    if (!inUse(port)) {
      ports.push({ port, y: y + EMPTY_H / 2, h: EMPTY_H, empty: true });
      y += EMPTY_H + 6;
      continue;
    }
    const items = itemsOf(id, kids(null, port.name), [
      ...(port.people.length + port.waiting.length ? [{ crowd: { people: port.people, waiting: port.waiting } as Crowd, pick: id }] : []),
      ...map.shared.filter((g) => !g.parent && g.port === port.name).map((s) => ({ crowd: s as Crowd, pick: `s:${s.id}` })),
    ]);
    if (!items.length && port.up && port.role !== "internet" && !port.wifi && !map.byLogins) items.push({ id: `x:${port.name}`, guess: false, tone: "on", plug: port.name, pick: id, leaf: true });
    const inner = after(id, devX, y, items);
    const mid = Math.max(y + PORT_H / 2, inner.ends.length ? middle(inner.ends) : 0);
    ports.push({ port, y: mid, h: PORT_H, empty: false });
    connect(routerX + ROUTER_W - 8, mid, inner.ends);
    y = Math.max(y + inner.height, mid + PORT_H / 2) + (inner.ends.length ? GAP + 6 : 6);
  }
  // Devices and people the router has not placed on a port yet: no line, because it is not known where they hang.
  const loose = itemsOf("loose", map.devices.filter((d) => !d.parent && !map.ports.some((p) => p.name === d.port)), map.unplaced.length ? [{ crowd: { people: map.unplaced, waiting: [] }, pick: "loose" }] : []);
  if (loose.length) y += after("loose", devX, y, loose).height + GAP;

  const wan = ports.filter((p) => p.port.role === "internet" && !p.empty);
  let cloudY = wan.length ? (wan[0].y + wan[wan.length - 1].y) / 2 : TOP;
  const turn = CLOUD_W + COL / 2;
  if (several) {
    // Each internet line in front of its own port, never on top of each other.
    const at = (l: MapLine) => ports.find((p) => p.port.name === l.port)?.y;
    let next = LINE_H / 2 + 2;
    const sorted = [...isps].sort((a, b) => (at(a) ?? 1e6) - (at(b) ?? 1e6));
    const span = sorted.length * (LINE_H + GAP) - GAP;
    const firstPort = at(sorted[0]);
    if (firstPort !== undefined) next = sorted.length === 1 ? firstPort : Math.max(next, firstPort + PORT_H / 2 - span / 2);
    for (const line of sorted) { lines.push({ line, y: next }); next += LINE_H + GAP; }
    cloudY = (lines[0].y + lines[lines.length - 1].y) / 2;
    const lineX = CLOUD_W + COL;
    lines.forEach(({ line, y: ly }, i) => {
      const tone: Tone = line.use === "standby" ? "idle" : lineTone(line);
      const id = `port:${line.port}`, to = at(line);
      wires.push({ id: `net>${id}`, to: id, d: path([[CLOUD_W, cloudY], [turn, cloudY], [turn, ly], [lineX, ly]]), tone, guess: false });
      if (to === undefined) return;
      const up = ly > to; // lines going up turn later the lower they start, lines going down the other way round: so they never cross
      const bend = lineX + LINE_W + 10 + (up ? i : sorted.length - 1 - i) * Math.min(9, 30 / sorted.length);
      wires.push({ id: `${id}>router`, to: id, d: path([[lineX + LINE_W, ly], [bend, ly], [bend, to], [routerX + 8, to]]), tone, guess: false });
    });
    y = Math.max(y, next - LINE_H / 2);
  } else {
    for (const p of wan) {
      const tone: Tone = !map.routerOnline ? "idle" : p.port.up === false ? "off" : "on";
      wires.push({ id: `net>${p.port.name}`, to: `port:${p.port.name}`, d: path([[CLOUD_W, cloudY], [turn, cloudY], [turn, p.y], [routerX + 8, p.y]]), tone, guess: false });
    }
  }
  // Where lines run together the working one is on top, so a red piece is only what really is off.
  const rank: Record<Tone, number> = { idle: 0, off: 1, on: 2 };
  wires.sort((a, b) => rank[a.tone] - rank[b.tone]);
  return { width: width + 4, height: Math.max(y + 6, cloudY + 40, TOP + 40), cloudY, routerX, lines, ports, boxes, wires, parentOf };
}

/** "Voucher ABC, Ama-phone, 10.5.50.9, AA:BB…" for searching. */
export const personText = (p: MapPerson) => `${p.user} ${p.bound?.name ?? ""} ${p.device} ${p.ip} ${p.mac}`.toLowerCase();
export const deviceText = (d: MapDevice) => `${d.name} ${d.model} ${d.brand} ${d.ip} ${d.mac} ${KIND_LABEL[d.kind]}`.toLowerCase();
/** Is what was typed anywhere on this router: its name, a device, or someone on it? */
export const onMap = (name: string, map: NetworkMapData, q: string) => !q || name.toLowerCase().includes(q) || map.devices.some((d) => deviceText(d).includes(q)) || everyone(map).some((p) => personText(p).includes(q));
