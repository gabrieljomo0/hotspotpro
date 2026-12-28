// A router gets everything only when it needs it, and never misses a change.  npx tsx scripts/checkin-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-checkin-"));
process.env.HOTSPOTPRO_RADIUS = "off";
process.env.HOTSPOTPRO_WINBOX_RELAY = "off";
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, more: unknown = "") => { ok ? (passed += 1) : (failed += 1); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || more === "" ? "" : `  (${String(more).slice(0, 300)})`}`); };

async function main() {
  const S = await import("../src/server/store");
  const { checkInAnswer, uptimeSeconds, uptimeText } = await import("../src/server/checkIn");
  const { buildControl } = await import("../src/server/control");
  const T = "tok-checkin-0001", O = "https://api.example.test";
  const tenant = S.createTenant({ name: "Test", ownerAccountId: null });
  const pkg = { id: "p", name: "Day", price: "GHS 5", durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", status: "Active", applyToAllSites: true };
  const voucher = (code: string) => ({ code, password: null, packageName: "Day", status: "Available", delivery: "Print", saleType: "Retail", generatedAtMs: Date.now(), generatedAt: "", agentId: "own", batchId: null });
  S.withTenant(tenant.id, () => {
    S.setState("routers", [{ ip: "10.0.0.1", name: "Shop", provisioningToken: T, siteId: "s", status: "Online" }], "admin");
    S.setState("packages", [pkg], "admin");
    S.setState("vouchers", Array.from({ length: 30 }, (_, k) => voucher(`VX${k}`)), "admin");
    let now = Date.now(), up = 1000;
    const ask = (step = 10) => { now += step * 1000; up += step; return checkInAnswer(T, O, `${up}s`, now)!; };
    const everything = (s: string) => s.includes("/ip hotspot profile set") && s.length > 60_000;
    const router = (patch: object) => S.setState("routers", (S.getState("routers")!.value as object[]).map((r) => ({ ...r, ...patch })), "admin");
    const settle = () => { for (let i = 0; i < 6; i += 1) ask(); };

    check("uptime is read", ["1w2d3h4m5s", "1w2d03:04:05"].every((t) => uptimeSeconds(t) === 788_645) && uptimeSeconds("00:00:07") === 7 && uptimeText(788_645) === "1w2d3h4m5s" && uptimeText(0) === "0s" && uptimeSeconds("3d00:00:00") === 259_200 && uptimeSeconds("x") === null && uptimeSeconds("") === null);
    check("the first three check-ins bring everything", [ask(), ask(), ask()].every(everything));
    settle();
    const quiet = [ask(), ask()].sort((a, b) => a.length - b.length)[0];
    check("then, with nothing new, only a few lines", quiet.length < 6000 && quiet.includes(":global hpMiss 0") && quiet.includes("/logs"), quiet.length);
    const day = Array.from({ length: 360 }, () => ask().length).reduce((a, b) => a + b, 0);
    check("an hour without changes is under 3 MB (it was about 58 MB)", day < 3_000_000, day);

    settle();
    S.setState("vouchers", [...(S.getState("vouchers")!.value as object[]), voucher("NEWONE1")], "admin");
    const sold = ask();
    check("a new voucher reaches the router at the next check-in, without all the rest", sold.includes("NEWONE1") && !everything(sold), sold.length);

    router({ name: "Kiosk" });
    const renamed = [ask(), ask(), ask()];
    check("a changed setting brings everything, three times", renamed.every(everything) && renamed[0].includes("Kiosk"));
    settle();
    check("and is quiet after that", Math.min(ask().length, ask().length) < 6000);

    // More vouchers than fit in one answer: they keep coming at every check-in, not once a minute.
    S.setState("vouchers", [...(S.getState("vouchers")!.value as object[]), ...Array.from({ length: 500 }, (_, k) => voucher(`BIG${k}X`))], "admin");
    const batches = Array.from({ length: 8 }, () => ask()).join("\n");
    check("a batch of 500 vouchers is on the router within 80 seconds", Array.from({ length: 500 }, (_, k) => `BIG${k}X`).every((c) => batches.includes(`user add name="${c}"`)), (batches.match(/user add name="BIG/g) ?? []).length);
    settle();

    router({ disconnected: true });
    check("cutting the internet reaches the router at once, and every time", [ask(), ask(), ask(), ask(), ask()].every((s) => s.includes('/ip firewall raw enable [find where comment="HotspotPro internet off"]') || s.includes("DISCONNECTED")));
    router({ disconnected: false });
    check("and so does opening it again", ask().includes("CONNECTED (") === false && everything(ask()));
    settle();

    up = 5;
    check("a router that restarted gets everything", everything(ask()));
    settle();
    check("everything again within ten minutes", Array.from({ length: 60 }, () => ask()).some(everything));
    settle();
    S.queueJob(T, ":put 1", "admin");
    const job = ask();
    check("a command goes out at once", /\/job\/[A-Za-z0-9]+/.test(job), job.length);
    check("a router that does not say how long it is on always gets everything", [1, 2, 3, 4, 5].every(() => everything(checkInAnswer(T, O, null, (now += 10_000))!)));
    check("an unknown router gets nothing", checkInAnswer("tok-unknown-1", O, "5s", now) === null);

    // The short scripts must stand on their own: every variable they use is made in the same script.
    S.setState("ipBindings", [{ id: "b1", mac: "AA:BB:CC:DD:EE:01", type: "bypassed", routerIp: "10.0.0.1", status: "Active" }], "admin");
    S.setState("pppoeCustomers", [{ id: "c1", name: "Ama", username: "ama1", password: "x1y2z3", routerIp: "10.0.0.1", status: "Active", paidUntilMs: now + 9e8, downloadMbps: 5, uploadMbps: 5 }], "admin");
    S.setState("accessPoints", [{ routerIp: "10.0.0.1", ipAddress: "10.0.0.7" }], "admin");
    S.queueJob(T, ":put 2", "admin");
    router({ multiWanMode: "Failover", managementPort: "ether5", ispLinks: [{ interface: "ether1" }, { interface: "ether2" }] });
    settle();
    const always = [ask(), ask()];
    check("which internet line works and who is dialled in are reported every time", always.every((s) => s.includes("/lines?s=") && s.includes("/ppp active find")), always.map((s) => [s.length, s.includes("/lines?s="), s.includes("/ppp active find")]).join());
    const loose = (s: string) => {
      const made = new Set([...s.matchAll(/:(?:local|global|foreach) ([A-Za-z]\w*)/g)].map((m) => m[1]));
      for (const m of s.matchAll(/:foreach ([A-Za-z]\w*),([A-Za-z]\w*) in/g)) made.add(m[1]).add(m[2]);
      return [...new Set([...s.matchAll(/(?<!\\)\$([A-Za-z]\w*)/g)].map((m) => m[1]))].filter((v) => !made.has(v));
    };
    const b = buildControl(T, O)!, lean = b.lean!(), full = b.full();
    const known = new Set(loose(full));
    check("the short script uses no variable made elsewhere", loose(lean).every((v) => known.has(v)) && loose(quiet).every((v) => known.has(v)), loose(lean) + "|" + loose(quiet));
    const have = new Set(full.split("\n"));
    check("and has no line the full one does not have", lean.split("\n").slice(1).every((l) => have.has(l)), lean.split("\n").slice(1).find((l) => !have.has(l)));
    check("same with every line of the quiet one", quiet.split("\n").slice(1).every((l) => have.has(l) || l.includes("interval=10s")), quiet.split("\n").slice(1).find((l) => !have.has(l)));
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
void main();
