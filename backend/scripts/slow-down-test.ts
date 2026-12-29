// "Slow down" packages: after the data the internet goes on slowly until the time ends, through the login server and on
// the MikroTik itself; every other package still stops. Run: npx tsx scripts/slow-down-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-slow-"));
process.env.HOTSPOTPRO_DATA_DIR = dir;
process.env.HOTSPOTPRO_RADIUS = "off";
const TOKEN = "a".repeat(40), MAC = "AA:BB:CC:00:00:01", MB = 1_000_000;
const pkg = (id: string, name: string, more = {}) => ({ id, name, price: "5", durationValue: 1, durationUnit: "Days", downloadMbps: 10, uploadMbps: 5, limitBy: "both", fupValue: 100, fupUnit: "MB", devices: 1, status: "Active", applyToAllSites: true, ...more });
const voucher = (code: string, packageName: string, more = {}) => ({ code, password: null, packageName, status: "Used", activatedAtMs: Date.now() - 3600_000, expiresAtMs: Date.now() + 3600_000, boundMac: MAC, agentId: "", batchId: null, ...more });
fs.writeFileSync(path.join(dir, "db.json"), JSON.stringify({
  version: 2, tenants: { t1: { id: "t1", name: "Test WiFi", status: "active", createdAt: new Date().toISOString() } },
  data: { t1: { provisioning: {}, beats: {}, jobs: {}, outages: {}, outageLog: {}, usage: {}, nas: {}, nasLinks: {}, radiusSessions: {}, payments: [], smsLog: [], seq: 1, state: {
    routers: { value: [{ ip: "10.0.0.1", name: "One", provisioningToken: TOKEN, wanAddress: "9.9.9.9" }], version: 1 },
    packages: { value: [pkg("p1", "Slow", { slowAfterMbps: 1 }), pkg("p2", "Stop"), pkg("p3", "Data only", { limitBy: "data", slowAfterMbps: 1 }), pkg("p4", "Fast slow", { slowAfterMbps: 50 }), pkg("p5", "Days", { limitBy: "days", slowAfterMbps: 1 })], version: 1 },
    vouchers: { value: [voucher("SLOW1", "Slow"), voucher("STOP1", "Stop"), voucher("DATA1", "Data only"), voucher("FAST1", "Fast slow"), voucher("SLOW3", "Slow", { devices: 3 }), voucher("ENDED", "Slow", { expiresAtMs: Date.now() - 1000 }), voucher("DAYS1", "Days"), voucher("NEWDATA", "Data only")], version: 1 },
  } } },
}));

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 400)}`}`); };
/** Brackets and quotes that do not match make RouterOS refuse the whole script. */
function balanced(line: string) {
  const stack: string[] = [];
  let inText = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (c === "\\") { i += 1; continue; }
    if (c === '"') { inText = !inText; continue; }
    if (inText) continue;
    if ("([{".includes(c)) stack.push(c);
    else if (")]}".includes(c) && stack.pop() !== { ")": "(", "]": "[", "}": "{" }[c]) return false;
  }
  return !inText && stack.length === 0;
}

(async () => {
  const store = await import("../src/server/store");
  const { findVoucher, updateVoucher, list } = await import("../src/server/packages");
  const { decide, handleAccounting } = await import("../src/server/radius");
  const { localUserLines, ensureOneLocalUser } = await import("../src/server/localUsers");
  const { LOGOUT_ON_EVENT } = await import("../src/server/hotspotLogout");
  const { usedUpReason } = await import("../src/server/prune");
  const { voucherLeft } = await import("../src/server/runningOut");
  const { findPackageByName } = await import("../src/server/packages");
  const num = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  // Accounting: 40 = status (3 going on, 2 ended), 42/43 = bytes, 44 = session.
  const account = (user: string, status: number, bytes: number, id = "s1") => handleAccounting({ code: 4, id: 1, auth: Buffer.alloc(16), attrs: [
    { type: 1, value: Buffer.from(user) }, { type: 40, value: num(status) }, { type: 42, value: num(0) }, { type: 43, value: num(bytes) }, { type: 44, value: Buffer.from(`${id}-${user}`) }, { type: 46, value: num(60) }, { type: 31, value: Buffer.from(MAC) }, { type: 49, value: num(10) },
  ] } as never, "9.9.9.9");
  await store.withTenant("t1", async () => {
    const login = (code: string) => decide(findVoucher(code), () => true, MAC);
    const first = login("SLOW1");
    check("before the data ends: normal speed and the data limit", first.ok && first.rate === "5000k/10000k" && first.bytesLeft === 100 * MB, first);
    for (const code of ["SLOW1", "STOP1", "DATA1", "FAST1", "DAYS1"]) account(code, 2, 100 * MB);
    const slow = login("SLOW1");
    check("after it: back in, slow, without a data limit", slow.ok && slow.rate === "1000k/1000k" && slow.bytesLeft === null && slow.seconds <= 3600, slow);
    check("the voucher is not marked expired and its phone is not thrown off", findVoucher("SLOW1")?.status === "Used" && !store.jobsFor(TOKEN).some((j) => j.script.includes("SLOW1")));
    check("a package set to stop still stops", !login("STOP1").ok && findVoucher("STOP1")?.status === "Expired" && store.jobsFor(TOKEN).some((j) => j.script.includes("STOP1")));
    check("a data-only package still stops: it has no time to end it", !login("DATA1").ok && findVoucher("DATA1")?.status === "Expired");
    const fast = login("FAST1");
    check("slow is never faster than the package", fast.ok && fast.rate === "5000k/10000k", fast);
    const days = login("DAYS1");
    check("a time-only package keeps its speed", days.ok && days.rate === "5000k/10000k" && days.bytesLeft === null, days);
    check("the time still ends it", !login("ENDED").ok);
    const mine = findVoucher("SLOW1")!, p = findPackageByName("Slow")!;
    const left = voucherLeft(mine, p);
    check("it is not finished or pruned", !left.finished && left.bytesLeft === 0 && usedUpReason(mine, p, Date.now()) === null, left);
    updateVoucher("SLOW1", { extraBytes: 50 * MB });
    const more = login("SLOW1");
    check("data added: fast again until that is used up", more.ok && more.rate === "5000k/10000k" && more.bytesLeft === 50 * MB, more);

    const lines = localUserLines(TOKEN, "10.0.0.1"), localLines = lines, all = lines.join("\n");
    const user = lines.find((l) => l.includes('user add name="SLOW1"')) ?? "";
    check("the router gets a slow profile with the slow speed", all.includes('user profile add name="Slow hpslow"') && all.includes('[find where name="Slow hpslow"] rate-limit=1000k/1000k'));
    check("also for a voucher with its own number of devices", all.includes('user profile add name="Slow 3dev hpslow"') && all.includes('[find where name="Slow 3dev hpslow"] shared-users=3'));
    const line = (code: string) => localLines.find((l) => l.includes(`user add name="${code}"`)) ?? "";
    check("packages that stop have no slow profile, and vouchers without a time limit never use one", !all.includes("Stop hpslow") && line("NEWDATA").includes(`limit-uptime=0s limit-bytes-total=${100 * MB}`) && !line("NEWDATA").includes("hpslow"), line("NEWDATA"));
    check("the voucher goes to it when its data is used up on the router", user.includes(`:local hpB ${150 * MB};`) && user.includes(':set hpP "Slow hpslow"; :set hpB 0') && user.includes("profile=$hpP") && user.includes("limit-bytes-total=$hpB"), user);
    const stop = lines.find((l) => l.includes('user add name="FAST1"')) ?? "";
    check("one line per voucher, whole", balanced(user) && balanced(stop) && user.split("user add").length === 2, user);
    check("every line sent is whole", lines.filter((l) => !l.startsWith("#")).every(balanced), lines.filter((l) => !l.startsWith("#") && !balanced(l)));
    const keep = lines.find((l) => l.includes(":local hpKeep")) ?? "";
    check("the clean-up keeps the slow profiles in use and removes the others", keep.includes('"Slow hpslow"') && keep.includes('"Slow 3dev hpslow"') && keep.includes('$n ~ " hpslow"'), keep.slice(0, 300));
    const connect = ensureOneLocalUser(TOKEN, "10.0.0.1", "SLOW1").join("\n");
    check("signing in on the login page keeps it slow", connect.includes(':set hpP "Slow hpslow"; :set hpB 0'));
    const code = LOGOUT_ON_EVENT.slice(1, -1).replace(/\\(.)/g, "$1");
    check("at the data limit the router moves it to the slow profile and keeps the phone's sign-in", balanced(code) && /limit-bytes-total\];.*\. " hpslow"\); :if \(\[\/ip hotspot user get \$u limit-uptime\] > 0s && .*set \$u profile=\$sp limit-bytes-total=0 \} else=\{ :set hpDone true \}/.test(code), code);

    // What a package gives: time only is unlimited data, whatever amount is still saved on it; data only has no time.
    const { packageText, voucherDataCap } = await import("../src/server/packages");
    const byId = (id: string) => list<never>("packages").find((x: { id: string }) => x.id === id)!;
    const v = (code: string) => list<never>("vouchers").find((x: { code: string }) => x.code === code)!;
    check("time only: unlimited data", voucherDataCap(v("DAYS1"), byId("p5")) === null && packageText(byId("p5")) === "1 Day", packageText(byId("p5")));
    check("data only: the data and no time", voucherDataCap(v("DATA1"), byId("p3")) === 100 * MB && packageText(byId("p3")) === "100 MB", packageText(byId("p3")));
    check("time and data: both", voucherDataCap(v("STOP1"), byId("p2")) === 100 * MB && packageText(byId("p2")) === "1 Day or 100 MB", packageText(byId("p2")));

    // Switched back to stop: the voucher is sent again with its limit, and the slow profile is no longer kept.
    store.setState("packages", list<{ id: string }>("packages").map((x) => (x.id === "p1" ? { ...x, slowAfterMbps: 0 } : x)), "test");
    const after = localUserLines(TOKEN, "10.0.0.1"), again = after.find((l) => l.includes('user add name="SLOW1"')) ?? "";
    check("switched back to stop: sent again with the data limit", again.includes(`limit-bytes-total=${150 * MB}`) && again.includes('profile="Slow"') && !(after.find((l) => l.includes(":local hpKeep")) ?? "").includes('"Slow hpslow"'), again);
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
