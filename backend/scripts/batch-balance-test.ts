// Whole batches: given, used, lost, left (batchBalance.ts), and which access point a phone was on, of any make (connectedTo.ts).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-batch-"));
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };

(async () => {
  const store = await import("../src/server/store");
  const { batchBalances, allVouchers } = await import("../src/server/batchBalance");
  const { connectedTo, visitsOf } = await import("../src/server/connectedTo");
  const { signalIn } = await import("../src/server/radius");
  const ws = await import("../src/server/wifiSignal");
  const nm = await import("../src/server/networkMap");
  const H = 3_600_000, GB = 1e9, now = Date.now(), iso = (t: number) => new Date(t).toISOString();
  const t = store.createTenant({ name: "A", ownerAccountId: "o" }).id;
  const inT = <T,>(fn: () => T) => store.withTenant(t, fn);
  const AP = "AA:BB:CC:00:00:01", PHONE = "CC:00:00:00:00:01", PHONE2 = "CC:00:00:00:00:02";
  inT(() => {
    store.setState("packages", [
      { name: "Day 5GB", durationValue: 1, durationUnit: "Days", fupValue: 5, fupUnit: "GB", price: "5" },
      { name: "Day", durationValue: 1, durationUnit: "Days", price: "3", limitBy: "days" },
      { name: "10GB", durationValue: 1, durationUnit: "Days", fupValue: 10, fupUnit: "GB", price: "9", limitBy: "data" },
    ], "t");
    store.setState("routers", [{ ip: "10.0.0.1", name: "Shop" }, { ip: "10.0.0.2", name: "Ruijie" }], "t");
    store.setState("accessPoints", [{ id: "x", name: "Garden", macAddress: AP, routerIp: "10.0.0.2" }], "t");
    store.setState("vouchers", [
      { code: "NEW1", batchId: "b1", packageName: "Day 5GB", status: "Available" },
      { code: "RUN1", batchId: "b1", packageName: "Day 5GB", status: "Active", activatedAtMs: now - 10 * H, expiresAtMs: now + 14 * H, bytesUsed: 2 * GB, boundMac: PHONE },
      { code: "END1", batchId: "b1", packageName: "Day 5GB", status: "Expired", activatedAtMs: now - 40 * H, expiresAtMs: now - 16 * H, bytesUsed: 1 * GB },
      { code: "GONE", batchId: "b1", packageName: "Deleted", status: "Available" },
      { code: "DAY1", batchId: "b2", packageName: "Day", status: "Available" },
      { code: "GB1", batchId: "b3", packageName: "10GB", status: "Active", activatedAtMs: now - H, bytesUsed: 12 * GB },
      { code: "OLD1", batchId: "b4", packageName: "Day", status: "Active", activatedAtMs: now - 6 * H, expiresAtMs: now + 18 * H },
    ], "t");
    const session = (o: object) => store.saveSession({ bytesIn: 0, bytesOut: 0, seconds: 0, routerIp: "10.0.0.1", ...o } as never);
    session({ id: "1", username: "RUN1", startedAt: iso(now - 10 * H), updatedAt: iso(now - 7 * H), stoppedAt: iso(now - 7 * H), seconds: 3 * 3600, callingStation: PHONE });
    session({ id: "2", username: "end1", startedAt: iso(now - 40 * H), updatedAt: iso(now - 36 * H), stoppedAt: iso(now - 36 * H), seconds: 4 * 3600, gatewayIp: "10.0.0.2", apMac: AP, callingStation: PHONE2 });
  });
  const h = (s: number) => Math.round((s / 3600) * 100) / 100;
  const all = inT(() => batchBalances(allVouchers(), now));
  const b = all.get("b1")!;
  check("hours: 72 given, 7 used, 27 lost, 38 left, 24 of them not started", h(b.time.given) === 72 && h(b.time.used) === 7 && h(b.time.lost) === 27 && h(b.time.left) === 38 && h(b.time.unused) === 24, b.time);
  check("used, lost and left add up to what was given", b.time.used + b.time.lost + b.time.left + b.time.unknown === b.time.given && b.data.used + b.data.lost + b.data.left === b.data.given, b);
  check("data: 15 GB given, 3 used, 4 lost, 8 left", b.data.given === 15 * GB && b.data.used === 3 * GB && b.data.lost === 4 * GB && b.data.left === 8 * GB && b.data.unused === 5 * GB, b.data);
  check("counts, and a deleted package is said", b.vouchers === 4 && b.unused === 1 && b.inUse === 1 && b.finished === 1 && b.skipped === 1, b);
  check("no data limit: not in the data total", all.get("b2")!.data.vouchers === 0 && all.get("b2")!.openData.vouchers === 1);
  const g3 = all.get("b3")!;
  check("only data: no time total, never less than nothing left, finished when used up", g3.time.vouchers === 0 && g3.data.left === 0 && g3.data.used === 10 * GB && g3.finished === 1, g3);
  const old = all.get("b4")!;
  check("used before online time was kept: not called lost", h(old.time.unknown) === 6 && old.time.lost === 0 && h(old.time.left) === 18, old.time);
  const many = inT(() => { store.setState("vouchers", Array.from({ length: 20_000 }, (_, i) => ({ code: `M${i}`, batchId: `m${i % 40}`, packageName: "Day 5GB", status: "Available" })), "t"); const s = performance.now(); batchBalances(allVouchers(), now); return performance.now() - s; });
  check("20,000 vouchers in well under a second", many < 1000, many);

  const visits = inT(() => visitsOf({ users: [{ code: "RUN1" }, { code: "END1" }] }, now - 60 * H, now));
  const run = visits.find((v) => v.user === "RUN1"), end = visits.find((v) => v.user === "end1");
  check("MikroTik: connected to the router, 3 hours", run?.router === "10.0.0.1" && run.ap === "" && run.seconds === 3 * 3600 && !run.online && run.mac === PHONE, run);
  check("Ruijie: the access point it was on, by its name", end?.router === "10.0.0.2" && end.ap === "Garden" && end.seconds === 4 * 3600, end);
  check("only since the time asked for", inT(() => visitsOf({ users: [{ code: "END1" }] }, now - 10 * H, now)).length === 0);
  inT(() => store.noteVoucherPresence("10.0.0.1", ["spell1"], now - 60_000));
  const sp = inT(() => visitsOf({ users: [{ code: "SPELL1", mac: PHONE }] }, now - H, now));
  check("a router that signs people in by itself", sp.length === 1 && sp[0].router === "10.0.0.1" && sp[0].online && sp[0].mac === PHONE && sp[0].user === "SPELL1", sp);

  // An access point behind a MikroTik that reports nothing itself: the network map knows who is on it.
  inT(() => ws.notePlaces("10.0.0.1", [{ mac: PHONE, user: "RUN1", ap: "Cudy upstairs" }], now));
  inT(() => ws.notePlaces("10.0.0.1", [{ mac: PHONE, user: "RUN1", ap: "Cudy upstairs" }], now % 60_000 < 59_900 ? now + 100 : now - 100)); // still the same minute
  const near = await inT(() => connectedTo(t, [{ code: "RUN1" }], now - 60 * H, now));
  check("any access point behind a MikroTik is named", near.length === 1 && near[0].ap === "Cudy upstairs", near);
  check("a minute counts once", (await ws.placesOfVouchers(t, ["RUN1"], now - H, now))[0]?.minutes === 1);
  await ws.flushSignals(now); ws.resetSignalsForTests();
  check("and it is still known after a restart", (await ws.placesOfVouchers(t, ["RUN1"], now - H, now))[0]?.ap === "Cudy upstairs");
  check("another business does not see it", (await ws.placesOfVouchers("t-other", ["RUN1"], now - H, now)).length === 0);

  // The whole way: the router's report, with a Cudy that never announces itself
  const TOKEN = "tok-batch-12345678";
  inT(() => {
    store.setState("routers", [{ ip: "10.0.0.1", name: "Shop", provisioningToken: TOKEN }], "t");
    store.setState("accessPoints", [{ id: "y", name: "Cudy hall", macAddress: AP, routerIp: "10.0.0.1" }], "t");
    store.recordBeat(TOKEN);
    nm.recordLive(TOKEN, ["s|00:00:00:00:00:01", "p|ether2|1|1Gbps", `h|${AP}|ether2`, `h|${PHONE2}|ether2`, `o|${PHONE2}|10.5.50.9|hs1`, `a|${PHONE2}|HALL1|10.5.50.9`].join("\n"));
  });
  const hall = await ws.placesOfVouchers(t, ["HALL1"], now - H, Date.now());
  check("from the router's report to the access point's name", hall.length === 1 && hall[0].ap === "Cudy hall", hall);

  check("signal written by an access point", JSON.stringify(signalIn("CONNECT 54 Mbps / 802.11ac / RSSI: -63 / Channel: 44")) === '{"signal":-63,"band":"5"}');
  check("a level above the noise is not taken for a signal", signalIn("CONNECT 54.00 Mbps / 802.11ac / RSSI: 40 / Channel: 44") === null && signalIn("") === null);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
