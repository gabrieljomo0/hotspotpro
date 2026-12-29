// A second voucher typed on a phone that still has time or data: it goes on top, and it is spent. No real payment, text or router.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-join-"));
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(JSON.stringify(detail)).slice(0, 900)}`}`); };

(async () => {
  const s = await import("../src/server/store");
  const { decide } = await import("../src/server/radius");
  const { findVoucher, list } = await import("../src/server/packages");
  const { mergeForWrite } = await import("../src/server/access");
  const { isSale } = await import("../src/server/saleRecords");
  const login = await import("../src/routes/api/portal/voucher/route");
  const status = await import("../src/routes/api/portal/voucher-status/route");
  const M = 60_000, H = 60 * M, now = Date.now(), RT = "tokentokentoken1";
  const t = s.createTenant({ name: "Shop", ownerAccountId: "o" });
  const mac = (n: number) => `AA:BB:CC:00:00:0${n}`;
  await s.withTenant(t.id, async () => {
    const P = (name: string, x: Record<string, unknown> = {}) => ({ id: name, name, price: "5", durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", status: "Active", limitBy: "days", ...x });
    const base = { password: null, packageName: "Day", delivery: "Printed", saleType: "Unassigned", usedByCustomerId: null, redeemerPhone: null, agentId: "", batchId: null, generatedAt: "", generatedAtMs: now - 24 * H };
    const V = (code: string, n: number, x: Record<string, unknown> = {}) => ({ ...base, code, status: "Used", usedAtMs: now - H, activatedAtMs: now - H, boundMac: mac(n), expiresAtMs: now + 5 * H, soldPrice: 5, ...x });
    const N = (code: string, x: Record<string, unknown> = {}) => ({ ...base, code, status: "Available", ...x });
    s.setState("packages", [P("Day"), P("Week", { durationUnit: "Weeks", price: "20" }), P("Fast", { downloadMbps: 50 }), P("Data", { fupValue: 1, limitBy: "data" }), P("Both", { fupValue: 2, limitBy: "both" }), P("Pair", { devices: 2, deviceMode: "together" })], "t");
    s.setState("routers", [{ ip: "10.0.0.1", name: "R", loginMode: "cloud", provisioningToken: RT, liveUsers: ["ONE", "GIG", "MIX", "PAIR", "SLOW"] }], "t");
    s.setState("activeUsers", [{ voucherUsername: "PAIR", macAddress: mac(6), status: "Active", routerIp: "10.0.0.1" }], "t");
    s.setState("vouchers", [
      V("ONE", 1), V("GIG", 2, { packageName: "Data", expiresAtMs: undefined, bytesUsed: 0.4e9 }), V("MIX", 3, { packageName: "Both", bytesUsed: 0.5e9 }), V("AWAY", 4), V("PAIR", 5, { packageName: "Pair" }), V("SLOW", 7), V("OVER", 8, { expiresAtMs: now - M }),
      N("two"), N("three", { packageName: "Week" }), N("gig2", { packageName: "Data" }), N("mix2", { packageName: "Both" }), N("away2"), N("pair2", { packageName: "Pair" }), N("fast2", { packageName: "Fast" }), N("over2"), N("other"), N("held", { hold: "blocked" }), N("byhand"),
    ], "t");
    const post = async (r: { POST: (q: Request) => Promise<Response> }, b: unknown) => { const a = await r.POST(new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", "x-hsp-rt": RT }, body: JSON.stringify(b) })); return { status: a.status, body: (await a.json()) as Record<string, any> }; };
    const enter = (username: string, n: number, x: Record<string, unknown> = {}) => post(login, { username, password: username, ...(n ? { mac: mac(n) } : {}), ...x });
    const v = (c: string) => findVoucher(c)!;
    const near = (a: unknown, b: number, by = 5000) => Math.abs(Number(a ?? 0) - b) < by;
    const jobs = () => s.jobsFor(RT).filter((j) => j.by === "server:let-in").map((j) => j.script).join("\n");

    let r = await enter("two", 1);
    check("a second voucher on the same phone is added", r.body.code === "added" && near(v("ONE").expiresAtMs, now + 29 * H), [r, v("ONE")]);
    check("its own voucher is used, a sale, and says where it went", v("two").addedTo === "ONE" && isSale(v("two") as never) && v("two").soldPrice === 5 && !!v("two").usedAtMs && v("two").firstRouterIp === "10.0.0.1", v("two"));
    check("it cannot be used again on the router", !decide(v("two"), () => true, mac(9)).ok);
    check("the router signs the phone in again with the new time", jobs().includes('user="ONE"'), jobs());
    check("the whole code of the first voucher is not given away", !JSON.stringify(r.body).includes("ONE"), r.body);
    r = await enter("two", 1);
    check("typed again: nothing is added twice", r.body.code === "running" && near(v("ONE").expiresAtMs, now + 29 * H), r);
    r = await enter("two", 9);
    check("not on somebody else's phone", r.status === 403 && r.body.code === "used", r);
    r = await enter("three", 1);
    let st = (await post(status, { username: "three", mac: mac(1) })).body;
    check("a third one of another length too; the page shows the total and each part", st.code === "three" && st.parts?.length === 3 && st.parts.map((p: any) => p.seconds).join() === "86400,86400,604800" && near(st.endsAtMs, now + (29 + 168) * H) && !st.finished, st);

    r = await enter("gig2", 2);
    st = (await post(status, { username: "GIG" })).body;
    check("data: 1 GB and 1 GB is 2 GB, 1.6 GB left", r.body.code === "added" && st.dataCapBytes === 2e9 && near(st.bytesLeft, 1.6e9, 10) && st.parts.map((p: any) => p.bytes).join() === "1000000000,1000000000" && st.parts[0].seconds === null, st);
    r = await enter("mix2", 3);
    check("time and data both go up", r.body.code === "added" && near(v("MIX").expiresAtMs, now + 29 * H) && v("MIX").extraBytes === 2e9, v("MIX"));

    r = await enter("away2", 4);
    check("signed out but not finished: added, and it signs in with the one that has the total", r.body.valid && r.body.code === "ok" && r.body.loginUsername === "AWAY" && near(r.body.secondsLeft * 1000, 29 * H, 5000) && v("away2").addedTo === "AWAY", r);
    r = await enter("away2", 4);
    check("later, the new code still signs that phone in", r.body.valid && r.body.loginUsername === "AWAY", r);
    r = await enter("pair2", 6);
    check("the second phone of a shared voucher can add too", r.body.code === "added" && v("pair2").addedTo === "PAIR", r);

    r = await enter("fast2", 7);
    check("another speed: told so, and it stays unused", r.status === 409 && r.body.code === "still_running" && /5 hours|4 hours/.test(r.body.message) && v("fast2").status === "Available" && !v("fast2").addedTo, [r, v("fast2")]);
    r = await enter("over2", 8);
    check("the first one had finished: the new one starts by itself", r.body.code === "ok" && r.body.loginUsername === "over2" && !v("over2").addedTo && v("over2").status === "Available", r);
    r = await enter("other", 9);
    check("a phone with nothing: as before", r.body.code === "ok" && r.body.loginUsername === "other" && !v("other").addedTo, r);
    check("a blocked voucher is not added", (await enter("held", 1)).status === 403 && !v("held").addedTo);
    r = await enter("byhand", 0, { current: "SLOW" });
    check("found by the code the phone's own page has, when its address is not known", r.body.code === "added" && v("byhand").addedTo === "SLOW", r);

    const mine = { email: "a@b.test", tid: t.id, sub: "o", role: "admin" };
    const old = list<Record<string, unknown>>("vouchers").map((x) => (x.code === "two" ? { ...N("two") } : x));
    const saved = (mergeForWrite(mine as never, "vouchers", old, s.getState("vouchers")!.value) as Record<string, unknown>[]).find((x) => x.code === "two")!;
    check("an old tab cannot make it available again", saved.status === "Expired" && saved.addedTo === "ONE" && !!saved.usedAtMs, saved);
    check("the owner sees it in the activity", list<{ message?: string }>("activityLog").some((l) => /Voucher two .*added to voucher ONE/.test(l.message ?? "")));
  });
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
