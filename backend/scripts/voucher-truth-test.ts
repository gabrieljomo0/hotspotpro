// What a voucher's page tells must be measured, never made up: signal and speed on a router that lists its customers
// without names, the login page coming back when a voucher ends, and only the sites that were really used.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-truth-"));
process.env.HOTSPOTPRO_RADIUS = "on";
process.env.HOTSPOTPRO_RADIUS_LISTEN = "off";
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(JSON.stringify(detail)).slice(0, 900)}`}`); };

(async () => {
  const store = await import("../src/server/store");
  const nm = await import("../src/server/networkMap");
  const ws = await import("../src/server/wifiSignal");
  const su = await import("../src/server/siteUsage");
  const { networkMapLines } = await import("../src/server/networkMapScripts");
  const { handleAccounting } = await import("../src/server/radius");
  const { phoneModel } = await import("../src/server/agentSignIns");
  const { limitOf } = await import("../src/server/speedNow");
  const { siteName, siteKind } = await import("../src/server/siteNames");
  const IP = "10.9.0.1", TOKEN = "tok-truth-12345678", R = "00:00:00:00:00:01", now = Date.now(), MIN = 60_000;
  const M = (n: number) => `CC:00:00:00:00:0${n}`;
  const t = store.createTenant({ name: "A", ownerAccountId: "o" }).id;
  const num = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const account = (user: string, status: number, bytes: number, mac: string, seconds = 10, id = "s") => handleAccounting({ code: 4, id: 1, auth: Buffer.alloc(16), attrs: [
    { type: 1, value: Buffer.from(user) }, { type: 40, value: num(status) }, { type: 42, value: num(0) }, { type: 43, value: num(bytes) }, { type: 44, value: Buffer.from(`${id}-${user}`) }, { type: 46, value: num(seconds) }, { type: 31, value: Buffer.from(mac) }, { type: 32, value: Buffer.from(IP) }, { type: 49, value: num(5) },
  ] } as never, IP);
  await store.withTenant(t, async () => {
    const V = (code: string, x: Record<string, unknown> = {}) => ({ code, password: null, packageName: "Five", status: "Used", activatedAtMs: now - 60 * MIN, expiresAtMs: now + 60 * MIN, generatedAt: new Date(now).toISOString(), ...x });
    const P = (name: string, x: Record<string, unknown> = {}) => ({ id: name, name, price: "5", durationValue: 1, durationUnit: "Hours", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "MB", status: "Active", ...x });
    store.setState("packages", [P("Five"), P("Free", { downloadMbps: 0 }), P("Slow", { fupValue: 100, limitBy: "both", slowAfterMbps: 1 }), P("Data", { fupValue: 100, limitBy: "data" })], "t");
    store.setState("routers", [{ ip: IP, name: "Shop", loginMode: "cloud", provisioningToken: TOKEN, dnsName: "new.com" }], "t");
    store.setState("vouchers", [V("LIVE"), V("ENDS", { expiresAtMs: now + 300 }), V("GOES"), V("SLOW", { packageName: "Slow", bytesUsed: 100e6 }), V("FULL", { packageName: "Data", bytesUsed: 0 }), V("HALF", { packageName: "Data" }), V("OPEN", { packageName: "Free" })], "t");

    // --- a router that lists its signed-in phones without their names (as the hAP ax S did)
    account("LIVE", 1, 0, M(1));
    const body = (n: number, who = "") => [`s|${R}`, "p|wifi1|1|", `h|${M(1)}|wifi1`, `w|${M(1)}|wifi1|-61|2ghz-ax`, `o|${M(1)}|10.5.50.9|hs1`, `a|${M(1)}|${who}|10.5.50.9`, `l|${M(1)}|10.5.50.9|||Ama-phone`, `u|${M(1)}|${n * 100_000}|${n * 1_000_000}`].join("\n");
    nm.recordLive(TOKEN, body(1), now - 20_000); nm.recordLive(TOKEN, body(9), now);
    const seen = await ws.signalOfVoucher(t, "LIVE", now - 86_400_000, now + 1000);
    check("its signal is kept for the voucher", seen.length === 1 && Math.round(seen[0].avg) === -61, seen);
    const flow = nm.flowNow(M(1), now);
    check("its speed is what the router counted", !!flow && flow.down > flow.up && flow.down > 1e6, flow);
    check("a phone nobody measured has no speed", nm.flowNow(M(7), now) === null && nm.flowNow(M(1), now + 60 * MIN) === null);
    const host = (await ws.namesOfVoucher(t, "LIVE", now - 86_400_000, now)).get(M(1));
    check("the phone's own name is kept", !!host?.host, host);
    ws.noteNames([{ mac: M(1), user: "LIVE", model: "Samsung SM-A135F" }], now);
    const both = (await ws.namesOfVoucher(t, "LIVE", now - 86_400_000, now)).get(M(1));
    check("and what its browser says, beside it", both?.model === "Samsung SM-A135F" && both.host === host?.host, both);
    store.recordBeat(TOKEN);
    const router = (store.getState("routers")!.value as { ip: string }[])[0];
    const map = nm.mapOf(router as never), person = [...map.ports, ...map.devices, ...map.shared].flatMap((x) => x.people).concat(map.unplaced).find((p) => p.user === "LIVE");
    check("on the map: online, not 'screen off', with the speed it may use", !!person && !person.resting && person.limit?.down === 5, person);
    check("the router reads the names one by one", networkMapLines("https://x.y", TOKEN, true).join("\n").replace(/\\/g, "").includes("/ip hotspot active get $i user"));

    // --- the phone's model from its browser
    check("models", phoneModel("Mozilla/5.0 (Linux; Android 13; SM-A135F Build/TP1A) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36") === "Samsung SM-A135F" && phoneModel("Mozilla/5.0 (Linux; Android 12; TECNO KG5j) AppleWebKit/537.36") === "TECNO KG5j");
    check("a hidden model is not made up", phoneModel("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36") === "Android phone" && phoneModel("") === "" && phoneModel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)") === "iPhone", [phoneModel("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"), phoneModel("")]);

    // --- the speed allowed
    const lim = (code: string) => limitOf((store.getState("vouchers")!.value as { code: string }[]).find((v) => v.code === code)!);
    check("the package's speed; no limit is 0", lim("LIVE")?.down === 5 && !lim("LIVE")?.slowed && lim("OPEN")?.down === 0, [lim("LIVE"), lim("OPEN")]);
    check("slowed down after its data", lim("SLOW")?.down === 1 && lim("SLOW")?.slowed === true, lim("SLOW"));

    // --- finished: the phone is let go so the login page opens by itself
    const released = (code: string) => store.jobsFor(TOKEN).some((j) => j.by === "server:used-up" && j.script.includes(code));
    account("ENDS", 1, 0, M(2)); account("ENDS", 2, 1000, M(2));
    check("closed a moment before its end: the login page comes back", released("ENDS"));
    account("GOES", 1, 0, M(3)); account("GOES", 2, 1000, M(3));
    check("closed with an hour left: nothing is thrown off", !released("GOES"));
    account("FULL", 1, 0, M(4)); account("FULL", 2, 99_900_000, M(4));
    check("data finished but for a few leftovers: the login page comes back", released("FULL"));
    account("HALF", 1, 0, M(5)); account("HALF", 2, 50_000_000, M(5));
    check("half its data left: nothing is thrown off", !released("HALF"));
  });

  // --- sites: only what was used
  const report = (dns: string, at: number) => su.recordRouterReport({ tenantId: t, token: TOKEN, routerName: "Shop", source: "41.1.1.1", loginName: "new.com", now: at, body: `u=${["LIVE|10.5.50.9|cc:00:00:00:00:01", "OPEN|10.5.50.8|cc:00:00:00:00:06"].map((x) => x).join(";")};&d=${dns}` });
  const flow = (src: string, bytes: number, at: number, dst = "10.5.50.9") => su.recordFlows("41.1.1.1", [{ src, dst, bytes, first: at - 1000, last: at, proto: 6, sport: 443, dport: 5000 } as never], at);
  const total = async (user = "LIVE") => { const by: Record<string, number> = {}; for (const r of (await su.siteUsageFor(t, user)).sites) by[r.site] = (by[r.site] ?? 0) + r.bytes_down + r.bytes_up; return by; };
  report("v16.tiktokcdn.com=1.1.1.1;hotspotpro.jomolin.com=2.2.2.2;new.com=3.3.3.3;", now);
  flow("1.1.1.1", 5_000_000, now); flow("2.2.2.2", 70_000, now); flow("3.3.3.3", 70_000, now); flow("192.168.1.1", 70_000, now); flow("10.0.0.2", 70_000, now);
  let by = await total();
  check("only TikTok: not our login page, the router or the shop's own network", Object.keys(by).join() === "TikTok" && by.TikTok === 5_000_000, by);
  flow("4.4.4.4", 1_000_000, now + 1000);
  by = await total();
  check("traffic without a name yet is counted, unnamed", Object.entries(by).filter(([k]) => k !== "TikTok").reduce((n, [, b]) => n + b, 0) === 1_000_000, by);
  report("p16.ttwstatic.com=4.4.4.4;", now + MIN);
  by = await total();
  check("and gets its name when the router tells it", by.TikTok === 6_000_000 && Object.keys(by).length === 1, by);
  report("v77.byteglb.com=5.5.5.5;www.bbc.co.uk=5.5.5.5;", now + 2 * MIN);
  flow("5.5.5.5", 2_000_000, now + 2 * MIN); flow("5.5.5.5", 300_000, now + 2 * MIN, "10.5.50.8");
  by = await total();
  const other = await total("OPEN");
  check("one address, two sites: the one this customer uses", by.TikTok === 8_000_000 && !by["bbc.co.uk"], by);
  check("and nobody guesses for a customer who used neither", !other.TikTok && !other["bbc.co.uk"] && Object.values(other).reduce((a, b) => a + b, 0) === 300_000, other);
  flow("6.6.6.6", 400_000, now + 2 * MIN);
  report("x.example.org=9.9.9.9;", now + 6 * MIN);
  report("late.example.org=6.6.6.6;", now + 7 * MIN);
  by = await total();
  check("a name that comes much later does not rename it", !by["example.org"], by);
  flow("7.7.7.7", 900_000, now + 7 * MIN); su.settleNames();
  const after = await total();
  check("nothing is lost when the server stops", Object.values(after).reduce((a, b) => a + b, 0) === Object.values(by).reduce((a, b) => a + b, 0) + 900_000, [by, after]);
  check("hours are written one way", (await su.siteUsageFor(t, "LIVE")).sites.every((r) => /:00:00\.000Z$/.test(r.hour)));
  check("background services are not visits", siteKind(siteName("play.googleapis.com")) === "updates" && siteKind(siteName("t.appsflyersdk.com")) === "updates" && siteKind(siteName("www.google.com")) !== "updates" && siteName("v16.tiktokw.us") === "TikTok");
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
