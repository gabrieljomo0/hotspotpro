// Where everything goes in the two other forms of the map: a tree from the internet down, and a circle around the router.
// Both hang the same things on each other as drawMap (layout.ts) does; a wire always leads to the box named in `to`.

import { type Crowd, isLost, lineTone, type MapDevice, type MapLine, type MapPort, type NetworkMapData, realLines, spareLine, type Tone, toneOf, type Wire } from "./layout";

type What = { type: "device"; device: MapDevice } | { type: "people"; crowd: Crowd } | { type: "plug"; port: string } | { type: "line"; line: MapLine } | { type: "net" };
/** x and y are its middle in the circle, the top left corner in the tree. */
export type Spot = { id: string; /** What is opened when it is tapped. */ pick: string; x: number; y: number; guess: boolean; tone: Tone } & What;
/** The name of the port, on the line. */
export type PortTag = { port: string; x: number; y: number; to: string };
export type Shape = { width: number; height: number; router: { x: number; y: number }; spots: Spot[]; wires: Wire[]; tags: PortTag[]; /** What each thing hangs on, up to "router". */ parentOf: Map<string, string>; middle: { x: number; y: number | null } };

type Item = { id: string; pick: string; guess: boolean; tone: Tone; what: What; port?: string; /** Not known where it hangs: no line. */ loose?: boolean; kids: Item[] };

export const usedPort = (map: NetworkMapData, p: MapPort): boolean => !!((p.role === "internet" && !spareLine(map, p.name)) || p.people.length || p.waiting.length || p.up || isLost(map, p) || map.devices.some((d) => d.port === p.name) || map.shared.some((s) => s.port === p.name));

function itemsOf(map: NetworkMapData): Item[] {
  const crowd = (c: Crowd, pick: string, port?: string): Item => ({ id: `p:${pick}`, pick, guess: !!c.among, tone: "on", what: { type: "people", crowd: c }, port, kids: [] });
  const device = (d: MapDevice, port?: string): Item => ({
    id: `d:${d.mac}`, pick: `d:${d.mac}`, guess: d.link === "guess", tone: toneOf(d.state), what: { type: "device", device: d }, port,
    kids: [...map.devices.filter((x) => x.parent === d.mac).map((x) => device(x)), ...map.shared.filter((s) => s.parent === d.mac).map((s) => crowd(s, `s:${s.id}`))],
  });
  const out: Item[] = [];
  for (const p of map.ports) {
    const here = [
      ...map.devices.filter((d) => d.port === p.name && !d.parent).map((d) => device(d, p.name)),
      ...(p.people.length + p.waiting.length ? [crowd({ people: p.people, waiting: p.waiting }, `port:${p.name}`, p.name)] : []),
      ...map.shared.filter((s) => !s.parent && s.port === p.name).map((s) => crowd(s, `s:${s.id}`, p.name)),
    ];
    if (!here.length && p.up && p.role !== "internet" && !p.wifi && !map.byLogins) here.push({ id: `x:${p.name}`, pick: `port:${p.name}`, guess: false, tone: "on", what: { type: "plug", port: p.name }, port: p.name, kids: [] });
    out.push(...here);
  }
  for (const d of map.devices.filter((x) => !x.parent && !map.ports.some((p) => p.name === x.port))) out.push({ ...device(d), loose: true });
  if (map.unplaced.length) out.push({ ...crowd({ people: map.unplaced, waiting: [] }, "loose"), loose: true });
  return out;
}

/** The internet lines; a router that does not name them has one, on its internet port. */
const linesOf = (map: NetworkMapData) => realLines(map).map((line) => ({ id: `port:${line.port}`, line, tone: (line.use === "standby" ? "idle" : lineTone(line)) as Tone }));
const netTone = (map: NetworkMapData): Tone => (!map.routerOnline ? "idle" : map.ports.some((p) => p.role === "internet" && p.up === false) && !map.ports.some((p) => p.role === "internet" && p.up) ? "off" : "on");
const wanOf = (map: NetworkMapData) => map.ports.find((p) => p.role === "internet" && p.up)?.name ?? map.ports.find((p) => p.role === "internet")?.name ?? "";

export const CARD_W = 320, JACK_W = 46, JACK_H = 30, JACKS = 6;
export const cardHeight = (map: NetworkMapData) => 92 + (map.ports.length ? Math.ceil(map.ports.length / JACKS) * (JACK_H + 4) + 10 : 0);

// ---------------------------------------------------------------- tree
export const LEAF_W = 180, LEAF_H = 136, NET_W = 84, NET_H = 60, ISP_W = 172, ISP_H = 50;
const GAP_X = 16, DROP = 74, SPINE = 22, MANY = 7;

export function drawTree(map: NetworkMapData): Shape {
  const spots: Spot[] = [], wires: Wire[] = [], tags: PortTag[] = [];
  const parentOf = new Map<string, string>();
  /** A block of the tree: how wide it is, and how to put it down with its left edge at x. Returns where the line comes in. */
  type Block = { w: number; h: number; put: (x: number, y: number, from: { x: number; y: number }, parent: string) => void };
  const wire = (it: Item, d: string, at?: { x: number; y: number }) => {
    if (it.loose) return;
    wires.push({ id: `t:${it.id}`, to: it.id, d, tone: it.tone, guess: it.guess });
    if (it.port && at) tags.push({ port: it.port, ...at, to: it.id });
  };
  const spot = (it: Item, x: number, y: number, parent: string) => {
    parentOf.set(it.id, parent);
    spots.push({ id: it.id, pick: it.pick, x, y, guess: it.guess, tone: it.tone, ...it.what });
  };
  const one = (it: Item): Block => {
    const under = it.kids.length ? row(it.kids) : null;
    const w = Math.max(LEAF_W, under?.w ?? 0);
    return {
      w, h: LEAF_H + (under ? DROP + under.h : 0),
      put: (x, y, from, parent) => {
        const cx = x + w / 2, bus = from.y + 26;
        spot(it, cx - LEAF_W / 2, y, parent);
        wire(it, `M${from.x} ${from.y}V${bus}H${cx}V${y}`, { x: cx, y: y - 22 });
        under?.put(x + (w - under.w) / 2, y + LEAF_H + DROP, { x: cx, y: y + LEAF_H }, it.id);
      },
    };
  };
  /** Many of them on one port stand on both sides of one line down, so the tree stays narrow. */
  const cluster = (items: Item[]): Block => {
    const spines = Math.ceil(items.length / 12), rows = Math.ceil(items.length / (spines * 2));
    const each = LEAF_W * 2 + SPINE * 2;
    return {
      w: spines * each + (spines - 1) * GAP_X, h: rows * (LEAF_H + 12) - 12,
      put: (x, y, from, parent) => items.forEach((it, i) => {
        const s = Math.floor(i / (rows * 2)), r = Math.floor((i % (rows * 2)) / 2), right = i % 2 === 1;
        const left = x + s * (each + GAP_X), sx = left + LEAF_W + SPINE, ty = y + r * (LEAF_H + 12);
        spot(it, right ? sx + SPINE : left, ty, parent);
        wire(it, `M${from.x} ${from.y}V${from.y + 26}H${sx}V${ty + LEAF_H / 2}H${right ? sx + SPINE : left + LEAF_W}`, r === 0 && !right ? { x: sx, y: y - 22 } : undefined);
      }),
    };
  };
  const row = (items: Item[]): Block => {
    const blocks: Block[] = [];
    for (let i = 0; i < items.length; ) {
      // Next to each other on the same port, and nothing behind them.
      let j = i;
      while (j < items.length && !items[j].kids.length && items[j].port === items[i].port && !items[j].loose === !items[i].loose) j++;
      if (j - i >= MANY) { blocks.push(cluster(items.slice(i, j))); i = j; } else { blocks.push(one(items[i])); i += 1; }
    }
    const w = blocks.reduce((n, b) => n + b.w, 0) + GAP_X * (blocks.length - 1);
    return { w, h: Math.max(...blocks.map((b) => b.h)), put: (x, y, from, parent) => { let at = x; for (const b of blocks) { b.put(at, y, from, parent); at += b.w + GAP_X; } } };
  };

  const items = itemsOf(map), lines = linesOf(map), card = cardHeight(map);
  const under = items.length ? row(items) : null;
  const linesW = lines.length * (ISP_W + GAP_X) - GAP_X;
  const width = Math.max(under?.w ?? 0, CARD_W, linesW) + 8, cx = width / 2;
  spots.push({ id: "net", pick: "router", x: cx - NET_W / 2, y: 0, guess: false, tone: netTone(map), type: "net" });
  let y = NET_H;
  if (lines.length) {
    const top = y + 34;
    lines.forEach(({ id, line, tone }, i) => {
      const x = cx - linesW / 2 + i * (ISP_W + GAP_X), mx = x + ISP_W / 2;
      spots.push({ id, pick: id, x, y: top, guess: false, tone, type: "line", line });
      wires.push({ id: `n:${id}`, to: id, d: `M${cx} ${y}V${y + 16}H${mx}V${top}`, tone, guess: false });
      const turn = top + ISP_H + 22;
      wires.push({ id: `r:${id}`, to: id, d: lines.length > 1 ? `M${mx} ${top + ISP_H}V${turn}H${cx + (i - (lines.length - 1) / 2) * 24}V${top + ISP_H + 58}` : `M${mx} ${top + ISP_H}V${top + ISP_H + 58}`, tone, guess: false });
      tags.push({ port: line.port, x: mx, y: top + ISP_H + 14, to: id });
    });
    y = top + ISP_H + 58;
  } else {
    const wan = wanOf(map);
    wires.push({ id: "n:router", to: wan ? `port:${wan}` : "router", d: `M${cx} ${y}V${y + 58}`, tone: netTone(map), guess: false });
    if (wan) tags.push({ port: wan, x: cx, y: y + 27, to: `port:${wan}` });
    y += 58;
  }
  const router = { x: cx - CARD_W / 2, y };
  y += card;
  under?.put(cx - under.w / 2, y + DROP, { x: cx, y }, "router");
  return { width, height: y + (under ? DROP + under.h : 0) + 4, router, spots, wires: sorted(wires), tags, parentOf, middle: { x: cx, y: null } };
}

// ---------------------------------------------------------------- circle
export const NODE = 60, NODE_W = 150;
/** Room around the middle of one box: its dots, and its name below. */
const LEAF_R = 84;
/** How far the dots of the clients stand from the middle of their device. */
const DOTS = [{ r: 42, n: 18 }, { r: 53, n: 24 }];
export const dotAt = (i: number, of: number): { x: number; y: number } => {
  const ring = i < DOTS[0].n ? 0 : 1, at = ring ? i - DOTS[0].n : i, n = Math.min(DOTS[ring].n, ring ? of - DOTS[0].n : of);
  const a = -Math.PI / 2 + (at / n) * Math.PI * 2;
  return { x: Math.cos(a) * DOTS[ring].r, y: Math.sin(a) * DOTS[ring].r };
};
export const MAX_DOTS = DOTS[0].n + DOTS[1].n;

/**
 * Puts circles of these sizes around a point, in order, none over another: at which angle each goes, and how far.
 * `inner` = room kept free in the middle, `open` = angle kept free for the line coming in.
 */
function around(sizes: number[], inner: number, open: number): { far: number; mid: number[]; span: number } {
  const room = Math.PI * 2 - open, least = Math.min(0.32, room / 2 / Math.max(1, sizes.length));
  const half = (r: number, far: number) => Math.max(least, Math.asin(Math.min(1, r / far)));
  let far = inner + Math.max(0, ...sizes);
  while (sizes.length > 1 && sizes.reduce((n, r) => n + half(r, far) * 2, 0) > room + 1e-6 && far < 20_000) far *= 1.03;
  const widths = sizes.map((r) => half(r, far) * 2);
  const spare = Math.max(0, room - widths.reduce((a, b) => a + b, 0)) / Math.max(1, sizes.length);
  let at = 0;
  const mid = widths.map((w) => { const m = at + (w + spare) / 2; at += w + spare; return m; });
  return { far, mid, span: at };
}

export function drawCircle(map: NetworkMapData): Shape {
  const spots: Spot[] = [], wires: Wire[] = [], tags: PortTag[] = [];
  const parentOf = new Map<string, string>();
  const items = itemsOf(map), lines = linesOf(map), card = cardHeight(map);
  type P = { x: number; y: number };
  const from = (c: P, r: number, a: number): P => ({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
  const line = (a: P, b: P) => `M${a.x} ${a.y}L${b.x} ${b.y}`;
  const zero = { x: 0, y: 0 };
  /** Where the way out leaves the card, so the name of the port stands just outside it. */
  const rim = (a: number) => Math.min(CARD_W / 2 / Math.max(1e-6, Math.abs(Math.cos(a))), card / 2 / Math.max(1e-6, Math.abs(Math.sin(a)))) + 24;

  // What is behind a device stands in a circle of its own around it, so no line passes behind the router.
  const COMING_IN = 0.8;
  const sizes = new Map<Item, { r: number; kids: ReturnType<typeof around> | null }>();
  const size = (it: Item): number => {
    const kids = it.kids.length ? around(it.kids.map(size), 70, COMING_IN) : null;
    const r = kids ? kids.far + Math.max(...it.kids.map((k) => sizes.get(k)!.r)) : LEAF_R;
    sizes.set(it, { r, kids });
    return r;
  };
  const net = Math.max(1, lines.length);
  const all = around([...Array.from({ length: net }, () => LEAF_R), ...items.map(size)], Math.hypot(CARD_W, card) / 2 + 24, 0);
  // The internet at the top, the ports in order from there, clockwise.
  const start = -Math.PI / 2 - all.mid.slice(0, net).reduce((a, b) => a + b, 0) / net;
  const near = Math.hypot(CARD_W, card) / 2 + 24;
  /** Small ones stay close to the router; a big one keeps its distance. */
  const farOf = (r: number, i: number) => {
    const next = [all.mid[(i + 1) % all.mid.length], all.mid[(i + all.mid.length - 1) % all.mid.length]].map((m) => { const d = Math.abs(m - all.mid[i]); return Math.min(d, Math.PI * 2 - d); });
    return all.mid.length < 3 || next.length < 2 ? near + r : Math.max(near + r, Math.min(all.far, r / Math.max(0.05, Math.sin(Math.min(Math.PI / 2, Math.min(...next) / 2)))));
  };

  const put = (it: Item, at: P, a: number, parent: string, before: P) => {
    parentOf.set(it.id, parent);
    spots.push({ id: it.id, pick: it.pick, ...at, guess: it.guess, tone: it.tone, ...it.what });
    if (!it.loose) {
      wires.push({ id: `t:${it.id}`, to: it.id, d: line(before, at), tone: it.tone, guess: it.guess });
      if (it.port) tags.push({ port: it.port, ...from(zero, rim(a), a), to: it.id });
    }
    const { kids } = sizes.get(it)!;
    if (kids) it.kids.forEach((k, i) => { const b = a + Math.PI + COMING_IN / 2 + kids.mid[i]; put(k, from(at, kids.far, b), b, it.id, at); });
  };

  if (lines.length) {
    const far = farOf(LEAF_R, 0), cloud = from(zero, far + 150, -Math.PI / 2);
    lines.forEach(({ id, line: l, tone }, i) => {
      const a = start + all.mid[i], p = from(zero, far, a);
      spots.push({ id, pick: id, ...p, guess: false, tone, type: "line", line: l });
      wires.push({ id: `n:${id}`, to: id, d: line(cloud, p), tone, guess: false }, { id: `r:${id}`, to: id, d: line(p, zero), tone, guess: false });
      tags.push({ port: l.port, ...from(zero, rim(a), a), to: id });
    });
    spots.push({ id: "net", pick: "router", ...cloud, guess: false, tone: netTone(map), type: "net" });
  } else {
    const cloud = from(zero, farOf(LEAF_R, 0), -Math.PI / 2), wan = wanOf(map);
    spots.push({ id: "net", pick: "router", ...cloud, guess: false, tone: netTone(map), type: "net" });
    wires.push({ id: "n:router", to: wan ? `port:${wan}` : "router", d: line(cloud, zero), tone: netTone(map), guess: false });
    if (wan) tags.push({ port: wan, ...from(zero, rim(-Math.PI / 2), -Math.PI / 2), to: `port:${wan}` });
  }
  items.forEach((it, i) => { const a = start + all.mid[net + i]; put(it, from(zero, farOf(sizes.get(it)!.r, net + i), a), a, "router", zero); });

  // Everything to the right of and below zero.
  const xs = spots.map((s) => s.x), ys = spots.map((s) => s.y);
  const left = Math.min(-CARD_W / 2, ...xs.map((x) => x - NODE_W / 2)) - 4, top = Math.min(-card / 2, ...ys.map((v) => v - 58)) - 4;
  const right = Math.max(CARD_W / 2, ...xs.map((x) => x + NODE_W / 2)) + 4, low = Math.max(card / 2, ...ys.map((v) => v + 118)) + 4;
  const by = (p: { x: number; y: number }) => ({ x: p.x - left, y: p.y - top });
  const moved = (d: string) => d.replace(/(-?[\d.e+-]+) (-?[\d.e+-]+)/g, (_, x, y) => `${(Number(x) - left).toFixed(1)} ${(Number(y) - top).toFixed(1)}`);
  return {
    width: right - left, height: low - top, router: { x: -CARD_W / 2 - left, y: -card / 2 - top },
    spots: spots.map((s) => ({ ...s, ...by(s) })), wires: sorted(wires.map((w) => ({ ...w, d: moved(w.d) }))), tags: tags.map((t) => ({ ...t, ...by(t) })), parentOf, middle: { x: -left, y: -top },
  };
}

/** Where lines run together the working one is on top, so a red piece is only what really is off. */
function sorted(wires: Wire[]): Wire[] {
  const rank: Record<Tone, number> = { idle: 0, off: 1, on: 2 };
  return [...wires].sort((a, b) => rank[a.tone] - rank[b.tone]);
}
