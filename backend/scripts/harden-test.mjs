// Strangers, floods and damaged requests must not stop the server or shut real people out.
// Starts the built backend on a throw-away data folder.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-harden-"));
const port = 7300 + Math.floor(Math.random() * 300);
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, PORT: String(port), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", HOTSPOTPRO_RADIUS: "off", HOTSPOTPRO_WINBOX_RELAY: "off", NODE_ENV: "development" };
delete env.SUPABASE_URL;
const child = spawn(process.execPath, ["dist/server.mjs"], { cwd: dir, env, stdio: "ignore" });
let pass = 0, failed = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(extra)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (method, url, body, headers = {}) => {
  const r = await fetch(base + url, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }).catch((e) => ({ status: String(e), headers: new Headers(), json: async () => ({}) }));
  return { status: r.status, body: await r.json().catch(() => ({})), cookie: (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ") };
};
const alive = async () => (await call("GET", "/api/health")).status === 200;
try {
  for (let i = 0; i < 60 && !(await alive()); i++) await sleep(250);
  const health = (await call("GET", "/api/health")).body;
  check("the public status page does not say how many businesses there are", health.ok === true && !("businesses" in health));

  // ---- signing up ----
  const same = await Promise.all([1, 2].map(() => call("POST", "/api/auth/register", { name: "Site Owner", businessName: "Site", email: "site@x.test", password: "site-password-1" })));
  check("the button pressed twice makes one account", same.filter((r) => r.status < 300).length === 1, same.map((r) => r.status));
  const crowd = await Promise.all(Array.from({ length: 15 }, (_, k) => call("POST", "/api/auth/register", { name: `P ${k}`, businessName: `Net ${k}`, email: `p${k}@x.test`, password: "a-password-1" })));
  check("fifteen people behind one phone network can all sign up", crowd.every((r) => r.status < 300 && r.cookie), crowd.map((r) => r.status));
  const own = crowd[0].cookie;
  check("only the first account is the super admin", (await call("GET", "/api/super/tenants", undefined, { cookie: own })).status === 403);
  let more = 0;
  for (let k = 0; k < 10; k += 1) if ((await call("POST", "/api/auth/register", { name: "Q", businessName: `Q ${k}`, email: `q${k}@x.test`, password: "a-password-1" })).status < 300) more += 1;
  check("but not hundreds from one place", more < 10, more);

  // ---- guessing passwords ----
  let guesses = 0;
  for (let k = 0; k < 130; k += 1) { const s = (await call("POST", "/api/auth/login", { email: `nobody${k}@x.test`, password: "guess-guess-1" })).status; if (s === 429) break; guesses += 1; }
  check("trying one password on many names is stopped", guesses >= 90 && guesses <= 101, guesses);

  // ---- damaged and huge requests ----
  check("a damaged cookie is ignored, not an error", (await call("GET", "/api/health", undefined, { cookie: "hotspotpro_session=%E0%A4%A; x=%" })).status === 200 && (await call("GET", "/api/state", undefined, { cookie: "hotspotpro_session=%E0%A4%A; hsp_session=%E0%A4%A" })).status < 500);
  const big = JSON.stringify({ x: "a".repeat(6 * 1024 * 1024) });
  check("a stranger cannot send 6 MB", (await call("POST", "/api/auth/login", big)).status === 413);
  const saved = await call("PUT", "/api/state/notes", { value: "a".repeat(6 * 1024 * 1024) }, { cookie: own });
  check("somebody signed in still can (their saved lists)", saved.status !== 413 && saved.status !== 503 && typeof saved.status === "number", saved.status);
  const raw = (text) => new Promise((done) => { const s = net.connect(port, "127.0.0.1", () => s.write(text)); let got = ""; s.on("data", (d) => { got += d; }); s.on("close", () => done(got)); s.on("error", () => done(got)); setTimeout(() => s.destroy(), 1500); });
  check("a wrong length is refused before anything is sent", (await raw("POST /api/auth/login HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 900000000\r\n\r\n")).includes("413"));
  await raw("POST /api/auth/login HTTP/1.1\r\nHost: x\r\nContent-Length: 5000\r\n\r\n{");
  await raw("GET /%E0%A4%A HTTP/1.1\r\nHost: x\r\n\r\n");
  await raw("nonsense\r\n\r\n");
  check("the server is still there after all that", await alive());

  // ---- a router's own way of writing how long it is on ----
  await call("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Shop", provisioningToken: "tok-harden-0001", siteId: "s", status: "Online" }] }, { cookie: own });
  const checkIn = async (k) => (await (await fetch(`${base}/api/provision/tok-harden-0001/control?cpu=1&free=1&total=2&up=1w2d03:04:${10 + k}`)).text()).length;
  const sizes = [];
  for (let k = 0; k < 12; k += 1) sizes.push(await checkIn(k));
  check("a router with nothing new gets the short answer over the internet too", sizes[0] > 60_000 && Math.min(...sizes.slice(6)) < 6000, sizes);
  const row = (await call("GET", "/api/state/routers", undefined, { cookie: own })).body.value?.[0];
  check("and the dashboard shows how long it is on", row?.uptime === "1w2d3h4m21s", row?.uptime);

  // ---- an open dashboard asks "anything new?" ----
  const visit = (users, cpu) => fetch(`${base}/api/provision/tok-harden-0001/control?cpu=${cpu}&free=1&total=2&up=1w2d03:05:00&active=${users ? 1 : 0}&users=${users}`).then((r) => r.text());
  await visit("", 5);
  let seq = (await call("GET", "/api/state", undefined, { cookie: own })).body.seq;
  const news = async () => { const t = Date.now(); const r = await call("GET", `/api/state?since=${seq}&wait=1`, undefined, { cookie: own }); return { ms: Date.now() - t, keys: Object.keys(r.body.docs ?? {}), seq: r.body.seq }; };
  let ask = news(); await sleep(300);
  for (let k = 0; k < 6; k += 1) { await visit("", 10 + k); await sleep(250); }
  const quiet = await Promise.race([ask, sleep(500).then(() => null)]);
  check("a router's processor figures alone do not answer every open dashboard", quiet === null, quiet);
  await visit(",GUEST1", 20);
  const guest = await Promise.race([ask, sleep(1500).then(() => null)]);
  check("a customer who connects shows at once", !!guest && guest.keys.includes("activeUsers") && guest.keys.includes("routers"), guest);
  if (guest) seq = guest.seq;
  await visit(",GUEST1", 33); await visit(",GUEST1", 34);
  ask = news();
  check("and figures that came in between wait a little too", (await Promise.race([ask, sleep(1500).then(() => null)])) === null);
  const late = await ask;
  check("but do arrive", late.ms < 17_000 && late.keys.includes("routers"), late);

  // ---- more than 40 customers on one router ----
  const many = Array.from({ length: 120 }, (_, k) => `BUSY${k}`);
  await call("PUT", "/api/state/packages", { value: [{ id: "p", name: "Day", price: "GHS 5", durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, status: "Active", applyToAllSites: true }] }, { cookie: own });
  await call("PUT", "/api/state/vouchers", { value: many.map((code) => ({ code, password: null, packageName: "Day", status: "Available", delivery: "Print", saleType: "Retail", generatedAtMs: Date.now(), generatedAt: "", agentId: "own", batchId: null })) }, { cookie: own });
  const first40 = many.slice(0, 40).join(",");
  const beat = (users, active) => fetch(`${base}/api/provision/tok-harden-0001/pending?active=${active}&users=,${users}`).then((r) => r.text());
  const read = async (key) => (await call("GET", `/api/state/${key}`, undefined, { cookie: own })).body.value;
  await beat(first40, 120);
  const script = await visit(`,${first40}`, 40).then(() => fetch(`${base}/api/provision/tok-harden-0001/control?cpu=1&free=1&total=2&up=1w2d03:06:00&active=120&users=,${first40}`)).then((r) => r.text());
  check("the router is told to post everybody's name", script.includes("/tok-harden-0001/users"));
  await fetch(`${base}/api/provision/tok-harden-0001/users`, { method: "POST", headers: { "content-type": "text/plain" }, body: "," + many.join(",") });
  await beat(first40, 120);
  const used = (await read("vouchers")).filter((v) => v.status === "Used" && v.activatedAtMs).length;
  check("the clock of every voucher starts, not only of the first 40", used === 120, used);
  await fetch(`${base}/api/provision/tok-harden-0001/control?cpu=1&free=1&total=2&up=1w2d03:06:10&active=120&users=,${first40}`);
  check("all 120 are shown online, and stay so", (await read("routers"))[0].liveUsers.length === 120 && (await read("activeUsers")).length === 120, [(await read("routers"))[0].liveUsers.length, (await read("activeUsers")).length]);
  await beat("BUSY1,BUSY2", 2);
  check("when most have left, only those still there remain", (await read("routers"))[0].liveUsers.length === 2, (await read("routers"))[0].liveUsers.length);

  // ---- payment messages from strangers ----
  const posts = await Promise.all(Array.from({ length: 200 }, (_, k) => call("POST", "/api/webhooks/hubtel", { Data: { ClientReference: `none-${k}` } })));
  check("a flood of made-up payment messages is turned away", posts.some((r) => r.status === 429) && !posts.some((r) => r.status >= 500), posts.filter((r) => r.status === 429).length);
  check("and the server still answers", await alive());

  // ---- the guard over the whole server ----
  const from = (ip, extra = {}) => ({ "x-forwarded-for": ip, ...extra });
  const many2 = async (count, one) => { const out = []; for (let i = 0; i < count; i += 100) out.push(...await Promise.all(Array.from({ length: Math.min(100, count - i) }, (_, k) => one(i + k)))); return out.map((r) => r.status); };
  const times = (list, status) => list.filter((s) => s === status).length;
  for (const p of ["/api/.env", "/api/wp-login.php", "/api/.git/config", "/api/phpmyadmin/", "/api/backup.sql"]) await call("GET", p, undefined, from("41.0.0.1"));
  const scan = await call("GET", "/api/public/none", undefined, from("41.0.0.1"));
  check("someone looking for ways in is shut out", scan.status === 429, scan.status);
  check("...and asking for a password is not", (await call("POST", "/api/auth/login", { email: "p0@x.test", password: "a-password-1" }, from("41.0.0.1"))).status === 200);
  check("...nor is a signed-in person behind the same address", (await call("GET", "/api/state", undefined, from("41.0.0.1", { cookie: own }))).status === 200);
  check("...nor the router there", (await fetch(`${base}/api/provision/tok-harden-0001/pending?active=0&users=`, { headers: from("41.0.0.1") })).status === 200);
  check("...nor anybody elsewhere", (await call("GET", "/api/public/none", undefined, from("41.0.0.2"))).status !== 429);
  const poke = await many2(200, (k) => call("GET", `/api/nothing-${k}`, undefined, from("41.0.0.3")));
  check("trying one address after another is stopped", times(poke, 404) >= 100 && times(poke, 429) + times(await many2(5, () => call("GET", "/api/nothing", undefined, from("41.0.0.3"))), 429) >= 5, [times(poke, 404), times(poke, 429)]);
  const v6 = await many2(6, (k) => call("GET", `/api/x${k}.php`, undefined, from(`2c0f:f8f0:1:2::${k + 1}`)));
  check("a new IPv6 address of the same line does not help", times(v6, 404) >= 5 && (await call("GET", "/api/nothing", undefined, from("2c0f:f8f0:1:2:9:9:9:9"))).status === 429, v6);
  const shop = await many2(1200, () => call("GET", "/api/portal/config?rt=tok-harden-0001", undefined, from("41.0.0.4")));
  check("a full shop opening the login page at once is not stopped by the guard", times(shop, 200) === 1200, shop.find((s) => s !== 200));
  const flood = await many2(2600, () => call("GET", "/api/health", undefined, from("41.0.0.5")));
  check("a flood from one address is cut off", times(flood, 429) > 0 && times(flood, 200) >= 1900, [times(flood, 200), times(flood, 429)]);
  const boss = same.find((r) => r.cookie)?.cookie;
  const report = (await call("GET", "/api/super/protection", undefined, { cookie: boss })).body;
  check("the super admin sees who was turned away", report.refused > 0 && report.blocked?.some((b) => b.address === "41.0.0.1"), report);
  check("a business does not", (await call("GET", "/api/super/protection", undefined, { cookie: own })).status === 403);
  await call("POST", "/api/super/protection", { address: "41.0.0.1" }, { cookie: boss });
  check("and can let an address in again", (await call("GET", "/api/public/none", undefined, from("41.0.0.1"))).status !== 429);

  // ---- one account tried from everywhere ----
  const mine = await call("POST", "/api/auth/login", { email: "p3@x.test", password: "a-password-1" }, from("41.1.0.1"));
  const bots = []; for (let k = 0; k < 60; k += 1) bots.push((await call("POST", "/api/auth/login", { email: "p3@x.test", password: `wrong-${k}-pass` }, from(`41.2.0.${k + 1}`))).status);
  check("a network of bots on one account is stopped", times(bots, 401) === 50 && times(bots, 429) === 10, [times(bots, 401), times(bots, 429)]);
  check("the owner still gets in on a phone used before", (await call("POST", "/api/auth/login", { email: "p3@x.test", password: "a-password-1" }, from("41.1.0.9", { cookie: mine.cookie }))).status === 200);
} catch (error) {
  check("no error", false, String(error));
} finally {
  child.kill();
  console.log(`\n${pass} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
