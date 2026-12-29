// The network map: who is on which port and device, what is behind what, and what is off.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-map-"));
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };

(async () => {
  const { buildNetworkMap, guessKind } = await import("../src/server/networkMapTree");
  const nm = await import("../src/server/networkMap");
  const { networkMapLines, deviceScript } = await import("../src/server/networkMapScripts");
  const bind = await import("../src/server/ipBindings");
  const wifi = await import("../src/server/wifiApply");
  type In = Parameters<typeof buildNetworkMap>[0];
  const now = Date.now();
  const iso = (ago = 0) => new Date(now - ago).toISOString();
  const R = "00:00:00:00:00:01";
  const mac = (kind: string, n: number) => `${kind}:00:00:00:00:${n.toString(16).padStart(2, "0").toUpperCase()}`;
  const AP = (n: number) => mac("AA", n), P = (n: number) => mac("CC", n), L = (n: number) => mac("BB", n);
  const heard = (m: string, name: string, board: string, port: string, online = true, first = 0) => ({ mac: m, address: "", identity: name, board, platform: "MikroTik", iface: `${port},hotspotpro-bridge`, firstSeenAt: iso(1e7 - first), lastSeenAt: iso(online ? 0 : 600_000), online });
  /** Router report: ports, then [mac, port, voucher or ""] */
  const live = (ports: string, on: [string, string][], people: [string, string, string][]) =>
    nm.parseLive([
      ...ports.split(" ").map((p) => `p|${p.replace("-", "")}|${p.endsWith("-") ? 0 : 1}|1Gbps`), `s|${R}`,
      ...on.map(([m, p]) => `h|${m}|${p}`), ...people.map(([m, p]) => `h|${m}|${p}`),
      ...people.map(([m]) => `o|${m}|10.5.50.9|hs1`), ...people.filter((x) => x[2]).map(([m, , u]) => `a|${m}|${u}|10.5.50.9`),
    ].join("\n"), now);
  const base: In = { routerOnline: true, live: null, reports: [], neighbors: [], added: [], pings: {}, places: {}, portNames: ["ether1", "ether2", "ether3", "ether4", "ether5"], wanPorts: ["ether1"], adminPort: "ether5" };
  const build = (x: Partial<In>) => buildNetworkMap({ ...base, ...x }, now);
  const dev = (m: ReturnType<typeof build>, id: string) => m.devices.find((d) => d.mac === id)!;
  const many = (from: number, n: number, port: string, tag: string): [string, string, string][] => Array.from({ length: n }, (_, i) => [P(from + i), port, `${tag}${i}`]);
  /** Everyone signed in is counted once and only once. */
  const counted = (m: ReturnType<typeof build>) => m.ports.reduce((n, p) => n + p.total, 0) + m.unplaced.length === m.online;

  // One access point on a port.
  let m = build({ live: live("ether1 ether2 ether3- ether4- ether5", [[AP(1), "ether2"]], [...many(1, 10, "ether2", "A"), [P(90), "ether2", ""]]), neighbors: [heard(AP(1), "Shop", "cAP ac", "ether2")] });
  check("one access point on port 2 has exactly its 10 people", dev(m, AP(1)).total === 10 && dev(m, AP(1)).port === "ether2" && dev(m, AP(1)).parent === null && counted(m), m);
  check("someone who has not signed in is shown apart", dev(m, AP(1)).waiting.length === 1 && m.waiting === 1);
  check("port roles: internet, admin, empty port", m.ports[0].role === "internet" && m.ports[4].role === "admin" && m.ports[2].up === false, m.ports);

  // The router's own Wi-Fi: a phone on it counts even while signed out; a phone that has left does not.
  const own = [`s|${R}`, "p|ether1|1|1Gbps", "p|ether2|1|1Gbps", "r|1", `w|${P(1)}|wifi1|-55`, `w|${P(2)}|wifi2|-61`, `h|${P(1)}|wifi1`, `h|${P(4)}|ether2`, ...[1, 3, 4].map((n) => `o|${P(n)}|10.5.50.${n}|hs1`), `a|${P(1)}|V1|10.5.50.1`, `a|${P(3)}|V3|10.5.50.3`, `a|${P(4)}|V4|10.5.50.4`];
  m = build({ live: nm.parseLive(own.join("\n"), now) });
  const port = (n: string) => m.ports.find((p) => p.name === n);
  check("own Wi-Fi: signed in on wifi1 with its signal, signed out phone still on wifi2", port("wifi1")?.people[0]?.user === "V1" && port("wifi1")!.people[0].signal === "-55" && port("wifi2")?.waiting.length === 1 && port("wifi2")!.waitingTotal === 1 && port("wifi2")!.up === true && port("wifi2")!.wifi, m.ports);
  check("how far a phone is, worked out from its signal", (() => { const d = port("wifi1")!.people[0].distance; return !!d && d.about > 0 && d.from <= d.about && d.about <= d.to && !port("ether2")?.people[0]?.distance; })(), port("wifi1")?.people[0]);
  check("own Wi-Fi: a phone that left the Wi-Fi is off the map, one on a cable or access point is not", m.online === 2 && m.waiting === 1 && port("ether2")?.people[0]?.user === "V4" && !m.unplaced.length && counted(m), m);
  m = build({ live: nm.parseLive(own.filter((l) => !/^[rw]\|/.test(l)).join("\n"), now) });
  check("a report from before this said so drops nobody", m.online === 3 && counted(m), m);

  // A link on port 3 with two access points of the same name behind it.
  const p3 = [heard(L(1), "Link", "SXTsq 5 ac", "ether3"), heard(AP(2), "AP", "wAP ac", "ether3", true, 1), heard(AP(3), "AP", "wAP ac", "ether3", true, 2)];
  const on3: [string, string][] = [[L(1), "ether3"], [AP(2), "ether3"], [AP(3), "ether3"]];
  const ppl = [...many(20, 7, "ether3", "B"), ...many(40, 4, "ether3", "C")];
  const l3 = live("ether1 ether2 ether3 ether4-", on3, ppl);
  m = build({ live: l3, neighbors: p3 });
  check("point-to-point first, both access points behind it (worked out, not proved)", dev(m, L(1)).parent === null && dev(m, AP(2)).parent === L(1) && dev(m, AP(3)).parent === L(1) && dev(m, AP(2)).link === "guess", m.devices);
  check("without a report the 11 people are shown as shared, never split by guessing", m.shared.length === 1 && m.shared[0].people.length === 11 && m.shared[0].among.length === 2 && dev(m, AP(2)).total === 0 && dev(m, L(1)).total === 11 && counted(m), m.shared);
  const rep = (m0: string, name: string, up: string, w: [string, string, string][]) => nm.parseDevice([`i|${name}`, `m|wAP ac`, `s|${m0}`, `h|${R}|${up}`, ...w.map(([x]) => `h|${x}|wlan1`), ...w.map(([x]) => `w|${x}|wlan1|-61`)].join("\n"), now)!;
  m = build({ live: l3, neighbors: p3, reports: [rep(AP(2), "AP", "ether1", ppl.slice(0, 7)), rep(AP(3), "AP", "ether1", ppl.slice(7))] });
  check("two access points with the same name: exactly 7 and 4", dev(m, AP(2)).people.length === 7 && dev(m, AP(3)).people.length === 4 && !m.shared.length && counted(m), m.devices);
  m = build({ live: l3, neighbors: p3, reports: [rep(AP(2), "AP", "ether1", ppl.slice(0, 7))] });
  check("one of the two reports: the rest belong to the other", dev(m, AP(2)).people.length === 7 && dev(m, AP(3)).people.length === 4 && counted(m));
  // The link itself reports: what is on its radio side is proved.
  const link = nm.parseDevice([`i|Link`, `s|${L(1)}`, `h|${R}|ether1`, `h|${AP(2)}|wlan1`, `h|${AP(3)}|wlan1`, ...ppl.map(([x]) => `h|${x}|wlan1`)].join("\n"), now)!;
  m = build({ live: l3, neighbors: p3, reports: [link] });
  check("a reporting link proves what is behind it", dev(m, AP(2)).parent === L(1) && dev(m, AP(2)).link === "known" && m.shared[0]?.people.length === 11 && counted(m), m);
  // Option 82.
  const l82 = nm.parseLive([`s|${R}`, "p|ether3|1|", ...on3.map(([x, p]) => `h|${x}|${p}`), `h|${P(1)}|ether3`, `o|${P(1)}|10.0.0.2|h`, `a|${P(1)}|V1|10.0.0.2`, `l|${P(1)}|10.0.0.2|${AP(3)}|ssid|Ama-phone`].join("\n"), now);
  m = build({ live: l82, neighbors: p3 });
  check("an access point named in the DHCP request gets its person", dev(m, AP(3)).people[0]?.device === "Ama-phone", m);

  // Off.
  m = build({ live: live("ether1 ether2 ether3 ether4-", [], []), neighbors: p3.map((n) => ({ ...n, online: false, lastSeenAt: iso(600_000) })) });
  check("link off: it is named, what is behind it is cut off", dev(m, L(1)).state === "off" && dev(m, AP(2)).state === "cut" && dev(m, AP(2)).note.includes("Link"), m.devices);
  m = build({ live: live("ether1 ether2 ether3-", [], []), neighbors: [heard(AP(1), "Shop", "cAP", "ether3", false)] });
  check("no signal on the port says cable or power", dev(m, AP(1)).state === "off" && dev(m, AP(1)).note.includes("no signal"), m.devices);
  m = build({ live: live("ether1 ether2 ether3-", [], []), neighbors: p3, reports: [rep(AP(2), "AP", "ether1", [])] });
  check("cable pulled: off at once, whatever was heard a moment ago", dev(m, L(1)).state === "off" && m.devices.every((d) => d.state !== "on"), m.devices);
  m = build({ live: live("ether1 ether2 ether3", on3.slice(0, 2), []), neighbors: [p3[0], p3[1], { ...p3[2], online: false }] });
  check("one access point off, the other stays on", dev(m, AP(3)).state === "off" && dev(m, AP(2)).state === "on");
  m = build({ live: l3, neighbors: [{ ...p3[0], online: false }, p3[1], p3[2]], reports: [] , places: {} });
  check("something that works is never drawn behind something that is off", dev(m, AP(2)).parent === null || dev(m, L(1)).state === "on", m.devices);
  m = build({ routerOnline: false, neighbors: p3 });
  check("router offline: nothing is claimed", m.devices.every((d) => d.state === "unknown") && m.online === 0);
  const added = [{ id: "a1", name: "Tower", macAddress: AP(9), ipAddress: "10.5.50.20", model: "EAP225" }];
  m = build({ live: live("ether2", [[AP(9), "ether2"]], []), added, pings: { "10.5.50.20": { online: false, lastSeenAt: iso(300_000) } } });
  check("added device that stopped answering is off even while the router still remembers it", dev(m, AP(9)).state === "off");
  m = build({ live: live("ether2", [[AP(9), "ether2"]], []), added, pings: { "10.5.50.20": { online: false } } });
  check("added device that never answers pings but is on the network is on", dev(m, AP(9)).state === "on");

  // What the owner sets.
  m = build({ live: l3, neighbors: p3, places: { [AP(3)]: { under: AP(2), name: "Back room" } } });
  check("your own link and name are used", dev(m, AP(3)).parent === AP(2) && dev(m, AP(3)).link === "set" && dev(m, AP(3)).name === "Back room" && counted(m));
  m = build({ live: l3, neighbors: p3, places: { [AP(3)]: { under: AP(2) }, [AP(2)]: { under: AP(3) } } });
  check("a circle cannot hang it", m.devices.length === 3 && counted(m), m.devices);
  m = build({ live: l3, neighbors: [heard(P(20), "Laptop", "", "ether3"), ...p3] });
  check("a customer's laptop that announces itself is a person, not equipment", !dev(m, P(20)) && m.online === 11);
  m = build({ live: live("ether2", [], many(1, 3, "ether2", "Z")) });
  check("people on a port with no known device stay on that port", m.ports.find((p) => p.name === "ether2")!.people.length === 3 && counted(m));
  check("kinds from the model", ["SXTsq 5 ac", "LHG 60G", "LiteBeam 5AC", "CPE510"].every((x) => guessKind(x) === "link") && ["CRS326", "RG-ES206GS-P", "GS1010P", "GWN7803P"].every((x) => guessKind(x) === "switch") && ["AirMetro 460G", "EST450G"].every((x) => guessKind(x) === "link") && guessKind("EG105G-P") === "router" && guessKind("GWN7664ELR") === "ap" && ["cAP ac", "wAP ax", "EAP225", "U6-Lite", "RG-RAP2200", ""].every((x) => guessKind(x) === "ap"));
  const none = nm.parseLive([`q|hs1|ether2`, `o|${P(1)}|10.0.0.2|hs1`, `a|${P(1)}|V1|10.0.0.2`, "junk", `h|<b>|x`, `l|${P(1)}|10.0.0.2|||<img src=x>`].join("\n"), now);
  check("a hotspot without a bridge, and junk lines", none.hosts.get(P(1)) === "ether2" && none.hosts.size === 1 && !none.leases.get(P(1))!.host.includes("<"), [...none.hosts]);

  // Online: the same people as on Active Users, whatever the port report says.
  const nowOn = (...list: [string, string][]) => new Map(list.map(([user, mac]) => [user.toUpperCase(), { user, mac, ip: "10.0.0.9" }]));
  const four = live("ether1 ether2", [[AP(1), "ether2"]], many(1, 4, "ether2", "V"));
  const apOf = (x: ReturnType<typeof build>) => dev(x, AP(1));
  const shop = [heard(AP(1), "Shop", "cAP", "ether2")];
  m = build({ live: four, neighbors: shop, onlineNow: nowOn(["V1", P(1)], ["v2", P(2)]) });
  check("online on an access point: only who is on Active Users", apOf(m).active === 2 && apOf(m).total === 4 && m.active === 2 && m.ports.find((p) => p.name === "ether2")!.active === 2, m);
  m = build({ live: four, neighbors: shop, onlineNow: nowOn(["V1", P(1)], ["NEW", P(9)]) });
  check("online but not in the port report yet: counted once, as online", m.active === 2 && m.unplaced.length === 1 && m.unplaced[0].user === "NEW" && counted(m), m);
  m = build({ live: null, neighbors: shop, onlineNow: nowOn(["V1", P(1)]) });
  check("no port report at all: still counted", m.active === 1 && m.unplaced[0]?.online === true, m);
  m = build({ live: four, neighbors: shop, routerOnline: false, onlineNow: nowOn(["V1", P(1)]) });
  check("router offline: nobody is online", m.active === 0 && !m.unplaced.length, m);
  const two = live("ether1 ether2", [[AP(1), "ether2"]], [[P(1), "ether2", "V1"], [P(2), "ether2", "V1"]]);
  m = build({ live: two, neighbors: shop, onlineNow: nowOn(["V1", P(1)]) });
  check("one voucher on two phones is one customer online", apOf(m).active === 1 && apOf(m).total === 2 && m.active === 1, m);

  // Random networks: never a crash, never a person lost or counted twice.
  let seed = 11; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let bad: unknown = null;
  for (let t = 0; t < 1500 && !bad; t += 1) {
    const n = rnd(7), ports = ["ether2", "ether3", "ether4"];
    const ds = Array.from({ length: n }, (_, i) => heard(AP(i + 1), "X", ["SXT", "CRS", "cAP"][rnd(3)], ports[rnd(3)], rnd(4) > 0));
    const pp = Array.from({ length: rnd(12) }, (_, i) => [P(i + 1), ports[rnd(3)], rnd(4) ? `V${i}` : ""] as [string, string, string]);
    const places = Object.fromEntries(ds.filter(() => rnd(2)).map((d) => [d.mac, { under: rnd(3) ? AP(rnd(7) + 1) : "port", hidden: !rnd(4) }]));
    const reports = ds.filter(() => !rnd(3)).map((d) => rep(d.mac, "X", "ether1", pp.filter(() => !rnd(3))));
    const x = build({ live: live("ether1 ether2 ether3 ether4", ds.map((d) => [d.mac, ports[rnd(3)]] as [string, string]), pp), neighbors: ds, places, reports });
    if (!counted(x) || x.online !== pp.filter((q) => q[2]).length || x.devices.some((d) => d.parent && !x.devices.some((e) => e.mac === d.parent))) bad = { t, ds, pp, places, x };
  }
  check("1500 random networks: everyone counted exactly once", !bad, bad);

  // Off/on is written down once, after three minutes.
  const s = await import("../src/server/store");
  const t = s.createTenant({ name: "n", ownerAccountId: "o" });
  s.withTenant(t.id, () => {
    const token = "tok-map-12345678";
    s.setState("routers", [{ ip: "r1", name: "Main", provisioningToken: token, ports: ["ether1", "ether2"], neighbors: [heard(AP(1), "Shop", "cAP ac", "ether2")] }], "t");
    s.recordBeat(token);
    const body = `s|${R}\np|ether2|1|1Gbps\nh|${AP(1)}|ether2`;
    nm.recordLive(token, body);
    check("first look only remembers", nm.deviceChanges(now).length === 0);
    s.setState("routers", [{ ip: "r1", name: "Main", provisioningToken: token, ports: ["ether1", "ether2"], neighbors: [heard(AP(1), "Shop", "cAP ac", "ether2", false)] }], "t");
    nm.recordLive(token, `s|${R}\np|ether2|0|`);
    const a = nm.deviceChanges(now + 1000).length;
    nm.recordLive(token, `s|${R}\np|ether2|0|`);
    (globalThis as unknown as { __hpNetMap: { offSince: Map<string, number> } }).__hpNetMap.offSince.forEach((v, k, x) => x.set(k, v - 200_000));
    const b = nm.deviceChanges(now + 2000);
    check("off is reported once, after three minutes", a === 0 && b.length === 1 && b[0].off && b[0].name === "Shop" && nm.deviceChanges(now + 3000).length === 0, [a, b]);
    s.setState("routers", [{ ip: "r1", name: "Main", provisioningToken: token, ports: ["ether1", "ether2"], neighbors: [heard(AP(1), "Shop", "cAP ac", "ether2")] }], "t");
    nm.recordLive(token, body);
    const c = nm.deviceChanges(now + 4000);
    check("back on is reported once", c.length === 1 && !c[0].off && nm.mapOf(nm.routerList()[0]).events.length === 2, c);
    const memory = (globalThis as unknown as { __hpNetMap: { offSince: Map<string, number>; live: Map<string, { at: number }>; devices: Map<string, Map<string, { at: number }>> } }).__hpNetMap;
    const older = (ms: number) => memory.offSince.forEach((v, k, x) => x.set(k, v - ms));
    const routers = (nb: unknown[]) => s.setState("routers", [{ ip: "r1", name: "Main", provisioningToken: token, ports: ["ether1", "ether2"], neighbors: nb }], "t");
    const quiet = [heard(AP(1), "Shop", "cAP ac", "ether2", false)];

    // A power cut: the device was missed for a while, then the router itself was off, then both start again.
    routers(quiet);
    nm.recordLive(token, `s|${R}\np|ether2|0|`);
    nm.deviceChanges(now + 5000);
    older(600_000);
    memory.live.forEach((l) => { l.at -= 600_000; });
    nm.deviceChanges(now + 6000);
    nm.recordLive(token, `s|${R}\np|ether2|0|`);
    check("after a power cut a device gets its three minutes again", nm.deviceChanges(now + 7000).length === 0);
    routers([heard(AP(1), "Shop", "cAP ac", "ether2")]);
    nm.recordLive(token, body);
    nm.deviceChanges(now + 8000);

    // What runs through it, seen from the customers: in on the internet port is a download, out on the others.
    {
      const run = (n: number) => `${body}\nh|${P(1)}|ether2\no|${P(1)}|10.0.0.2|h\na|${P(1)}|V9|10.0.0.2\nb|ether1|${n * 100}|${n * 10}\nb|ether2|${n * 10}|${n * 100}\nu|${P(1)}|${n * 10}|${n * 100}`;
      nm.recordLive(token, run(1000), Date.now() - 30_000);
      nm.recordLive(token, run(2000), Date.now());
      const fm = nm.mapOf({ ...nm.routerList()[0], hardwareModel: "hAP ax S" }), flow = (n: string) => fm.ports.find((p) => p.name === n)?.flow, one = [...fm.ports, ...fm.devices].flatMap((x) => x.people).find((p) => p.mac === P(1))?.flow;
      check("download and upload are the right way round on every port and for a customer", [flow("ether1"), flow("ether2"), one].every((f) => !!f && f.down > f.up * 9 && f.up > 0), [flow("ether1"), flow("ether2"), one]);
      check("make and model are on the map", fm.model === "MikroTik hAP ax S" && nm.mapOf({ ...nm.routerList()[0], hardwareModel: "Unknown" }).model === "MikroTik", fm.model);
      nm.recordLive(token, body);
    }

    // A laptop that announces itself, signed in and later gone.
    const laptop = heard(P(1), "LAPTOP", "", "ether2");
    routers([heard(AP(1), "Shop", "cAP ac", "ether2"), laptop]);
    nm.recordLive(token, `${body}\nh|${P(1)}|ether2\no|${P(1)}|10.0.0.2|h\na|${P(1)}|Kofi's code #1|10.0.0.2`);
    nm.deviceChanges(now + 9000);
    const inMap = nm.mapOf(nm.routerList()[0], now + 9000);
    check("a voucher with a space and signs in it is a signed-in person", inMap.online === 1 && inMap.devices.every((d) => d.mac !== P(1)), inMap);
    routers([heard(AP(1), "Shop", "cAP ac", "ether2"), { ...laptop, online: false }]);
    nm.recordLive(token, body);
    nm.deviceChanges(now + 10_000);
    older(600_000);
    const gone = nm.deviceChanges(now + 11_000);
    check("a customer's laptop that leaves is not a device that went off", gone.length === 0 && nm.mapOf(nm.routerList()[0], now + 11_000).devices.every((d) => d.mac !== P(1)), gone);

    // An access point known only from its own report goes silent.
    nm.recordDevice(token, `i|Garden\nm|wAP ac\ns|${AP(9)}\ns|${AP(10)}\nh|${R}|ether1`);
    nm.deviceChanges(now + 12_000);
    const garden = () => nm.mapOf(nm.routerList()[0], now + 13_000).devices.filter((d) => d.name === "Garden");
    const wasOn = garden()[0]?.state;
    memory.devices.forEach((of) => of.forEach((r) => { r.at -= 120_000; }));
    nm.deviceChanges(now + 13_000);
    older(600_000);
    const off = nm.deviceChanges(now + 14_000);
    check("an access point that stops reporting turns red instead of vanishing", wasOn === "on" && garden().length === 1 && garden()[0].state === "off" && off.length === 1 && off[0].off && off[0].name === "Garden", [wasOn, garden(), off]);
    memory.devices.clear();
    check("and stays there after a restart", garden().length === 1 && garden()[0].state === "off" && !!garden()[0].lastSeenAt, garden());
    check("the access point key leads to its router only", nm.routerForDeviceKey(nm.deviceKey(token))?.token === token && nm.routerForDeviceKey("0".repeat(40)) === null);
  });

  // A Ruijie gateway: it only tells who signs in, by RADIUS, and on which access point.
  const g = s.createTenant({ name: "rg", ownerAccountId: "o2" });
  s.withTenant(g.id, () => {
    const token = "tok-rg-12345678";
    s.setState("packages", [{ name: "Day", price: 5, durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, status: "Active" }], "t");
    s.setState("vouchers", ["RGA", "RGB", "RGC", "MKA"].map((code) => ({ code, packageName: "Day", price: 5, status: "Active", ...(code === "RGB" ? { saleType: "Giveaway" } : {}) })), "t");
    s.setState("routers", [
      { ip: "rg1", name: "Ruijie hall", vendor: "Ruijie", provisioningToken: token, serialNumber: "G1QH12345" },
      { ip: "rg2", name: "Ruijie shop", vendor: "Ruijie", provisioningToken: "tok-rg-2", serialNumber: "G1QH99999" },
      { ip: "mk1", name: "Main", provisioningToken: "tok-mk-1" },
    ], "t");
    s.setState("accessPoints", [{ id: "a1", name: "Hall AP", macAddress: AP(1), ipAddress: "", model: "RAP2200", routerIp: "rg1" }, { id: "a2", name: "Roof AP", macAddress: AP(9), ipAddress: "", model: "RAP6260", routerIp: "rg1" }], "t");
  });
  const packet = (user: string, id: string, phone: string, called: string, nas: string, status = 1) => {
    const a = (type: number, v: string | Buffer) => ({ type, value: Buffer.from(v as string) });
    const n = Buffer.alloc(4); n.writeUInt32BE(status);
    return { code: 4, id: 1, auth: Buffer.alloc(16), attrs: [a(1, user), a(44, id), a(40, n), a(31, phone), ...(called ? [a(30, called)] : []), ...(nas ? [a(32, nas)] : [])] };
  };
  const { handleAccounting } = await import("../src/server/radius");
  const { noteGatewayLogin } = await import("../src/server/cloudGateway");
  handleAccounting(packet("RGA", "1", P(1), `${AP(1).replace(/:/g, "-")}:Free WiFi`, "G1QH12345"), "41.1.1.1"); // names itself by serial number
  s.withTenant(g.id, () => noteGatewayLogin("RGB", "rg1")); // the login page knew the gateway, the request does not say
  handleAccounting(packet("RGB", "2", P(2), AP(2), "Ruijie"), "41.1.1.1");
  handleAccounting(packet("RGC", "3", P(3), "", "G1QH12345"), "41.1.1.1");
  handleAccounting(packet("MKA", "4", P(4), "", "Main"), "41.1.1.1"); // a MikroTik behind the same address
  s.withTenant(g.id, () => {
    const of = (ip: string, at = Date.now()) => nm.mapOf(nm.routerList().find((r) => r.ip === ip)!, at);
    let x = of("rg1");
    const d = (id: string) => x.devices.find((q) => q.mac === id)!;
    const users = () => (s.getState("activeUsers")?.value as { voucherUsername: string; routerIp: string }[]).filter((u) => u.routerIp === "rg1").map((u) => u.voucherUsername).sort().join();
    check("ruijie: everyone signed in through it is on its map once", x.byLogins && x.routerOnline && x.online === 3 && counted(x) && users() === "RGA,RGB,RGC", { x, u: users() });
    check("ruijie: each on the access point the gateway named", d(AP(1)).people[0]?.user === "RGA" && d(AP(1)).state === "on" && d(AP(2)).people[0]?.user === "RGB", x.devices);
    check("ruijie: an access point nobody added is found; without a name the person is on the gateway", d(AP(2)).name.startsWith("Access point") && x.ports.find((p) => p.name === "Customers")!.people[0]?.user === "RGC", x);
    check("clients: who paid and who has it free", d(AP(1)).people[0]?.pay === "paid" && d(AP(2)).people[0]?.pay === "free", x);
    check("ruijie: a quiet access point is not called off", d(AP(9)).state === "unknown" && !x.shared.length, d(AP(9)));
    check("ruijie: the other gateway and the MikroTik keep their own", of("rg2").online === 0 && !of("rg2").routerOnline && !of("mk1").byLogins);
    const why = nm.setPlace(nm.routerList()[0], AP(1), { under: AP(9) });
    x = of("rg1");
    check("ruijie: what a device is connected through can be set", !why && d(AP(1)).parent === AP(9) && d(AP(1)).link === "set" && counted(x), { why, x });
    // A MikroTik link behind it reports by itself: it can be known to be off.
    nm.recordDevice("tok-rg-12345678", `i|Mast link\nm|SXTsq 5 ac\ns|${L(5)}\nw|${AP(9)}|wlan1|-60`);
    x = of("rg1");
    check("ruijie: a reporting MikroTik link shows as on, with what is behind it", d(L(5)).state === "on" && d(L(5)).kind === "link" && d(AP(9)).parent === L(5), x.devices);
    nm.deviceChanges(Date.now());
    const mm = (globalThis as unknown as { __hpNetMap: { offSince: Map<string, number>; devices: Map<string, Map<string, { at: number }>> } }).__hpNetMap;
    mm.devices.forEach((v) => v.forEach((r) => { r.at -= 200_000; }));
    const one = nm.deviceChanges(Date.now()).length;
    mm.offSince.forEach((v, k, q) => q.set(k, v - 200_000));
    const two = nm.deviceChanges(Date.now());
    x = of("rg1");
    check("ruijie: that link going silent is off and told once; quiet access points are not", one === 0 && two.length === 1 && two[0].name === "Mast link" && two[0].off && d(L(5)).state === "off", { one, two: two.map((q) => q.name), dev: d(L(5)) });
  });
  handleAccounting(packet("RGA", "1", P(1), AP(1), "G1QH12345", 2), "41.1.1.1");
  s.withTenant(g.id, () => {
    const at = (ms: number) => nm.mapOf(nm.routerList()[0], Date.now() + ms);
    check("ruijie: signing out takes the person off the map", at(0).online === 2 && counted(at(0)));
    check("ruijie: hours without anyone is quiet, everything on it unknown", !at(7_200_000).routerOnline && at(7_200_000).online === 0 && at(7_200_000).devices.every((q) => q.state === "unknown"));
  });

  // IP binding: only this router's own devices, no sweep of ours by the bypass clean-ups, and well-formed RouterOS.
  s.withTenant(t.id, () => {
    const st = s;
    const at = Date.now();
    st.setState("ipBindings", [
      { id: "1", name: "Printer", type: "bypassed", mac: "aa-bb-cc-00-00-01", routerIp: "r1" },
      { id: "2", name: "Cheat", type: "blocked", ip: "10.5.50.9", routerIp: "r1" },
      { id: "3", name: "Elsewhere", type: "bypassed", mac: "AA:BB:CC:00:00:03", routerIp: "r2" },
      { id: "4", name: "Ended", type: "bypassed", mac: "AA:BB:CC:00:00:04", routerIp: "r1", expiresAtMs: at - 1 },
      { id: "5", name: "Bad", type: "bypassed", mac: '"; /system reset', routerIp: "r1" },
      { id: "6", name: "Everyone", type: "bypassed", ip: "0.0.0.0", routerIp: "r1" },
    ], "t");
    const lines = bind.ipBindingLines("r1", at), text = lines.join("\n");
    const balanced = (line: string) => { let d = 0, q = false; for (let i = 0; i < line.length; i += 1) { const c = line[i]; if (q) { if (c === "\\") i += 1; else if (c === '"') q = false; } else if (c === '"') q = true; else if ("{[(".includes(c)) d += 1; else if ("}])".includes(c)) d -= 1; if (d < 0) return false; } return !d && !q; };
    check("ip binding: only this router's valid devices that have not ended", text.includes('"AA:BB:CC:00:00:01";"bypassed";"m"') && text.includes('"10.5.50.9";"blocked";"a"') && !/00:00:03|00:00:04|reset|0\.0\.0\.0/.test(text), text);
    check("ip binding: every line is well-formed", lines.length === 2 && lines.every(balanced), lines);
    check("ip binding: nothing listed takes ours off and adds nothing", bind.ipBindingLines("r9", at).length === 1 && !bind.ipBindingLines("r9", at)[0].includes("binding add"));
    const sweeps = [...wifi.openSystemCaptivePortalLines(), ...wifi.openSystemCaptivePortalLines({ keepFreeWifi: true }), ...wifi.freeWifiApplyLines(false)].filter((l) => l.includes("type=bypassed &&"));
    check("ip binding: the bypass clean-ups leave ours alone", sweeps.length === 3 && sweeps.every((l) => l.includes('!(comment~"^HP:bind ")') && balanced(l)), sweeps);
    st.setState("ipBindings", [], "t");
  });

  // Released to everyone with the update; the switch still has the last word.
  const f = await import("../src/server/features");
  const free = f.featuresFor("nobody").includes("network-map");
  f.setFeatureCheck("network-map", "ports", true);
  const ticked = f.featuresFor("nobody").includes("network-map");
  f.setFeatureReleased("network-map", false, "t");
  check("released to every business, and can be switched off again", free && ticked && !f.featuresFor("nobody").includes("network-map") && !f.featuresFor("nobody").includes("analysis"));
  check("super admin sees every router in one line", nm.platformNetwork().length === 4 && nm.platformNetwork()[0].business === "n", nm.platformNetwork());

  // Alerts to the super admin: one message for everything, at most every ten minutes.
  const sa = await import("../src/server/superAlerts");
  const change = (key: string, off: boolean) => sa.queuePlatformChange({ key, business: "Biz", what: `access point ${key}`, off });
  check("alert words: off and back on, long lists cut short", (() => { const w = sa.alertWords(["a", "b", "c", "d"].map((k) => ({ key: k, business: "Biz", what: k, off: k !== "d" })).concat([{ key: "e", business: "Biz", what: "e", off: true }])); return w.sms === "HotspotPro. OFF: Biz: a; Biz: b; Biz: c and 1 more. Back ON: Biz: d." && w.email.includes("- Biz: e"); })());
  change("x", true); change("x", false);
  check("off and back on before sending: nothing is sent", !(await sa.sendPlatformAlerts(now)));
  const st = await import("../src/server/store");
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => { calls.push(String(init?.body ?? "")); return new Response("{}"); }) as typeof fetch;
  process.env.RESEND_API_KEY = "test"; process.env.HOTSPOTPRO_MAIL_FROM = "a@x.test";
  st.saveAccount({ id: "boss", email: "boss@x.test", passwordHash: "x", role: "superadmin", tenantId: t.id, createdAt: new Date(now).toISOString() });
  const hasSuper = st.listAccounts().some((a) => a.role === "superadmin");
  change("y", true); change("z", true);
  const first = await sa.sendPlatformAlerts(now);
  change("w", true);
  const soon = await sa.sendPlatformAlerts(now + 60_000), later = await sa.sendPlatformAlerts(now + 601_000);
  check("two changes in one email, the next only after ten minutes", hasSuper && first && !soon && later && calls.length === 2 && calls[0].includes("access point y") && calls[0].includes("access point z") && calls[1].includes("access point w"), { hasSuper, first, soon, later, calls });
  // The mail company refuses: kept and tried again, but not for ever.
  let refuse = 0;
  const good = globalThis.fetch;
  globalThis.fetch = (async () => { refuse += 1; return new Response("{}", { status: 500 }); }) as typeof fetch;
  change("lost", true);
  const no = await sa.sendPlatformAlerts(now + 1_300_000);
  globalThis.fetch = good;
  const again = await sa.sendPlatformAlerts(now + 1_901_000);
  check("a message that was refused is sent again ten minutes later", !no && again && calls.length === 3 && calls[2].includes("access point lost"), { no, again, calls });
  globalThis.fetch = (async () => { refuse += 1; return new Response("{}", { status: 500 }); }) as typeof fetch;
  refuse = 0;
  change("never", true);
  for (let i = 1; i < 8; i += 1) await sa.sendPlatformAlerts(now + 1_901_000 + i * 601_000);
  check("it gives up after three tries", refuse === 3, refuse);
  globalThis.fetch = good;
  st.setPlatformSettings({ deviceAlerts: { sms: false, email: false } });
  change("v", true);
  check("switched off: nothing is sent", !(await sa.sendPlatformAlerts(now + 9_000_000)) && calls.length === 3);
  globalThis.fetch = realFetch;

  // Equipment that never announces itself is recognised by its maker.
  {
    const { equipmentOf } = await import("../src/server/deviceMakers");
    const C1 = "80:AF:CA:00:00:10", C2 = "80:AF:CA:00:00:11", T1 = "50:C7:BF:00:00:01", U1 = "50:C7:BF:00:00:99";
    check("makers: Cudy by MAC, EAP by name, not a phone, a TP-Link stick in a PC or a plug", equipmentOf(C1)?.brand === "Cudy" && equipmentOf(T1, "EAP225-AC")?.sure === true && equipmentOf(T1)?.sure === false && !equipmentOf(T1, "Kwame-PC") && !equipmentOf(T1, "HS110") && !equipmentOf("CC:00:00:00:00:01", "Ama-phone") && !equipmentOf("DA:A1:19:00:00:01"));
    const rep = (hosts: [string, string][], people: [string, string, string][] = [], leases: [string, string][] = [], ports = "ether1 ether2 ether3") => {
      const t = live(ports, hosts, people);
      for (const [x, host] of leases) t.leases.set(x, { mac: x, ip: "10.5.50.40", option82: "", host });
      return t;
    };
    let q = build({ live: rep([[C1, "ether2"], [C2, "ether2"]], many(1, 5, "ether2", "A"), [[C1, ""]]) });
    check("a Cudy just appears, once, with its 5 customers", q.devices.length === 1 && dev(q, C1).found && dev(q, C1).brand === "Cudy" && dev(q, C1).state === "on" && dev(q, C1).port === "ether2" && dev(q, C1).total === 5 && q.waiting === 0 && counted(q), q.devices);
    q = build({ live: rep([[C1, "ether2"], ["80:AF:CA:00:00:30", "ether3"]], many(1, 2, "ether3", "B")) });
    check("two of them on two ports are two devices", q.devices.length === 2 && dev(q, "80:AF:CA:00:00:30").total === 2);
    q = build({ live: rep([[C1, "ether1"]]) });
    check("what is on the internet port is left out", q.devices.length === 0);
    q = build({ live: rep([], [[U1, "ether2", "V1"]]) });
    check("a signed-in customer with a TP-Link stick stays a customer", q.devices.length === 0 && q.online === 1);
    q = build({ live: rep([[AP(1), "ether2"], [T1, "ether2"]], many(1, 4, "ether2", "A")), neighbors: [heard(AP(1), "Shop", "cAP ac", "ether2")] });
    check("a nameless TP-Link next to a real access point does not share its customers", dev(q, AP(1)).total === 4 && dev(q, T1).kind === "other" && !q.shared.length, q.devices);
    q = build({ live: rep([[C1, "ether2"]]), places: { [C1]: { ignore: true } } });
    check("taken off the map: it stays off", q.devices.length === 0);
    q = build({ live: rep([[C1, "ether2"]]), loginPort: "Customers" });
    check("only a MikroTik's own report is used for this", !q.devices.some((d) => d.found));

    // Remembered after ten minutes, so it turns red when it is unplugged instead of vanishing.
    const st = await import("../src/server/store");
    const ctl = await import("../src/server/control");
    const quietShop = st.createTenant({ name: "Quiet shop" } as never);
    const sw = await import("../src/server/features");
    check("starts hidden, like TP-Link and Cudy", !sw.featuresFor(quietShop.id).includes("found-aps") && !sw.featuresFor(quietShop.id).includes("tplink-cudy"));
    st.withTenant(quietShop.id, () => {
      const before = st.getState("routers")?.value;
      const tok = "tok-quiet-1234567890";
      st.setState("routers", [{ ip: "rq", name: "Quiet", provisioningToken: tok, status: "Online", ports: ["ether1", "ether2", "ether3"], wanInterface: "ether1" }], "server");
      const real = Date.now;
      const start = real() - 45 * 60_000; // check-ins are stamped with the real clock
      const report = (on: boolean, at: number) => { Date.now = () => at; st.recordBeat(tok); nm.recordLive(tok, [`s|${R}`, "p|ether1|1|", "p|ether2|1|", "p|ether3|1|", ...(on ? [`h|${C1}|ether2`, `l|${C1}|10.5.50.40|||`] : [])].join("\n")); return nm.deviceChanges(at); };
      const now2 = (at: number) => nm.mapOf(nm.routerList()[0], at);
      report(true, start);
      check("switched off: nothing is found by its maker, nothing can skip the login", now2(start).devices.length === 0 && !now2(start).canAllow && nm.setPlace(nm.routerList()[0], C1, { allow: true }) !== null);
      sw.setFeatureTenants("found-aps", [quietShop.id]);
      check("on the map from the first report", now2(start).devices.length === 1);
      report(false, start + 60_000);
      check("someone passing by is not remembered", now2(start + 60_000).devices.length === 0);
      let t = start + 600_000;
      for (let i = 0; i <= 11; i += 1, t += 60_000) report(true, t);
      const gone: string[] = [];
      for (let i = 0; i <= 4; i += 1, t += 60_000) for (const c of report(false, t)) gone.push(`${c.name}:${c.off}`);
      const off = now2(t - 60_000).devices[0];
      check("unplugged: red on the map, and told once", off?.state === "off" && off.brand === "Cudy" && gone.length === 1 && gone[0].endsWith(":true"), { off, gone });
      const back = report(true, t);
      check("plugged back in: on again", now2(t).devices[0]?.state === "on" && back.length === 1 && !back[0].off, back);
      const row = nm.routerList()[0];
      check("nothing skips the login page until you say so", ctl.accessPointLines(row as never).join("").includes("ip-binding remove") && !ctl.accessPointLines(row as never).join("").includes("ip-binding add"));
      check("let through: only that device", nm.setPlace(row, C1, { allow: true }) === null && now2(t).devices[0].allowed && ctl.accessPointLines(row as never).filter((l) => l.includes("ip-binding add")).length === 1 && ctl.accessPointLines(row as never).join("").includes(`mac-address=${C1} type=bypassed`) && !ctl.accessPointLines(row as never).join("").includes("host-name~"));
      sw.setFeatureTenants("found-aps", []);
      check("switched off again: off the map, and it has to log in", now2(t).devices.length === 0 && nm.allowedMacs("rq").length === 0);
      sw.setFeatureTenants("found-aps", [quietShop.id]);
      check("and on again: as you left it", now2(t).devices[0]?.allowed === true && nm.allowedMacs("rq").length === 1);
      check("not on the map: cannot be let through", nm.setPlace(row, P(1), { allow: true }) !== null);
      check("not mine: gone, and no longer let through", nm.setPlace(row, C1, { ignore: true }) === null && now2(t).devices.length === 0 && nm.allowedMacs("rq").length === 0);
      report(true, t + 60_000);
      check("and it stays gone", now2(t + 60_000).devices.length === 0);
      Date.now = real;
      st.setState("routers", before ?? [], "server");
    });
  }

  // A router that stops checking in turns Offline by itself (agents only read the saved status), without a save every minute.
  {
    const { checkRouterAlerts } = await import("../src/server/alerts");
    const id = st.listTenants()[0].id;
    const real = Date.now;
    const row = () => st.withTenant(id, () => (st.getState("routers")!.value as { status: string }[])[0]);
    const saved = () => st.withTenant(id, () => st.getState("routers")!.updatedAt);
    const before = st.withTenant(id, () => st.getState("routers")?.value);
    st.withTenant(id, () => {
      st.setState("routers", [{ ip: "10.88.0.1", name: "Quiet", status: "Online", health: "ok", provisioningStatus: "Provisioned", provisioningToken: "tok-quiet-12345678" }], "server");
      st.recordBeat("tok-quiet-12345678");
    });
    await checkRouterAlerts();
    check("a router in contact stays Online", row().status === "Online");
    Date.now = () => real() + 120_000;
    await checkRouterAlerts();
    check("a silent router turns Offline with nobody looking", row().status === "Offline", JSON.stringify(row()));
    const at = saved();
    Date.now = () => real() + 400_000;
    await new Promise((r) => setTimeout(r, 20));
    st.withTenant(id, () => st.setState("routerAlertState", { "tok-quiet-12345678": "offline" }, "server"));
    await checkRouterAlerts();
    check("and is not saved again while it stays off", saved() === at);
    Date.now = real;
    st.withTenant(id, () => st.recordBeat("tok-quiet-12345678"));
    await checkRouterAlerts();
    check("back in contact, it is Online again", row().status === "Online");
    st.withTenant(id, () => st.setState("routers", before ?? [], "server"));
  }

  // The router commands: quotes and brackets close, and nothing but the report is written.
  const balanced = (line: string): boolean => {
    let q = false, d = 0;
    const inner: string[] = []; let cur = "";
    for (let i = 0; i < line.length; i += 1) {
      const c = line[i];
      if (q) { if (c === "\\") { const n = line[++i]; cur += n === "n" ? "\n" : n; } else if (c === '"') { q = false; inner.push(cur); cur = ""; } else cur += c; }
      else if (c === '"') q = true; else if ("{[(".includes(c)) d += 1; else if ("}])".includes(c)) d -= 1;
      if (d < 0) return false;
    }
    return !q && d === 0 && inner.filter((x) => x.includes("{")).every(balanced);
  };
  for (const [name, text] of [["router", networkMapLines("https://x.test", "tok-map-12345678", true).join("\n")], ["access point", deviceScript("https://x.test", "a".repeat(40))]] as const) {
    check(`${name} command is well formed`, text.split("\n").filter((l) => !l.startsWith("#")).every(balanced), text);
  }
  // Internet lines (Multi-WAN).
  const isp = (n: number) => ({ interface: `ether${n}`, label: `ISP ${n}`, connectionType: "DHCP" });
  const told = (...st: string[]) => st.map((state, i) => ({ port: `ether${i + 1}`, state, since: iso(60_000), ...(state === "up" || i === 0 ? { worked: true } : {}) }));
  const lines = (mode: string, n: number, ...st: string[]) => nm.mapLines({ multiWanMode: mode, ispLinks: [1, 2, 3].slice(0, n).map(isp), lineStates: told(...st), lineStatesAt: iso() }, true, null, now);
  const say = (x: ReturnType<typeof lines>) => x.lines.map((l) => `${l.state}/${l.use}`).join(" ");
  check("two and three lines are all on the map, sharing", say(lines("Load Balancing + Failover", 2, "up", "up")) === "up/share up/share" && say(lines("Load Balancing", 3, "up", "up", "up")) === "up/share up/share up/share");
  check("when a shared line dies the other carries everyone", say(lines("Load Balancing + Failover", 2, "dead", "up")) === "dead/null up/main");
  check("failover: the first is in use, the next waits, and takes over", say(lines("Failover", 3, "up", "up", "up")) === "up/main up/standby up/standby" && say(lines("Failover", 3, "cable", "up", "up")) === "cable/null up/main up/standby");
  check("a port that never had internet is unused, not a fault", say(lines("Load Balancing + Failover", 2, "up", "cable")) === "up/main unused/null");
  check("one line stays one line", lines("Single WAN", 3, "up").lines.length === 1 && lines("Single WAN", 3, "up").mode === "Single WAN");
  const old = { multiWanMode: "Failover", ispLinks: [isp(1), isp(2)], lineStates: told("up", "up"), lineStatesAt: iso(3_600_000) };
  check("an old report or a router that is off says nothing", say(nm.mapLines(old, true, null, now)) === "null/null null/null" && say(nm.mapLines({ ...old, lineStatesAt: iso() }, false, null, now)) === "null/null null/null");
  check("a pulled cable shows from the port report at once", say(nm.mapLines({ ...old, lineStatesAt: iso() }, true, nm.parseLive([`s|${R}`, "p|ether1|0|", "p|ether2|1|"].join("\n"), now), now)) === "cable/null up/main");
  // Only lines that are really there are drawn.
  const here = (row: Record<string, unknown>, live: ReturnType<typeof nm.parseLive> | null = null, online = true) => { const m = nm.mapLines({ multiWanMode: "Load Balancing + Failover", ispLinks: [isp(1), isp(2)], lineStatesAt: iso(), ...row }, online, live, now); return `${m.lines.filter((l) => l.here).map((l) => l.port).join()}|${m.mode}`; };
  const both = "ether1,ether2|Load Balancing + Failover";
  const ports = (a: 0 | 1, b: 0 | 1, more: string[] = []) => nm.parseLive([`s|${R}`, `p|ether1|${a}|1Gbps`, `p|ether2|${b}|`, ...more].join("\n"), now);
  check("a second line that is only in the settings is not drawn", here({ lineStates: told("up", "cable") }) === "ether1|Single WAN" && here({ lineStates: told("up", "cable") }, ports(1, 0)) === "ether1|Single WAN");
  check("nor when the router is off or its line report is old", here({ lineStates: told("up", "cable"), lineStatesAt: iso(3_600_000) }) === "ether1|Single WAN" && here({ lineStates: told("up", "cable") }, null, false) === "ether1|Single WAN");
  check("it is drawn as soon as a cable is in", here({ lineStates: told("up", "cable") }, ports(1, 1)) === both && here({ lineStates: told("up", "address") }) === both);
  check("a line that worked and lost its cable stays, for a week", here({ lineStates: told("up", "up") }, ports(1, 0)) === both && here({ lineStates: [told("up")[0], { port: "ether2", state: "cable", since: iso(8 * 86_400_000), worked: true }] }) === "ether1|Single WAN");
  check("with nothing known the first stands for the internet", here({}) === "ether1|Single WAN" && here({ lineStates: [{ port: "ether1", state: "cable", since: iso() }] }, ports(0, 0)) === "ether1|Single WAN");
  const nets = ports(1, 1, ["n|ether1|192.168.1.7/24", "g|ether1|192.168.1.1%ether1", "n|hotspotpro-bridge|10.5.50.1/24", "n|ether2|<b>", "n|bad"]);
  const withIp = nm.mapLines({ multiWanMode: "Single WAN", ispLinks: [isp(1)], lineStates: told("up"), lineStatesAt: iso(), wanAddress: "9.9.9.9" }, true, nets, now).lines[0];
  check("the address of a line and of the box before it", withIp.ip === "192.168.1.7" && withIp.gateway === "192.168.1.1" && nets.nets!.size === 2, [...nets.nets!]);
  check("until then, the address of the check-in, only while it works", nm.mapLines({ multiWanMode: "Single WAN", ispLinks: [isp(1)], lineStates: told("up"), lineStatesAt: iso(), wanAddress: "9.9.9.9" }, true, null, now).lines[0].ip === "9.9.9.9" && nm.mapLines({ multiWanMode: "Single WAN", ispLinks: [isp(1)], wanAddress: "9.9.9.9" }, true, null, now).lines[0].ip === "");
  // Data on the move: two reports half a minute apart give the speed.
  {
    const t0 = now - 40_000, count = (eth1: string, wifi1: string, phone: string) => [`s|${R}`, "p|ether1|1|1Gbps", "p|ether2|1|1Gbps", `b|ether1|${eth1}`, `b|wifi1|${wifi1}`, `u|${P(1)}|${phone}`, "b|ether2|x|1", "b|<i>|1|1"].join("\n");
    const a = nm.parseLive(count("1000|500", "0|0", "10|20"), t0), b = nm.parseLive(count("37501000|3750500", "375|37500", "3760|37520"), t0 + 30_000);
    nm.measureSpeed(a, undefined);
    nm.measureSpeed(b, a);
    check("speed of a port and of a customer", !a.speed && b.speed!.ports.get("ether1")!.in === 10_000_000 && b.speed!.ports.get("ether1")!.out === 1_000_000 && b.speed!.people.get(P(1))!.out === 10_000 && !b.speed!.ports.has("ether2"), [...(b.speed?.ports ?? [])]);
    const twice = nm.parseLive(count("37501000|3750500", "375|37500", "3760|37520"), t0 + 31_000);
    nm.measureSpeed(twice, b);
    check("a report sent twice does not say the data stopped", twice.speed === b.speed && twice.countedAt === b.at);
    const fresh = nm.parseLive(count("10|10", "500|40000", "3760|37520"), t0 + 60_000);
    nm.measureSpeed(fresh, b);
    check("after a restart it waits for the next report; standing still is zero", !fresh.speed!.ports.has("ether1") && fresh.speed!.people.get(P(1))!.in === 0 && fresh.speed!.ports.has("wifi1"), [...fresh.speed!.ports]);
    const late = nm.parseLive(count("99999999|99999999", "0|0", "0|0"), t0 + 30_000 + 10 * 60_000);
    nm.measureSpeed(late, b);
    check("no speed from a report of ten minutes ago", !late.speed);
    const sent = networkMapLines("https://x.test", "tok-map-12345678", true).join("");
    check("the router counts ports and customers last", sent.indexOf("rx-byte") > sent.indexOf("dhcp-server lease") && sent.indexOf("bytes-out") < sent.indexOf("/map"));
  }
  check("switched off where the map is not used", networkMapLines("https://x.test", "t", false).join("").includes("scheduler remove"));
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
