// The network map as the server sends it (/api/routers/map), and where each box is drawn.
// Left to right: internet -> router (its ports, one under the other) -> what is on each port -> what is behind it -> people.

export type DeviceKind = "ap" | "link" | "switch" | "router" | "other";
export type MapPerson = { mac: string; ip: string; user: string; device: string; signal?: string; /** The voucher it used last, when not signed in now. */ known?: string; /** In IP Binding. */ bound?: { name: string; type: "bypassed" | "blocked" } };
export type MapDevice = {
  mac: string; name: string; model: string; brand: string; ip: string; kind: DeviceKind; kindSet: boolean; port: string; parent: string | null;
  link: "known" | "set" | "guess"; state: "on" | "off" | "cut" | "unknown"; note: string; lastSeenAt: string | null; reports: boolean; canReport: boolean;
  addedId: string | null; /** Recognised by its maker only. */ found: boolean; /** Skips the login page. */ allowed: boolean; people: MapPerson[]; waiting: MapPerson[]; total: number; /** Connected but not signed in, on it and behind it. */ waitingTotal: number; alert: boolean;
};
export type MapShared = { id: string; port: string; parent: string | null; among: string[]; people: MapPerson[]; waiting: MapPerson[] };
export type MapPort = { name: string; role: "internet" | "admin" | "network"; wifi: boolean; up: boolean | null; rate: string; people: MapPerson[]; waiting: MapPerson[]; total: number; waitingTotal: number; hiddenSwitch: boolean };
export type NetworkMapData = {
  ports: MapPort[]; devices: MapDevice[]; shared: MapShared[]; unplaced: MapPerson[]; online: number; waiting: number;
  events: { at: string; name: string; kind: DeviceKind; port: string; off: boolean }[];
  reportAt: string | null; routerOnline: boolean; /** A gateway that does not report by itself: known only from its sign-ins. */ byLogins: boolean; canAllow: boolean; edit: boolean; collecting: boolean; deviceScript: string | null;
};

export const KIND_LABEL: Record<DeviceKind, string> = { ap: "Access point", link: "Point-to-point link", switch: "Switch", router: "Router", other: "Other device" };

/** People that are not proved to be on one device: on the port itself, or shared between access points. */
export type Crowd = { people: MapPerson[]; waiting: MapPerson[]; among?: string[] };
export type Box = { id: string; x: number; y: number; w: number; h: number } & (
  | { type: "device"; device: MapDevice }
  | { type: "people"; crowd: Crowd; pick: string }
);
export type PortBox = { port: MapPort; y: number };
/** An arrow between two boxes. `guess` = worked out, not proved. */
export type Arrow = { id: string; to: string; x1: number; y1: number; x2: number; y2: number; tone: "on" | "off" | "idle"; guess: boolean };
export type Drawing = { width: number; height: number; ports: PortBox[]; boxes: Box[]; arrows: Arrow[]; parentOf: Map<string, string> };

export const ROUTER_X = 116;
export const ROUTER_W = 180;
const COL_GAP = 50;
const DEV_W = 200;
const DEV_H = 66;
const PEOPLE_W = 158;
const PEOPLE_H = 44;
const PORT_H = 40;
const TOP = 78; // the router's own name sits above its ports
const GAP = 14;

export function drawMap(map: NetworkMapData): Drawing {
  const boxes: Box[] = [];
  const arrows: Arrow[] = [];
  const ports: PortBox[] = [];
  const parentOf = new Map<string, string>();
  const kids = (mac: string | null, port?: string) => map.devices.filter((d) => d.parent === mac && (port === undefined || d.port === port));
  let width = ROUTER_X + ROUTER_W;

  /** Draws everything after one box and returns the height it takes. */
  const after = (from: string, x: number, top: number, devices: MapDevice[], crowds: { crowd: Crowd; pick: string }[]): { height: number; centers: { id: string; y: number; tone: Arrow["tone"]; guess: boolean }[] } => {
    let y = top;
    const centers: { id: string; y: number; tone: Arrow["tone"]; guess: boolean }[] = [];
    for (const d of devices) {
      const id = `d:${d.mac}`;
      parentOf.set(id, from);
      const mine: { crowd: Crowd; pick: string }[] = [];
      if (d.people.length + d.waiting.length) mine.push({ crowd: { people: d.people, waiting: d.waiting }, pick: id });
      for (const s of map.shared.filter((g) => g.parent === d.mac)) mine.push({ crowd: s, pick: `s:${s.id}` });
      const inner = after(id, x + DEV_W + COL_GAP, y, kids(d.mac), mine);
      const h = Math.max(DEV_H, inner.height);
      const cy = inner.centers.length ? (inner.centers[0].y + inner.centers[inner.centers.length - 1].y) / 2 : y + h / 2;
      boxes.push({ id, type: "device", device: d, x, y: cy - DEV_H / 2, w: DEV_W, h: DEV_H });
      width = Math.max(width, x + DEV_W);
      for (const c of inner.centers) arrows.push({ id: `${id}>${c.id}`, to: c.id, x1: x + DEV_W, y1: cy, x2: x + DEV_W + COL_GAP, y2: c.y, tone: c.tone, guess: c.guess });
      centers.push({ id, y: cy, tone: d.state === "on" ? "on" : d.state === "unknown" ? "idle" : "off", guess: d.link === "guess" });
      y += h + GAP;
    }
    for (const { crowd, pick } of crowds) {
      const id = `p:${pick}:${from}`;
      parentOf.set(id, from);
      const h = PEOPLE_H + (crowd.among ? 16 : 0);
      const gap = Math.max(0, (DEV_H - h) / 2); // a single box lines up with the device before it
      boxes.push({ id, type: "people", crowd, pick, x, y: y + gap, w: PEOPLE_W, h });
      width = Math.max(width, x + PEOPLE_W);
      centers.push({ id, y: y + gap + h / 2, tone: "on", guess: !!crowd.among });
      y += h + gap * 2 + GAP;
    }
    return { height: Math.max(0, y - top - GAP), centers };
  };

  let y = TOP;
  const x = ROUTER_X + ROUTER_W + COL_GAP;
  for (const port of map.ports) {
    const id = `port:${port.name}`;
    const crowds: { crowd: Crowd; pick: string }[] = [];
    if (port.people.length + port.waiting.length) crowds.push({ crowd: { people: port.people, waiting: port.waiting }, pick: id });
    for (const s of map.shared.filter((g) => !g.parent && g.port === port.name)) crowds.push({ crowd: s, pick: `s:${s.id}` });
    const inner = after(id, x, y, kids(null, port.name), crowds);
    const h = Math.max(PORT_H, inner.height);
    const c = inner.centers;
    const cy = c.length ? (c[0].y + c[c.length - 1].y) / 2 : y + h / 2;
    ports.push({ port, y: cy });
    for (const to of c) arrows.push({ id: `${id}>${to.id}`, to: to.id, x1: ROUTER_X + ROUTER_W, y1: cy, x2: x, y2: to.y, tone: to.tone, guess: to.guess });
    y += h + (c.length ? GAP : 0);
  }
  // Devices the router has not placed on a port yet.
  const loose = map.devices.filter((d) => !d.parent && !map.ports.some((p) => p.name === d.port));
  if (loose.length || map.unplaced.length) {
    const inner = after("loose", x, y + GAP, loose, map.unplaced.length ? [{ crowd: { people: map.unplaced, waiting: [] }, pick: "loose" }] : []);
    y += inner.height + GAP;
  }
  return { width: width + 8, height: Math.max(y + 12, 180), ports, boxes, arrows, parentOf };
}

/** "Voucher ABC, Ama-phone, 10.5.50.9, AA:BB…" for searching. */
export const personText = (p: MapPerson) => `${p.user} ${p.known ?? p.bound?.name ?? ""} ${p.device} ${p.ip} ${p.mac}`.toLowerCase();
export const deviceText = (d: MapDevice) => `${d.name} ${d.model} ${d.brand} ${d.ip} ${d.mac} ${KIND_LABEL[d.kind]}`.toLowerCase();
