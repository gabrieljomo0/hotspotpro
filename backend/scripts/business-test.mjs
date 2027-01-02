// The everyday business side: sales that stay true, two screens at once, what the owner does for a customer,
// agent passwords and limits. Starts the built backend on a throw-away data folder.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-business-"));
const port = 5300 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, PORT: String(port), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", HOTSPOTPRO_RADIUS: "off", NODE_ENV: "development" };
delete env.SUPABASE_URL;
const child = spawn(process.execPath, ["dist/server.mjs"], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));
let pass = 0, failed = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(extra)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (method, url, body, cookie = "", extra = {}) => {
  const r = await fetch(base + url, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})), cookie: (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ") };
};
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await sleep(250); }
  await call("POST", "/api/auth/register", { name: "Site Owner", businessName: "Site", email: "site@x.test", password: "site-password-1" });
  const own = (await call("POST", "/api/auth/register", { name: "Ama Owner", businessName: "Ama Net", email: "ama@x.test", password: "ama-password-1" })).cookie;
  const save = (key, value, who = own) => call("PUT", `/api/state/${key}`, { value }, who);
  const patch = (key, p, who = own) => call("PUT", `/api/state/${key}`, { patch: p }, who);
  const get = async (key, who = own) => (await call("GET", `/api/state/${key}`, undefined, who)).body.value;
  const now = Date.now(), DAY = 86_400_000;
  const pkg = (price, more = {}) => ({ id: "p1", name: "Daily", downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price, status: "Active", validity: "1 day", fupValue: 1, fupUnit: "GB", ...more });
  const v = (code, more = {}) => ({ code, password: null, packageName: "Daily", status: "Available", delivery: "Printed", saleType: "Counter Sale", usedByCustomerId: null, redeemerPhone: null, agentId: "agent-1", batchId: "b1", generatedAt: "x", generatedAtMs: now - DAY, ...more });
  await save("routers", [{ ip: "10.0.0.1", name: "Main", status: "Online", provisioningToken: "tok-business-123456" }]);
  await save("packages", [pkg("GH₵ 5"), { ...pkg("GH₵ 9"), id: "p2", name: "Reward" }]);
  await save("voucherBatches", [{ id: "b1", reference: "B1", packageName: "Daily", price: "GH₵ 5", routerIps: ["10.0.0.1"], assignedAgentIds: [], agentId: "agent-1", walletCharged: 0 }]);
  const used = { status: "Used", usedAtMs: now - 3600_000, activatedAtMs: now - 3600_000 };
  await save("vouchers", [v("SOLD1", used), v("SOLD2", used), v("GIFT1", { ...used, saleType: "Giveaway" }), v("LIVE1"), v("LIVE2"), v("NEW1")]);

  // ---- own photos of access points ----
  {
    const url = "/api/routers/device-photo", mac = "80:AF:CA:00:00:10";
    const jpg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]).toString("base64")}`;
    await save("accessPoints", [{ id: "ap-1", name: "Gate", macAddress: mac, ipAddress: "10.5.50.40", model: "", siteId: null, routerIp: null }]);
    check("photo: hidden until released", (await call("POST", url, { mac, image: jpg }, own)).status === 403);
    const boss = (await call("POST", "/api/auth/login", { email: "site@x.test", password: "site-password-1" })).cookie;
    const opened = await call("POST", "/api/super/features", { key: "found-aps", released: true }, boss);
    check("super admin: releases it", opened.status === 200, opened);
    const other = (await call("POST", "/api/auth/register", { name: "Kofi", businessName: "Kofi Net", email: "kofi-photo@x.test", password: "kofi-password-1" })).cookie;
    check("photo: saved for an access point of the business", (await call("POST", url, { mac: mac.toLowerCase(), image: jpg }, own)).status === 200);
    const list = (await call("GET", url, undefined, own)).body.photos ?? {};
    const pic = await fetch(`${base}${url}?mac=${mac}`, { headers: { cookie: own } });
    check("photo: served as a picture", /^[0-9a-f]{10}$/.test(list[mac] ?? "") && pic.headers.get("content-type") === "image/jpeg" && (await pic.arrayBuffer()).byteLength === 9, list);
    check("photo: not another business's, not a stranger's", (await call("GET", `${url}?mac=${mac}`, undefined, other)).status === 404 && (await call("GET", url)).status === 401 && (await call("POST", url, { mac, image: jpg }, other)).status === 404);
    check("photo: only real JPEGs, only its own equipment", (await call("POST", url, { mac, image: "data:image/svg+xml;base64,PHN2Zz4=" }, own)).status === 400 && (await call("POST", url, { mac, image: `data:image/jpeg;base64,/9j/${"A".repeat(70_000)}` }, own)).status === 400 && (await call("POST", url, { mac: "80:AF:CA:00:00:99", image: jpg }, own)).status === 404);
    const all = (await call("GET", "/api/state", undefined, own)).body.docs ?? {};
    check("photo: never sent with the lists every screen loads, nor written that way", !("devicePhotos" in all) && !(await get("devicePhotos")) && (await save("devicePhotos", {})).status >= 400);
    check("photo: removed", (await call("POST", url, { mac, image: null }, own)).status === 200 && !Object.keys((await call("GET", url, undefined, own)).body.photos).length);
    await save("accessPoints", []);
  }

  // ---- sales ----
  const find = async (code, key = "vouchers") => ((await get(key)) ?? []).find((x) => x.code === code);
  check("a sale keeps the price it was sold at", (await find("SOLD1")).soldPrice === 5, await find("SOLD1"));
  await save("packages", [pkg("GH₵ 8"), { ...pkg("GH₵ 9"), id: "p2", name: "Reward" }]);
  check("a new package price does not change past sales", (await find("SOLD1")).soldPrice === 5);
  await patch("vouchers", { by: "code", set: { SOLD1: { soldPrice: 999 } } });
  check("a screen cannot change what a sale was worth", (await find("SOLD1")).soldPrice === 5, await find("SOLD1"));
  await patch("vouchers", { by: "code", remove: ["SOLD2", "GIFT1", "NEW1"] });
  const past = (await get("salesHistory")) ?? [];
  check("a deleted sale stays in the reports, a gift or unused voucher does not", past.length === 1 && past[0].code === "SOLD2" && past[0].soldPrice === 5 && past[0].soldBatch?.routerIps?.[0] === "10.0.0.1", past);
  check("nobody can write the past sales", (await save("salesHistory", [])).status === 403);
  await patch("vouchers", { by: "code", add: [{ row: v("SOLD2", used) }] });
  check("a restored voucher is not counted twice", !((await get("salesHistory")) ?? []).some((x) => x.code === "SOLD2") && (await find("SOLD2")).soldPrice === 5, await get("salesHistory"));

  // ---- two screens ----
  await patch("vouchers", { by: "code", add: [{ row: v("FROMA"), front: true }] });
  await patch("vouchers", { by: "code", add: [{ row: v("FROMB"), front: true }], remove: ["SOLD2"] });
  const codes = (await get("vouchers")).map((x) => x.code);
  check("two open screens both keep their work", codes.includes("FROMA") && codes.includes("FROMB") && !codes.includes("SOLD2"), codes);
  check("changes for a list the server doesn't have ask for all of it", (await patch("pppoeCustomers", { by: "id", add: [] })).status === 422);

  // ---- a customer ----
  const rt = { "x-hsp-rt": "tok-business-123456" };
  const login = (code) => call("POST", "/api/portal/voucher", { username: code }, "", rt);
  const act = (code, action, more = {}, who = own) => call("POST", "/api/customers/action", { code, action, ...more }, who);
  let r = await login("LIVE1");
  check("a voucher signs in", r.status === 200, r);
  await act("LIVE1", "block");
  r = await login("LIVE1");
  check("a blocked customer cannot sign in", r.status === 403 && r.body.code === "blocked", r);
  await patch("vouchers", { by: "code", unset: { LIVE1: ["hold"] } });
  check("an older screen cannot lift the block by accident", (await login("LIVE1")).status === 403);
  await act("LIVE1", "unblock");
  check("unblocked, they sign in again", (await login("LIVE1")).status === 200);
  await act("LIVE1", "pause");
  check("paused, they stay out", (await login("LIVE1")).body.code === "paused");
  await act("LIVE1", "resume");
  await patch("vouchers", { by: "code", set: { LIVE1: { status: "Used", usedAtMs: now, activatedAtMs: now, expiresAtMs: now + DAY } } });
  const end = (await find("LIVE1")).expiresAtMs;
  r = await act("LIVE1", "extend", { minutes: 120 });
  check("extending gives the customer two more hours", r.status === 200 && Math.abs((await find("LIVE1")).expiresAtMs - end - 7200_000) < 2000, [end, r]);
  r = await act("LIVE1", "topup", { gb: 2 });
  check("a top up adds the data", r.status === 200 && (await find("LIVE1")).extraBytes === 2e9, r);
  check("nonsense amounts are refused", (await act("LIVE1", "extend", { minutes: -5 })).status === 400 && (await act("LIVE1", "topup", { gb: "x" })).status === 400);
  check("a stranger cannot do any of it", (await act("LIVE1", "block", {}, "")).status === 401);
  await act("LIVE1", "end");
  check("a deleted customer cannot sign in again", (await login("LIVE1")).status === 403);

  // ---- vouchers nobody has used yet: one or a whole batch ----
  {
    const bulk = (codes, action, more = {}, who = own) => call("POST", "/api/vouchers/action", { codes, action, ...more }, who);
    await patch("vouchers", { by: "code", add: ["UN1", "UN2", "UN3"].map((c) => ({ row: v(c), front: true })).concat([{ row: v("UNUSED", { ...used, activatedAtMs: now, expiresAtMs: now + DAY }), front: true }]) });
    const all = ["UN1", "UN2", "UN3", "UNUSED"];
    let u = await bulk(all, "block");
    check("unused: blocking a batch leaves the used one alone", u.status === 200 && u.body.changed.length === 3 && !(await find("UNUSED")).hold && (await find("UN1")).hold === "blocked", u);
    check("unused: a blocked one does not sign in", (await login("UN1")).body.code === "blocked");
    check("unused: a blocked one is not sold nor texted", (await bulk(["UN1"], "sold")).status === 409 && (await call("POST", "/api/sms/voucher", { code: "UN1", phone: "0244123456" }, own)).status === 409);
    u = await bulk(all, "unblock");
    check("unused: unblocked again", u.body.changed?.length === 3 && !(await find("UN1")).hold, u);
    u = await bulk(all, "extend", { minutes: 60 });
    check("unused: more time for the batch only", u.body.changed?.length === 3 && (await find("UN2")).extraSeconds === 3600 && !(await find("UNUSED")).extraSeconds, u);
    u = await bulk(all, "topup", { gb: 1 });
    check("unused: more data, or a clear no when it is unlimited", u.status === 200 ? (await find("UN2")).extraBytes === 1e9 : u.status === 409 && /unlimited/.test(u.body.message), u);
    check("unused: nonsense amounts are refused", (await bulk(all, "extend", { minutes: -1 })).status === 400 && (await bulk(all, "topup", { gb: "x" })).status === 400 && (await bulk(all, "nope")).status === 400 && (await bulk([], "block")).status === 400);
    u = await bulk(["UN1"], "sold");
    const sold = await find("UN1");
    check("unused: marked as sold, it counts at today's price and its clock has not started", u.status === 200 && sold.status === "Used" && sold.soldPrice === 8 && !sold.activatedAtMs && !sold.expiresAtMs, sold);
    await patch("vouchers", { by: "code", set: { UN1: { status: "Available" } }, unset: { UN1: ["soldByHandMs", "usedAtMs"] } });
    check("unused: an older screen does not undo the sale", (await find("UN1")).status === "Used" && !!(await find("UN1")).soldByHandMs, await find("UN1"));
    await bulk(["UN1"], "unsold");
    const back = await find("UN1");
    check("unused: put back, the sale is gone", back.status === "Available" && back.soldPrice === undefined && !back.usedAtMs && !back.soldByHandMs, back);
    await bulk(["UN1"], "sold");
    check("unused: a sold one still signs in", (await login("UN1")).status === 200);
    check("unused: a really used one cannot be put back", (await bulk(["UNUSED"], "unsold")).status === 409);
    check("unused: not for strangers, unknown agents or another business", (await bulk(all, "block", {}, "")).status === 401 && (await bulk(["UN2"], "agent", { agentId: "nobody" })).status === 400);
    const other = (await call("POST", "/api/auth/register", { name: "Esi", businessName: "Esi Net", email: "esi-unused@x.test", password: "esi-password-1" })).cookie;
    check("unused: another business cannot reach them", (await bulk(["UN2"], "block", {}, other)).status === 409 && !(await find("UN2")).hold);
    // Given to someone for free: out of the revenue, and back when that was a mistake.
    u = await bulk(["UNUSED", "UN2"], "free");
    const gift = await find("UNUSED");
    check("free: one a customer is on and an unused one are no sales any more", u.body.changed?.length === 2 && gift.saleType === "Giveaway" && gift.status === "Used" && gift.activatedAtMs === now && (await find("UN2")).status === "Available", [u, gift]);
    const was = gift.freeByHand?.was;
    await patch("vouchers", { by: "code", set: { UNUSED: { saleType: was } }, unset: { UNUSED: ["freeByHand"] } });
    check("free: an older screen does not make it a sale again", (await find("UNUSED")).saleType === "Giveaway" && !!(await find("UNUSED")).freeByHand);
    check("free: it still signs in", (await login("UN2")).status === 200 && (await find("UN2")).saleType === "Giveaway" && (await find("UN2")).soldPrice === undefined, await find("UN2"));
    check("free: not twice, and only the owner", (await bulk(["UNUSED"], "free")).status === 409 && (await bulk(["UN3"], "free", {}, "")).status === 401 && (await bulk(["UN3"], "paid")).status === 409);
    await bulk(["UNUSED", "UN2"], "paid");
    const again = await find("UNUSED");
    check("free: counted again, at the price it was sold at", again.saleType === was && !again.freeByHand && again.soldPrice === gift.soldPrice && (await find("UN2")).saleType !== "Giveaway" && !(await find("UN2")).freeByHand, [again, await find("UN2")]);
    await bulk(["UN3"], "sold"); await bulk(["UN3"], "free");
    const waits = await find("UN3");
    check("free: one only marked as sold is unused again, and free", waits.status === "Available" && waits.saleType === "Giveaway" && !waits.soldByHandMs && waits.soldPrice === undefined && waits.freeByHand.was === "Unassigned", waits);
    await patch("vouchers", { by: "code", add: [{ row: v("PAIDON", { ...used, saleType: "Online" }), front: true }] });
    u = await bulk(["PAIDON"], "free");
    check("free: not one that was paid online", u.status === 409 && /paid online/.test(u.body.message), u);
    await patch("vouchers", { by: "code", remove: [...all, "PAIDON"] });
  }

  // ---- loyalty and clean-up settings ----
  await save("loyaltySettings", { strategy: "same", all: { enabled: true, pointsPerHourOnline: 5, pointsToVoucherThreshold: 10, rewardPackageName: "Reward" }, sites: {} });
  await save("voucherCleanup", { all: { enabled: true, clearAfterDays: 30 }, routers: {} });
  check("loyalty and clean-up settings are saved", (await get("loyaltySettings")).all.enabled === true && (await get("voucherCleanup")).all.clearAfterDays === 30);
  check("points cannot be written by a screen, nor redeemed without having them", (await save("loyaltyPoints", { x: { points: 999 } })).status === 403 && (await act("LIVE2", "redeem")).status === 400);

  // ---- agents ----
  const perms = { "voucher.generate": "Allowed", "voucher.sell": "Allowed" };
  const agent = (id, more = {}) => ({ id, name: `Agent ${id}`, username: id, email: `${id}@x.test`, password: "first-password-1", status: "Active", role: "Agent", permissions: perms, routerIp: "10.0.0.1", walletBalance: 0, ...more });
  await save("agents", [agent("a1", { limits: { active: true, dailyVoucherLimit: 2, dailySalesLimit: 0 } }), agent("a2", { limits: { dailyVoucherLimit: 1, dailySalesLimit: 1 } })]);
  const a1 = await call("POST", "/api/auth/login", { email: "a1@x.test", password: "first-password-1" });
  const a2 = await call("POST", "/api/auth/login", { email: "a2@x.test", password: "first-password-1" });
  {
    await patch("vouchers", { by: "code", add: [{ row: v("GIVE1", { agentId: "agent-owner-default" }), front: true }] });
    const give = await call("POST", "/api/vouchers/action", { codes: ["GIVE1"], action: "agent", agentId: "a1" }, own);
    const give1 = await find("GIVE1");
    check("unused: one voucher given to an agent on its router", give.status === 200 && (await get("voucherBatches")).find((b) => b.id === give1.batchId)?.assignedAgentIds.join() === "a1", [give, give1]);
    // a1 may sell, and nothing else: not block (no permission), nor what only the owner does.
    const tries = [];
    for (const more of [{ action: "free" }, { action: "paid" }, { action: "extend", minutes: 60 }, { action: "topup", gb: 1 }, { action: "agent", agentId: "a2" }, { action: "block" }]) tries.push((await call("POST", "/api/vouchers/action", { codes: ["GIVE1"], ...more }, a1.cookie)).status);
    check("unused: an agent cannot use the owner's actions", tries.every((s) => s === 403), tries);
    check("unused: an agent who may sell marks their own voucher sold", (await call("POST", "/api/vouchers/action", { codes: ["GIVE1"], action: "sold" }, a1.cookie)).status === 200);
    await patch("vouchers", { by: "code", remove: ["GIVE1"] });
  }
  check("agents sign in", a1.status === 200 && a2.status === 200, [a1.body, a2.body]);
  const mine = (id, n) => ({ by: "code", add: Array.from({ length: n }, (_, i) => ({ row: v(`${id.toUpperCase()}X${i}`, { agentId: id, generatedAtMs: Date.now() }), front: true })) });
  await patch("vouchers", mine("a1", 4), a1.cookie);
  await patch("vouchers", mine("a2", 4), a2.cookie);
  const by = async (id) => (await get("vouchers")).filter((x) => x.agentId === id).length;
  check("a daily limit really stops an agent", (await by("a1")) === 2, await by("a1"));
  check("limits saved before they worked don't stop anyone", (await by("a2")) === 4, await by("a2"));
  check("an agent cannot block customers without permission", (await act("LIVE2", "block", {}, a1.cookie)).status === 403);
  check("an agent cannot reset passwords", (await call("POST", "/api/agents/reset-password", { agentId: "a2" }, a1.cookie)).status >= 401);
  await sleep(1100); // sign-outs count to the second
  r = await call("POST", "/api/agents/reset-password", { agentId: "a1" }, own);
  const fresh = r.body.temporaryPassword;
  check("the owner gets a new password for the agent", r.status === 200 && String(fresh ?? "").length >= 8, r.status);
  check("the old password stops working, the new one works", (await call("POST", "/api/auth/login", { email: "a1@x.test", password: "first-password-1" })).status === 401 && (await call("POST", "/api/auth/login", { email: "a1@x.test", password: fresh })).status === 200);
  check("the agent was signed out", (await call("GET", "/api/auth/me", undefined, a1.cookie)).status === 401);

  // ---- an agent and the router ----
  const job = (body, who) => call("POST", "/api/routers/jobs", { ip: "10.0.0.1", ...body }, who);
  await patch("agents", { by: "id", set: { a2: { routerIp: "10.0.0.1", permissions: { "users.terminateOwn": "Allowed" } } } });
  check("an agent's new vouchers go to their router at once", (await job({ action: "sync-vouchers" }, a2.cookie)).status === 200);
  check("an agent can sign out their own customer", (await job({ action: "kick-user", username: "A2X0" }, a2.cookie)).status === 200, await job({ action: "kick-user", username: "A2X0" }, a2.cookie));
  check("an agent cannot sign out someone unknown", (await job({ action: "kick-user", username: "NOBODY", mac: "AA:BB:CC:DD:EE:FF" }, a2.cookie)).status === 403);
  check("an agent cannot run commands on a router", (await job({ script: "/system reboot" }, a2.cookie)).status === 403 && (await job({ action: "reboot" }, a2.cookie)).status === 403);
  check("an agent cannot reach another router", (await job({ ip: "10.0.0.9", action: "sync-vouchers" }, a2.cookie)).status === 403);

  // ---- an agent's ID photos ----
  const photo = "data:image/png;base64,iVBORw0KGgo=";
  const idPhoto = (body, who) => call("POST", "/api/agents/id-photo", body, who);
  check("an agent needs permission to add ID photos", (await idPhoto({ kind: "idFront", image: photo }, a2.cookie)).status === 403);
  await patch("agents", { by: "id", set: { a2: { permissions: { "settings.editProfile": "Allowed" } } } });
  r = await idPhoto({ kind: "idFront", image: photo, agentId: "a1" }, a2.cookie);
  const files = await get("applicationFiles");
  check("an agent's ID photo is kept, under their own name only", r.status === 200 && files?.a2?.idFront === photo && !files?.a1, [r, Object.keys(files ?? {})]);
  check("only photos are taken", (await idPhoto({ kind: "face", image: "data:text/html;base64,PGI+" }, a2.cookie)).status === 400 && (await idPhoto({ kind: "__proto__", image: photo }, a2.cookie)).status === 400);
  check("a visitor cannot add ID photos", (await idPhoto({ kind: "face", image: photo, agentId: "a2" }, "")).status === 401);

  // ---- WhatsApp links outside Ghana ----
  await save("region", { country: "Kenya" });
  await save("captivePortalConfigs", { "10.0.0.1": { whatsappNumber: "0712345678" } });
  r = await call("GET", "/api/portal/config?rt=tok-business-123456");
  check("the WhatsApp link uses the business's own country", r.body.design?.whatsappIntl === "254712345678", r.body.design?.whatsappIntl);

  // ---- the owner's own password ----
  const other = (await call("POST", "/api/auth/login", { email: "ama@x.test", password: "ama-password-1" })).cookie;
  await sleep(1100);
  r = await call("POST", "/api/auth/password", { currentPassword: "ama-password-1", newPassword: "ama-password-2" }, own);
  check("a new password keeps this browser signed in", r.status === 200 && (await call("GET", "/api/auth/me", undefined, r.cookie)).status === 200, r);
  check("a new password signs the other devices out", (await call("GET", "/api/auth/me", undefined, other)).status === 401);
} catch (e) {
  check("business test ran", false, String(e?.stack ?? e));
} finally {
  child.kill("SIGTERM");
  await sleep(500);
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failed} failed`);
if (failed) console.log(out.slice(-1500));
process.exit(failed ? 1 : 0);
