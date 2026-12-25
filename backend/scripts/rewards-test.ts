// Reward vouchers (loyalty.ts), a voucher moving to the customer's other phone (voucherMove.ts), and resting phones on the map.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-rewards-"));
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };
globalThis.fetch = (async () => { throw new Error("no network in tests"); }) as typeof fetch;

(async () => {
  const s = await import("../src/server/store");
  const { setFeatureTenants } = await import("../src/server/features");
  const L = await import("../src/server/loyalty");
  const M = await import("../src/server/voucherMove");
  const { decide, handleAccounting } = await import("../src/server/radius");
  const pk = await import("../src/server/packages");
  const { recordLive, mapOf } = await import("../src/server/networkMap");
  const login = await import("../src/routes/api/portal/voucher/route");
  const status = await import("../src/routes/api/portal/voucher-status/route");
  const reward = await import("../src/routes/api/portal/reward/route");
  const now = Date.now(), H = 3_600_000;
  const A = "AA:BB:CC:00:00:01", B = "AA:BB:CC:00:00:02", C = "AA:BB:CC:00:00:03", E = "AA:BB:CC:00:00:05";
  const t = s.createTenant({ name: "n", ownerAccountId: "o" });
  const token = "tok-rewards-12345678";
  let visitor = 0;
  type Answer = { status: number; body: Record<string, unknown> & { reward?: { have: number; goal: number; ready: boolean } | null } };
  // Each question from its own address, so the limits per address do not hide the limits per voucher.
  const ask = async (route: { POST: (r: Request) => Promise<Response> }, body: unknown): Promise<Answer> => {
    visitor += 1;
    const r = await route.POST(new Request("http://x.test/", { method: "POST", headers: { "content-type": "application/json", "x-hsp-rt": token, "x-forwarded-for": `10.1.${visitor >> 8}.${visitor & 255}`, "fly-client-ip": `10.1.${visitor >> 8}.${visitor & 255}` }, body: JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };

  await s.withTenant(t.id, async () => {
    const V = (code: string, x: Record<string, unknown> = {}) => ({ code, password: null, packageName: "Day", status: "Available", delivery: "Printed", saleType: "Counter Sale", usedByCustomerId: null, redeemerPhone: null, agentId: "", batchId: null, generatedAt: "24 Dec 2026", ...x });
    const held = (code: string, mac: string, x: Record<string, unknown> = {}) => V(code, { status: "Used", boundMac: mac, activatedAtMs: now - H, expiresAtMs: now + 20 * H, ...x });
    const P = (name: string, price: string, x: Record<string, unknown> = {}) => ({ id: name, name, price, durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, fupValue: null, status: "Active", ...x });
    s.setState("packages", [P("Day", "GH₵ 5"), P("Gift", "GH₵ 2")], "t");
    s.setState("routers", [{ ip: "10.0.0.1", name: "Shop", siteId: "s1", provisioningToken: token, ports: ["ether1", "ether2"] }], "t");
    s.setState("vouchers", [V("P1"), V("P2"), V("P3"), V("FREE", { saleType: "Giveaway" }), held("MOVE", A), held("PHONE", A, { redeemerPhone: "024 412 3456" }), held("OUT", A), held("LOST", A)], "t");
    const voucher = (code: string) => pk.findVoucher(code)!;
    const radius = (code: string, mac: string) => decide(voucher(code), (c) => c.includes(code), mac).ok;
    const enter = (code: string, mac: string, proof?: string) => ask(login, { username: code, password: code, mac, proof });

    // --- both off: nothing changes
    check("off: another phone is refused as before", (await enter("MOVE", B)).body.code === "used" && !radius("MOVE", B));
    s.setState("loyaltySettings", { all: { enabled: true, earnBy: "vouchers", vouchersNeeded: 2, rewardPackageName: "Gift" } }, "t");
    L.countPurchase("P1", A, "10.0.0.1");
    check("off: vouchers are not counted and no reward is shown", !Object.keys(L.loyaltyRows()).length && (await ask(reward, { mac: A })).body.reward === null);
    setFeatureTenants("rewards", [t.id]);
    setFeatureTenants("voucher-move", [t.id]);

    // --- rewards
    L.countPurchase("P1", A, "10.0.0.1");
    L.countPurchase("P1", A, "10.0.0.1");
    L.countPurchase("P1", B, "10.0.0.1");
    L.countPurchase("FREE", A, "10.0.0.1");
    const one = (await ask(reward, { mac: A })).body.reward;
    check("a paid voucher counts once, a free one never", one?.have === 1 && one.goal === 2 && !one.ready, one);
    check("no free voucher before there are enough", (await ask(reward, { mac: A, claim: true })).status === 404);
    L.earnLoyalty("10.0.0.1", ["P2"]);
    check("a phone whose address is not known yet does not use up the count", !voucher("P2").loyaltyCounted);
    L.countPurchase("P2", A, "10.0.0.1");
    check("enough: the login page offers it", (await ask(reward, { mac: A })).body.reward?.ready === true);
    check("another phone is offered nothing", !(await ask(reward, { mac: B })).body.reward?.ready);
    const got = String((await ask(reward, { mac: A, claim: true })).body.code);
    const again = String((await ask(reward, { mac: A, claim: true })).body.code);
    check("asking twice gives the same free voucher", !!voucher(got) && got === again && voucher(got).packageName === "Gift" && voucher(got).saleType === "Giveaway", [got, again]);
    check("it works on that phone only", radius(got, A) && !radius(got, B) && (await enter(got, A)).status === 200 && (await enter(got, B)).status === 403);
    pk.updateVoucher(got, { activatedAtMs: now, expiresAtMs: now + H });
    check("used: the count starts again", (await ask(reward, { mac: A })).body.reward?.have === 0 && (await ask(reward, { mac: A, claim: true })).status === 404);
    check("the free voucher itself earns nothing", (L.countPurchase(got, A, "10.0.0.1"), L.loyaltyRows()[L.loyaltyKey("", A)].vouchers === 0));
    s.setState("loyaltySettings", { all: { enabled: true, earnBy: "percent", percentBack: 40, rewardPackageName: "Gift" } }, "t");
    L.countPurchase("P3", C, "10.0.0.1");
    const pct = (await ask(reward, { mac: C })).body.reward;
    check("a percentage of the price is saved up to the reward's price", pct?.have === 2 && pct.goal === 2 && pct.ready, pct);

    // --- moving a voucher
    const first = await enter("MOVE", B);
    check("another phone is asked for proof, and told nothing else", first.status === 403 && first.body.code === "other_phone" && !first.body.moveCode, first);
    check("the router refuses it meanwhile", !radius("MOVE", B));
    const code = String((await ask(status, { username: "MOVE", mac: A })).body.moveCode);
    check("only the phone that has it is shown the move code", /^\d{6}$/.test(code) && (await ask(status, { username: "MOVE", mac: B })).body.moveCode === null && (await ask(status, { username: "MOVE" })).body.moveCode === null, code);
    check("a wrong code is refused", (await enter("MOVE", B, code === "000000" ? "000001" : "000000")).body.code === "other_phone" && voucher("MOVE").boundMac === A);
    const moved = await enter("MOVE", B, code);
    check("the right code moves it", moved.status === 200 && voucher("MOVE").boundMac === B && radius("MOVE", B) && !radius("MOVE", A), moved);
    const jobs = (s.currentDatabase().data[t.id].jobs?.[token] ?? []).filter((j) => j.by === "server:voucher-move").map((j) => j.script).join("\n");
    check("the old phone is signed out by its own address only", jobs.includes(`mac-address=${A}`) && !/user=/.test(jobs), jobs);
    check("the old code is worthless afterwards", (await enter("MOVE", A, code)).status === 403 && voucher("MOVE").boundMac === B);
    M.moveTo(voucher("MOVE"), C); M.moveTo(voucher("MOVE"), A);
    check("after three moves it stays", (await enter("MOVE", B, M.moveCode(voucher("MOVE")))).body.code === "used" && voucher("MOVE").moves === 3);
    M.allowMove(voucher("MOVE"));
    check("until the business allows it: no code needed", (await enter("MOVE", E)).status === 200 && voucher("MOVE").boundMac === E);
    check("the phone number given with the voucher is proof too", (await enter("PHONE", B, "0201112223")).status === 403 && (await enter("PHONE", B, "+233 24 412 3456")).status === 200);
    for (let i = 0; i < 5; i += 1) await enter("LOST", B, "123");
    check("guessing stops after five tries, even with the right code", (await enter("LOST", B, M.moveCode(voucher("LOST")))).status === 403 && voucher("LOST").boundMac === A);
    const ended = (id: string, phone: string, cause: number) => {
      const a = (type: number, v: string | number) => { const n = Buffer.alloc(4); if (typeof v === "number") n.writeUInt32BE(v); return { type, value: typeof v === "number" ? n : Buffer.from(v) }; };
      handleAccounting({ code: 4, id: 1, auth: Buffer.alloc(16), attrs: [a(1, "OUT"), a(44, id), a(40, 2), a(31, phone), a(32, "Shop"), a(49, cause)] } as never, "41.1.1.9");
    };
    ended("a1", B, 1);
    check("another phone's logout frees nothing", !radius("OUT", B));
    ended("a2", A, 4);
    check("signed out by the router for being quiet frees nothing", !radius("OUT", B));
    ended("a3", A, 1);
    check("logged out on the first phone: another may use it", radius("OUT", B));
    await enter("OUT", A);
    check("back on the first phone: closed again", !radius("OUT", B) && radius("OUT", A));
    check("what was saved up goes along", (() => { s.setState("loyaltyPoints", { [L.loyaltyKey("", C)]: { points: 1, credit: 2, at: now } }, "server"); const before = L.loyaltyRows()[L.loyaltyKey("", C)]?.credit; L.mergeLoyalty(C, "AA:BB:CC:00:00:09"); return !!before && L.loyaltyRows()[L.loyaltyKey("", "AA:BB:CC:00:00:09")].credit === before && !L.loyaltyRows()[L.loyaltyKey("", C)]; })());

    // --- the map: a signed-in phone with its screen off
    const at = new Date().toISOString();
    const session = (user: string, mac: string, x = {}) => s.saveSession({ id: `s-${user}`, username: user, routerIp: "10.0.0.1", startedAt: at, updatedAt: at, stoppedAt: at, bytesIn: 1, bytesOut: 1, seconds: 60, callingStation: mac, ...x });
    session("OUT", A); session("MOVE", E, { byCustomer: true });
    s.recordBeat(token);
    recordLive(token, ["p|ether1|1|", "p|wifi1|1|", "r|1", `w|${A}|wifi1|-50`, `w|${E}|wifi1|-51`, `w|${C}|wifi1|-52`].join("\n"));
    const map = mapOf(s.getState("routers")!.value[0 as never] as never);
    const wifi = map.ports.find((p) => p.name === "wifi1")!;
    check("screen off still counts as signed in", map.online === 1 && wifi.people.length === 1 && wifi.people[0].user === "OUT" && !!wifi.people[0].resting, map);
    check("logged out, or never signed in, does not", map.waiting === 2 && wifi.waitingTotal === 2, map);

    // --- allowed by the business
    M.allowMove(voucher("OUT"));
    await enter("OUT", A);
    ended("a4", A, 1);
    check("allowed by the business: the old phone coming back, or logging out, does not take that away", !!voucher("OUT").moveAllowed && radius("OUT", B) && radius("OUT", A));
    M.stopMove(voucher("OUT"));
    check("taken back by the business: closed again", !radius("OUT", B) && radius("OUT", A));
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
