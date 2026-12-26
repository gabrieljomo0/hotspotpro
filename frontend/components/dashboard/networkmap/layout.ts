// The network map as the server sends it (/api/routers/map), and where each box is drawn.
// Left to right: internet -> router (its ports, one under the other) -> what is on each port -> what is behind it -> people.

export type DeviceKind = "ap" | "link" | "switch" | "router" | "other";
export type MapPerson = { mac: string; ip: string; user: string; device: string; signal?: string; /** Worked out from the signal, in metres. */ distance?: { about: number; from: number; to: number }; /** Signed in, screen off. */ resting?: boolean; /** In IP Binding. */ bound?: { name: string; type: "bypassed" | "blocked" } };
export type MapDevice = {
  mac: string; name: string; model: string; brand: string; ip: string; kind: DeviceKind; kindSet: boolean; port: string; parent: string | null;
  link: "known" | "set" | "guess"; state: "on" | "off" | "cut" | "unknown"; note: string; lastSeenAt: string | null; reports: boolean; canReport: boolean;
  addedId: string | null; /** Recognised by its maker only. */ found: boolean; /** Skips the login page. */ allowed: boolean; people: MapPerson[]; waiting: MapPerson[]; total: number; /** Connected but not signed in, on it and behind it. */ waitingTotal: number; alert: boolean;
};
export type MapShared = { id: string; port: string; parent: string | null; among: string[]; people: MapPerson[]; waiting: MapPerson[] };
export type MapPort = { name: string; role: "internet" | "admin" | "network"; wifi: boolean; up: boolean | null; rate: string; people: MapPerson[]; waiting: MapPerson[]; total: number; waitingTotal: number; hiddenSwitch: boolean };
/** One internet line. unused = nothing plugged in and it never worked. */
export type MapLine = { port: string; label: string; state: "up" | "cable" | "address" | "dead" | "unused" | null; since: string | null; use: "share" | "main" | "standby" | null };
export const LINE_LABEL = { up: "Working", cable: "No cable", address: "No address from provider", dead: "No internet", unused: "Nothing plugged in" } as const;
export const LINE_USE = { share: "sharing", main: "in use", standby: "standby" } as const;
export const lineTone = (l: MapLine): "on" | "off" | "idle" => (l.state === "up" ? "on" : !l.state || l.state === "unused" ? "idle" : "off");
export const lineText = (l: MapLine) => (l.state ? `${LINE_LABEL[l.state]}${l.use ? `, ${LINE_USE[l.use]}` : ""}` : "Not checked");
export type NetworkMapData = {
  /** How the internet lines are used together, as named on the Multi-WAN tab. */
  mode?: string; lines?: MapLine[];
  ports: MapPort[]; devices: MapDevice[]; shared: MapShared[]; unplaced: MapPerson[]; online: number; waiting: number;
  events: { at: string; name: string; kind: DeviceKind; port: string; off: boolean }[];
  reportAt: string | null; routerOnline: boolean; /** A gateway that does not report by itself: known only from its sign-ins. */ byLogins: boolean; canAllow: boolean; edit: boolean; collecting: boolean; deviceScript: string | null;
};

export const KIND_LABEL: Record<DeviceKind, string> = { ap: "Access point", link: "Point-to-point link", switch: "Switch", router: "Router", other: "Other device" };

/** People that are not proved to be on one device: on the port itself, or shared between access points. */
export type Crowd = { people: MapPerson[]; waiting: MapPerson[]; among?: string[] };
export type Box = { id: string; x: number; y: number; w: number; h: number; guess: boolean } & (
  | { type: "device"; device: MapDevice }
  | { type: "people"; crowd: Crowd; pick: string }
);
export type PortBox = { port: MapPort; x: number; y: number };
export type Tone = "on" | "off" | "idle";
/** A line between two boxes. `guess` = worked out, not proved. `to` = what it leads to (or `all` of a group). */
export type Wire = { id: string; to: string; all?: string[]; d: string; tone: Tone; guess: boolean };
export type LineBox = { line: MapLine; x: number; y: number };
/** Many devices on one port or behind one device: a frame around them, so one line is enough. */
export type Frame = { id: string; x: number; y: number; w: number; h: number };
export type Drawing = {
  width: number; height: number; cloud: { x: number; y: number }; router: { x: number; y: number };
  lines: LineBox[]; ports: PortBox[]; empty: MapPort[]; boxes: Box[]; frames: Frame[]; wires: Wire[]; parentOf: Map<string, string>;
};

export const CLOUD = 40, ROUTER_W = 164, ROUTER_H = 48, PORT_W = 102, PORT_H = 28, LINE_W = 138, LINE_H = 40, TILE_W = 212, TILE_H = 46;
const GAP = 8, COL = 22, STEP = 20, PAD = 8, MANY = 5;

export const toneOf = (s: MapDevice["state"]): Tone => (s === "on" ? "on" : s === "unknown" ? "idle" : "off");
export const isLost = (map: NetworkMapData, port: MapPort) => map.routerOnline && port.up === false && map.devices.some((d) => d.port === port.name && d.state !== "on");

/**
 * Where everything goes. Wide: from left to right, internet, router, its ports in use, what is on each. Narrow (a
 * phone): one under the other, each a step in from what it hangs on. People are counted on their device; only those
 * not proved to be on one device have a tile of their own. Ports with nothing on them are folded into `empty`.
 */
export function drawMap(map: NetworkMapData, room = 1000): Drawing {
  const slim = room < 640;
  const boxes: Box[] = [], frames: Frame[] = [], wires: Wire[] = [], ports: PortBox[] = [], lines: LineBox[] = [];
  const parentOf = new Map<string, string>();
  const kids = (mac: string | null, port?: string) => map.devices.filter((d) => d.parent === mac && (port === undefined || d.port === port));
  let width = 0;
  const across = (x1: number, y1: number, x2: number, y2: number) => { const mid = (x1 + x2) / 2; return y1 === y2 ? `M${x1} ${y1}H${x2}` : `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`; };
  const down = (x: number, y1: number, x2: number, y2: number) => `M${x} ${y1}V${y2 - 6}Q${x} ${y2} ${x + 6} ${y2}H${x2}`;
  /** From the box at x1..x2 (its middle at y1, its bottom at b1) to a box starting at x3 with its middle at y3. */
  const wire = (x1: number, x2: number, y1: number, b1: number, x3: number, y3: number) => (slim ? down(x1 + STEP / 2, b1, x3, y3) : across(x2, y1, x3, y3));

  type Item = { id: string; h: number; guess: boolean; tone: Tone; device?: MapDevice; crowd?: Crowd; pick: string; leaf: boolean };
  type End = { to: string; all?: string[]; y: number; tone: Tone; guess: boolean };
  const itemsOf = (from: string, devices: MapDevice[], crowds: { crowd: Crowd; pick: string }[]): Item[] => [
    ...devices.map((d): Item => ({ id: `d:${d.mac}`, h: TILE_H, guess: d.link === "guess", tone: toneOf(d.state), device: d, pick: `d:${d.mac}`, leaf: !kids(d.mac).length && !map.shared.some((g) => g.parent === d.mac) })),
    ...crowds.map(({ crowd, pick }): Item => ({ id: `p:${pick}:${from}`, h: TILE_H, guess: !!crowd.among, tone: "on", crowd, pick, leaf: true })),
  ];
  const place = (it: Item, x: number, y: number) => {
    const at = { id: it.id, x, y, w: TILE_W, h: TILE_H, guess: it.guess };
    boxes.push(it.device ? { ...at, type: "device", device: it.device } : { ...at, type: "people", crowd: it.crowd!, pick: it.pick });
    width = Math.max(width, x + TILE_W);
  };

  /** Draws everything that hangs on one box, from `top` down. */
  const after = (from: string, x: number, top: number, items: Item[]): { height: number; ends: End[] } => {
    for (const it of items) parentOf.set(it.id, from);
    let y = top;
    const ends: End[] = [];
    const leaves = items.filter((i) => i.leaf);
    const cols = slim ? 1 : Math.max(1, Math.min(Math.ceil(leaves.length / 3), Math.floor((room - x - PAD * 2 + GAP) / (TILE_W + GAP))));
    const grid = leaves.length >= MANY && cols > 1;
    for (const it of grid ? items.filter((i) => !i.leaf) : items) {
      if (it.leaf) {
        place(it, x, y);
        ends.push({ to: it.id, y: y + TILE_H / 2, tone: it.tone, guess: it.guess });
        y += TILE_H + GAP;
        continue;
      }
      const d = it.device!;
      const inX = slim ? x + STEP : x + TILE_W + COL;
      const inner = after(it.id, inX, slim ? y + TILE_H + GAP : y, itemsOf(it.id, kids(d.mac), map.shared.filter((g) => g.parent === d.mac).map((s) => ({ crowd: s, pick: `s:${s.id}` }))));
      const h = slim ? TILE_H + GAP + inner.height : Math.max(TILE_H, inner.height);
      const mid = slim ? y + TILE_H / 2 : inner.ends.length ? (inner.ends[0].y + inner.ends[inner.ends.length - 1].y) / 2 : y + h / 2;
      place(it, x, mid - TILE_H / 2);
      for (const e of inner.ends) wires.push({ id: `${it.id}>${e.to}`, to: e.to, all: e.all, d: wire(x, x + TILE_W, mid, mid + TILE_H / 2, inX, e.y), tone: e.tone, guess: e.guess });
      ends.push({ to: it.id, y: mid, tone: it.tone, guess: it.guess });
      y += h + GAP;
    }
    if (grid) {
      const rows = Math.ceil(leaves.length / cols);
      const f = { id: `f:${from}`, x, y, w: cols * (TILE_W + GAP) - GAP + PAD * 2, h: rows * (TILE_H + GAP) - GAP + PAD * 2 };
      frames.push(f);
      width = Math.max(width, f.x + f.w);
      leaves.forEach((it, i) => place(it, x + PAD + (i % cols) * (TILE_W + GAP), y + PAD + Math.floor(i / cols) * (TILE_H + GAP)));
      // One line for all of them: red only when none works, and each tile shows how it is doing itself.
      ends.push({ to: f.id, all: leaves.map((l) => l.id), y: y + f.h / 2, tone: leaves.some((l) => l.tone === "on") ? "on" : leaves.some((l) => l.tone === "off") ? "off" : "idle", guess: leaves.every((l) => l.guess) });
      y += f.h + GAP;
    }
    return { height: Math.max(0, y - top - GAP), ends };
  };

  const several = (map.lines?.length ?? 0) > 1;
  const only = map.lines?.length === 1 ? map.lines[0] : undefined;
  const wan = map.ports.filter((p) => p.role === "internet");
  const inUse = map.ports.filter((p) => p.role !== "internet" && (p.people.length || p.waiting.length || p.up || isLost(map, p) || map.devices.some((d) => d.port === p.name) || map.shared.some((s) => s.port === p.name)));
  const crowdsOn = (p: MapPort) => [
    ...(p.people.length + p.waiting.length ? [{ crowd: { people: p.people, waiting: p.waiting } as Crowd, pick: `port:${p.name}` }] : []),
    ...map.shared.filter((g) => !g.parent && g.port === p.name).map((s) => ({ crowd: s as Crowd, pick: `s:${s.id}` })),
  ];
  // Whatever brings the internet in: a named line, or just its port.
  const feeds = several
    ? map.lines!.map((line) => ({ id: `port:${line.port}`, w: LINE_W, h: LINE_H, tone: line.use === "standby" ? ("idle" as Tone) : lineTone(line), put: (x: number, y: number) => void lines.push({ line, x, y }) }))
    : wan.map((port) => ({ id: `port:${port.name}`, w: PORT_W, h: PORT_H, tone: (!map.routerOnline ? "idle" : port.up === false ? "off" : only?.port === port.name && only.state ? lineTone(only) : "on") as Tone, put: (x: number, y: number) => void ports.push({ port, x, y }) }));
  const feedW = Math.max(0, ...feeds.map((f) => f.w));
  const feedsH = feeds.reduce((n, f) => n + f.h + GAP, 0) - (feeds.length ? GAP : 0);
  const routerX = slim ? 0 : CLOUD + COL + (feeds.length ? feedW + COL : 0);
  const portX = slim ? STEP : routerX + ROUTER_W + COL;
  const devX = slim ? STEP * 2 : portX + PORT_W + COL;

  let y = slim ? CLOUD + GAP + (feeds.length ? feedsH + GAP : 0) + ROUTER_H + GAP + 4 : 2;
  const first = y;
  const portEnds: { id: string; y: number; tone: Tone }[] = [];
  for (const port of inUse) {
    const id = `port:${port.name}`;
    const top = slim ? y + PORT_H + GAP : y;
    const inner = after(id, devX, top, itemsOf(id, kids(null, port.name), crowdsOn(port)));
    const h = slim ? PORT_H + (inner.ends.length ? GAP + inner.height : 0) : Math.max(PORT_H, inner.height);
    const mid = slim ? y + PORT_H / 2 : inner.ends.length ? (inner.ends[0].y + inner.ends[inner.ends.length - 1].y) / 2 : y + h / 2;
    ports.push({ port, x: portX, y: mid });
    width = Math.max(width, portX + PORT_W);
    for (const e of inner.ends) wires.push({ id: `${id}>${e.to}`, to: e.to, all: e.all, d: wire(portX, portX + PORT_W, mid, mid + PORT_H / 2, devX, e.y), tone: e.tone, guess: e.guess });
    portEnds.push({ id, y: mid, tone: isLost(map, port) ? "off" : map.routerOnline && port.up ? "on" : "idle" });
    y += h + GAP + (slim ? 4 : 0);
  }
  // Devices and people the router has not placed on a port yet.
  const loose = itemsOf("loose", map.devices.filter((d) => !d.parent && !map.ports.some((p) => p.name === d.port)), map.unplaced.length ? [{ crowd: { people: map.unplaced, waiting: [] }, pick: "loose" }] : []);
  if (loose.length) y += after("loose", devX, y, loose).height + GAP;

  const mid = slim ? first - GAP - 4 - ROUTER_H / 2 : Math.max(ROUTER_H / 2 + 2, feedsH / 2 + 2, (portEnds.length ? (portEnds[0].y + portEnds[portEnds.length - 1].y) / 2 : 0));
  width = Math.max(width, routerX + ROUTER_W);
  for (const e of portEnds) wires.push({ id: `router>${e.id}`, to: e.id, d: wire(routerX, routerX + ROUTER_W, mid, mid + ROUTER_H / 2, portX, e.y), tone: e.tone, guess: false });

  const cloud = slim ? { x: 0, y: CLOUD / 2 } : { x: 0, y: mid };
  let fy = slim ? CLOUD + GAP : mid - feedsH / 2;
  for (const f of feeds) {
    const cy = fy + f.h / 2;
    const x = slim ? STEP : CLOUD + COL;
    f.put(x, cy);
    if (slim) wires.push({ id: `net>${f.id}`, to: f.id, d: down(STEP / 2, CLOUD, x, cy), tone: f.tone, guess: false });
    else {
      wires.push({ id: `net>${f.id}`, to: f.id, d: across(CLOUD, mid, x, cy), tone: f.tone, guess: false });
      wires.push({ id: `${f.id}>router`, to: f.id, d: across(x + f.w, cy, routerX, mid), tone: f.tone, guess: false });
    }
    fy += f.h + GAP;
  }
  if (slim && feeds.length) wires.push({ id: "net>router", to: feeds[0].id, all: feeds.map((f) => f.id), d: `M${STEP / 2} ${CLOUD}V${mid - ROUTER_H / 2}`, tone: feeds.some((f) => f.tone === "on") ? "on" : feeds[0].tone, guess: false });
  return {
    width: width + 2, height: Math.max(y, mid + ROUTER_H / 2 + 2, slim ? 0 : mid + feedsH / 2 + 2), cloud, router: { x: routerX, y: mid },
    lines, ports, empty: map.ports.filter((p) => p.role !== "internet" && !inUse.includes(p)), boxes, frames, wires, parentOf,
  };
}

/** "Voucher ABC, Ama-phone, 10.5.50.9, AA:BB…" for searching. */
export const personText = (p: MapPerson) => `${p.user} ${p.bound?.name ?? ""} ${p.device} ${p.ip} ${p.mac}`.toLowerCase();
export const deviceText = (d: MapDevice) => `${d.name} ${d.model} ${d.brand} ${d.ip} ${d.mac} ${KIND_LABEL[d.kind]}`.toLowerCase();
