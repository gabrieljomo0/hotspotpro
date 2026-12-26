// Wi-Fi signal over time and rough distance (wifiSignal.ts), from the router's report to what the pages show.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-signal-"));
process.env.HOTSPOTPRO_DATA_DIR = dir;
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };

(async () => {
  const ws = await import("../src/server/wifiSignal");
  const nm = await import("../src/server/networkMap");
  const store = await import("../src/server/store");
  const { networkMapLines } = await import("../src/server/networkMapScripts");
  const M = (n: number) => `CC:00:00:00:00:0${n}`, R = "00:00:00:00:00:01", IP = "10.7.0.1", TOKEN = "tok-signal-12345678", MIN = 60_000;
  const a = store.createTenant({ name: "A", ownerAccountId: "o" }).id, b = store.createTenant({ name: "B", ownerAccountId: "p" }).id;
  const inA = <T,>(fn: () => T) => store.withTenant(a, fn);

  // Distance
  const at = (s: number, band: "" | "2" | "5" = "2") => ws.distanceOf(s, band);
  check("weaker is always farther, and the range holds the estimate", [-40, -50, -60, -70, -80, -90].every((s, i, all) => { const d = at(s); return d.from <= d.about && d.about <= d.to && (i === 0 || d.about > at(all[i - 1]).about); }));
  check("ordinary distances: -65 is about 10 m, -80 is far", at(-65).about === 10 && ws.zoneOf(at(-65).about) === "near" && ws.zoneOf(at(-80).about) === "far", [at(-65), at(-80)]);
  check("the same signal on 5 GHz means nearer", at(-70, "5").about < at(-70, "2").about);
  check("very close is never 0 m", at(-10).about === 1 && at(-10).from === 1);
  check("strong, good, fair, weak", [-50, -65, -72, -85].map(ws.strengthOf).join() === "strong,good,fair,weak");
  check("band as RouterOS writes it", ws.bandOf("2ghz-ax") === "2" && ws.bandOf("5ghz-ac") === "5" && ws.bandOf("") === "" && ws.bandOf(undefined) === "");
  check("the router sends the band with the signal", networkMapLines("https://x.y", TOKEN, true).join("\n").includes("band"));

  // From the router's own report
  inA(() => store.setState("routers", [{ ip: IP, name: "Shop", provisioningToken: TOKEN }], "t"));
  const report = (w: string[]) => [`s|${R}`, "p|ether1|1|1Gbps", "r|1", ...w, `h|${M(1)}|wifi1`, ...[1, 2, 3].map((n) => `o|${M(n)}|10.5.50.${n}|hs1`), `a|${M(1)}|V1|10.5.50.1`, `a|${M(3)}|V3|10.5.50.3`].join("\n");
  inA(() => nm.recordLive(TOKEN, report([`w|${M(1)}|wifi1|-55|2ghz-ax`, `w|${M(2)}|wifi1|-60|2ghz-ax`])));
  let v = await ws.signalOfVoucher(a, "V1", Date.now() - 3_600_000);
  check("a signed-in phone is written down, with where it is now", v.length === 1 && v[0].mac === M(1) && v[0].now?.signal === -55 && v[0].points.length === 1 && v[0].now.router === IP, v);
  check("capital letters in the code do not matter", (await ws.signalOfVoucher(a, "v1", Date.now() - 3_600_000)).length === 1);
  check("a phone that is not signed in is not", (await ws.signalOfRouter(a, IP, Date.now() - 3_600_000)).phones === 1);
  inA(() => nm.recordDevice(TOKEN, `i|Garden AP\nm|wAP ac\ns|AA:00:00:00:00:01\nw|${M(3)}|wlan1|-78dBm@6Mbps`));
  v = await ws.signalOfVoucher(a, "V3", Date.now() - 3_600_000);
  check("an access point's phone is matched to its voucher, and names the access point", v[0]?.now?.ap === "Garden AP" && v[0].now.signal === -78, v);
  check("the page knows the router can tell", inA(() => nm.wifiHeardAt(IP)).ownWifi && inA(() => nm.wifiHeardAt(IP)).accessPoints === 1);
  check("another business sees nothing", (await ws.signalOfVoucher(b, "V1", 0)).length === 0 && (await ws.signalOfRouter(b, IP, 0)).phones === 0);
  ws.resetSignalsForTests();

  // Over time
  const t0 = Date.UTC(2026, 11, 24, 23, 40), now = t0 + 60 * MIN;
  const note = (tenant: string, user: string, n: number, s: number, t: number, ap = "") => store.withTenant(tenant, () => ws.noteSignals(IP, ap, [{ mac: M(n), user, signal: s, band: "2" }], t));
  for (let i = 0; i < 120; i += 1) note(a, "V1", 1, i < 60 ? -50 : -80, t0 + i * 30_000);
  note(a, "V1", 1, 0, now);
  v = await ws.signalOfVoucher(a, "V1", t0, now);
  const p = v[0].points;
  check("a line over midnight: 12 points, in order, strong then weak", p.length === 12 && p.every((x, i) => i === 0 || x.t > p[i - 1].t) && p[0].avg === -50 && p[11].avg === -80 && v[0].avg === -65 && v[0].best === -50 && v[0].worst === -80, p);
  check("a radio that has not measured (0) is left out", p.every((x) => x.avg < 0));
  note(a, "V1", 1, -60, t0 + 1000, "Garden AP");
  check("heard by two at once: the stronger one counts", (await ws.signalOfVoucher(a, "V1", t0, now))[0].points[0].ap === "");
  check("older than asked for is left out", (await ws.signalOfVoucher(a, "V1", t0 + 40 * MIN, now))[0].points.length <= 5);

  // Kept through a restart, added up, not doubled
  await ws.flushSignals(now);
  check("one small file a day for a business", fs.readdirSync(path.join(dir, "signal")).sort().join() === `signal-2026-12-24-${a}.json,signal-2026-12-25-${a}.json`, fs.readdirSync(path.join(dir, "signal")));
  ws.resetSignalsForTests();
  check("read back after a restart", (await ws.signalOfVoucher(a, "V1", t0, now))[0]?.points.length === 12);
  note(a, "V1", 1, -80, now - 30_000);
  let r = await ws.signalOfRouter(a, IP, t0, now);
  check("before the next save, old and new are both there", r.phones === 1 && r.line.length > 0 && (await ws.signalOfVoucher(a, "V1", t0, now))[0].points.length === 12, r);
  await ws.flushSignals(now);
  await ws.flushSignals(now);
  v = await ws.signalOfVoucher(a, "V1", t0, now);
  check("saving again does not count anything twice", v[0].avg === -65.1 && v[0].points.length === 12, v[0]);

  // Everyone on the router
  for (let i = 0; i < 10; i += 1) { note(a, "NEAR", 4, -45, now - i * MIN); note(a, "FAR", 5, -82, now - i * MIN); note(a, "MID", 6, -72, now - i * MIN); }
  r = await ws.signalOfRouter(a, IP, now - 60 * MIN, now);
  check("near, middle and far are counted by phone", r.phones === 4 && r.zones.near >= 1 && r.zones.middle >= 1 && r.zones.far >= 1 && r.zones.near + r.zones.middle + r.zones.far === 4, r.zones);
  check("weakest first, each with its distance", r.devices[0].user === "FAR" && r.devices[3].user === "NEAR" && r.devices[0].distance.about > r.devices[3].distance.about, r.devices);
  check("another router has none of them", (await ws.signalOfRouter(a, "10.7.0.2", now - 60 * MIN, now)).phones === 0);

  // Lost connections
  const air = (t: number, macs: [number, string][], ap = "") => store.withTenant(a, () => { ws.noteOnAir(IP, ap, macs.map(([n, user]) => ({ mac: M(n), user, signal: -70 })), t); ws.noteSignals(IP, ap, macs.filter(([, u]) => u).map(([n, user]) => ({ mac: M(n), user, signal: -70, band: "2" as const })), t); });
  const T = now + 5 * MIN, sec = 1000;
  air(T, [[7, "D1"], [8, "D2"], [9, "D3"]]);
  air(T + 30 * sec, [[8, "D2"], [9, "D3"]]);
  air(T + 60 * sec, [[7, ""], [8, "D2"]]);           // D1 is back, not yet signed in
  air(T + 60 * sec, [], "Garden AP");
  air(T + 90 * sec, [[7, "D1"], [8, "D2"]]);
  air(T + 90 * sec, [[9, "D3"]], "Garden AP");        // D3 was on neither for a while
  const dropsOf = async (u: string) => (await ws.signalOfVoucher(a, u, t0, T + 30 * MIN))[0].drops;
  const d1 = await dropsOf("D1");
  check("gone for one report and back: one lost connection, how long and how strong before", d1.length === 1 && d1[0].seconds === 60 && d1[0].signal === -70 && d1[0].t === T, d1);
  check("always there: none", (await dropsOf("D2")).length === 0);
  check("off one and on another later: counted", (await dropsOf("D3")).length === 1);
  air(T + 120 * sec, [[7, "D1"], [9, "D3"]]);
  air(T + 125 * sec, [[8, "D2"]], "Garden AP");
  check("only moved to another access point: not a lost connection", (await dropsOf("D2")).length === 0, await dropsOf("D2"));
  air(T + 10 * MIN, [[7, "D1"]]);
  check("a late report counts for nobody", (await dropsOf("D1")).length === 1);
  air(T + 11 * MIN, []); air(T + 25 * MIN, [[7, "D1"]]);
  check("away for longer is leaving", (await dropsOf("D1")).length === 1);
  const group = await ws.signalOfVouchers(a, ["d1", "D2", "NOBODY"], t0, T + 30 * MIN);
  check("a batch: only its own vouchers, with their lost connections", group.phones === 2 && group.drops === 1 && group.dropped === 1 && group.devices.every((d) => ["D1", "D2"].includes(d.user)), group);
  check("each access point with its phones, near and far", group.places.reduce((n, p) => n + p.phones, 0) === 2 && group.places.every((p) => p.zones.near + p.zones.middle + p.zones.far === p.phones), group.places);
  check("how much of the time it was near", (await ws.signalOfVoucher(a, "D1", t0, T + 30 * MIN))[0].zones.middle > 0);
  await ws.flushSignals(T + 30 * MIN); await ws.flushSignals(T + 30 * MIN);
  ws.resetSignalsForTests();
  check("lost connections are kept through a restart, once", (await dropsOf("D1")).length === 1);

  // Old ones go; one business can be cleared
  fs.writeFileSync(path.join(dir, "signal", `signal-2026-10-01-${a}.json`), '{"v":{}}');
  note(b, "B1", 7, -50, now);
  await ws.flushSignals(now + 86_400_000);
  check("older than 30 days is deleted", !fs.existsSync(path.join(dir, "signal", `signal-2026-10-01-${a}.json`)));
  await ws.forgetSignals(a);
  check("clearing one business leaves the other", (await ws.signalOfVoucher(a, "V1", t0, now)).length === 0 && (await ws.signalOfVoucher(b, "B1", t0, now)).length === 1);
  ws.resetSignalsForTests();

  // The online database (a stand-in for it), including when it cannot be read
  const rows = new Map<string, unknown>();
  let down = false;
  const seen: string[] = [];
  const srv = http.createServer((q, s) => {
    const url = new URL(q.url!, "http://x");
    seen.push(`${q.method} ${url.search}`);
    let body = "";
    q.on("data", (c) => (body += c)).on("end", () => {
      if (down) { s.writeHead(503).end(); return; }
      if (q.method === "POST") { const j = JSON.parse(body); rows.set(j.id, j.body); s.writeHead(201).end(); return; }
      if (q.method === "DELETE") { s.writeHead(204).end(); return; }
      const id = url.searchParams.get("id") ?? "", sel = url.searchParams.get("select") ?? "";
      const ids = id.startsWith("eq.") ? [id.slice(3)] : [...id.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      const key = /p:body->v->(\w+)/.exec(sel)?.[1];
      s.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(ids.filter((i) => rows.has(i)).map((i) => { const doc = rows.get(i) as { v: Record<string, unknown> }; return key ? { id: i, p: doc.v[key] ?? null } : { id: i, body: doc }; })));
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  process.env.SUPABASE_URL = `https://127.0.0.1:${(srv.address() as { port: number }).port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-not-a-real-key-000";
  const real = globalThis.fetch;
  globalThis.fetch = ((u: string, i?: RequestInit) => real(String(u).replace("https://127", "http://127"), i)) as typeof fetch;
  const quiet = console.error; console.error = () => {};
  note(a, "V1", 1, -50, now);
  await ws.flushSignals(now);
  ws.resetSignalsForTests();
  note(a, "V1", 1, -70, now + 6 * MIN);
  down = true;
  await ws.flushSignals(now + 6 * MIN);
  check("cannot be read: what was saved is not written over", JSON.stringify(rows.get(`signal-2026-12-25-${a}`)).includes("-50"));
  down = false;
  await ws.flushSignals(now + 6 * MIN);
  const saved = JSON.stringify(rows.get(`signal-2026-12-25-${a}`));
  check("back again: both parts are saved", saved.includes("-50") && saved.includes("-70"), saved);
  ws.resetSignalsForTests();
  seen.length = 0;
  v = await ws.signalOfVoucher(a, "V1", now - 60 * MIN, now + 7 * MIN);
  check("one voucher is read without the rest, and without its code in the address", v[0]?.points.length === 2 && seen.length === 1 && seen[0].includes("body-") && !seen[0].includes("V1"), seen);
  console.error = quiet;
  srv.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
