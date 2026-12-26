// How the built backend holds up with many businesses and many people at once, on this computer.
//   node scripts/crowd-test.mjs [businesses=1000] [dashboards=1000]
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const N = Number(process.argv[2]) || 1000, OPEN = Number(process.argv[3]) || 1000;
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-crowd-"));
const port = 4900 + Math.floor(Math.random() * 90), now = Date.now();
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { ok ? (passed += 1) : (failed += 1); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail === "" ? "" : `  (${detail})`}`); };
const salt = crypto.randomBytes(16), password = crypto.randomBytes(6).toString("hex");
const hash = `scrypt$${salt.toString("hex")}$${crypto.scryptSync(password, salt, 64).toString("hex")}`;
const doc = (value) => ({ value, rev: 1, seq: 1, updatedAt: new Date(now).toISOString(), updatedBy: "t" });
const tok = (i) => `tok${String(i).padStart(29, "0")}`;
const db = { version: 2, tenants: {}, data: {}, accounts: [], secrets: {}, events: [], audit: [], platform: { signupOpen: true } };
for (let i = 0; i < N; i += 1) {
  const id = `b${i}`;
  db.tenants[id] = { id, name: `Business ${i}`, status: "active", ownerAccountId: `o${i}`, createdAt: new Date(now).toISOString() };
  db.accounts.push({ id: `o${i}`, email: `o${i}@x.test`, role: "admin", tenantId: id, passwordHash: hash, createdAt: new Date(now).toISOString() });
  db.data[id] = { seq: 1, state: {
    routers: doc([{ ip: "10.0.0.1", name: "R", provisioningToken: tok(i), siteId: "s", status: "Online" }]),
    packages: doc([{ id: "p", name: "Day", price: "GHS 5", durationValue: 1, durationUnit: "Days", downloadMbps: 5, uploadMbps: 5, fupValue: null, fupUnit: "GB", status: "Active", applyToAllSites: true }]),
    vouchers: doc(Array.from({ length: 200 }, (_, k) => ({ code: `V${i}X${k}`, password: null, packageName: "Day", status: "Available", delivery: "Print", saleType: "Retail", generatedAtMs: now, generatedAt: "", agentId: "own", batchId: null }))),
  }, payments: {}, smsLog: [], radiusSessions: {}, usage: {}, nas: {}, nasLinks: {}, beats: {}, outages: {}, provisioning: {} };
}
fs.writeFileSync(path.join(data, "db.json"), JSON.stringify(db));
// Stand-in for Supabase, so the server saves as it does live; nothing leaves this computer.
const away = path.join(data, "supabase.mjs");
fs.writeFileSync(away, `globalThis.fetch = async (input, init = {}) => { await new Promise((r) => setTimeout(r, 40)); return (init.method ?? "GET") === "GET" ? Response.json([]) : new Response(null, { status: 201 }); };`);
const server = spawn(process.execPath, ["--import", pathToFileURL(away).href, "dist/server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_RADIUS: "off", HOTSPOTPRO_FLOW_PORT: "20559", HOTSPOTPRO_SESSION_SECRET: crypto.randomBytes(16).toString("hex"), SUPABASE_URL: "https://fake.test", SUPABASE_SERVICE_ROLE_KEY: "k".repeat(40), NODE_OPTIONS: "--max-old-space-size=400" }, stdio: ["ignore", "ignore", "pipe"] });
let errors = ""; server.stderr.on("data", (d) => (errors += d));
const agent = new http.Agent({ keepAlive: true, maxSockets: 6000 });
// Windows refuses some of hundreds of brand new connections made in one instant: those knock once more, as a browser does.
const call = async (...a) => { let r = await once(...a); for (let k = 0; k < 3 && /ECONNREFUSED/.test(r.body); k += 1) { await new Promise((w) => setTimeout(w, 50)); r = await once(...a); } return r; };
const once = (method, p, { headers = {}, body } = {}) => new Promise((resolve) => {
  const t = performance.now();
  const req = http.request({ host: "127.0.0.1", port, path: p, method, agent, headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) } }, (res) => { let b = ""; res.on("data", (d) => (b += d)); res.on("end", () => resolve({ status: res.statusCode, ms: performance.now() - t, body: b, cookie: res.headers["set-cookie"]?.[0]?.split(";")[0] })); });
  req.on("error", (e) => resolve({ status: 0, ms: performance.now() - t, body: String(e) }));
  req.end(body ? JSON.stringify(body) : undefined);
});
const crowd = async (count, at, make) => { const out = []; let i = 0; const t = performance.now(); await Promise.all(Array.from({ length: at }, async () => { while (i < count) { const k = i; i += 1; out.push(await make(k)); } })); out.seconds = (performance.now() - t) / 1000; return out; };
const pct = (l, q) => Math.round([...l].map((r) => r.ms).sort((a, b) => a - b)[Math.floor((l.length - 1) * q)]);
const say = (l) => `${Math.round(l.length / l.seconds)}/s, middle ${pct(l, 0.5)} ms, slowest 1% ${pct(l, 0.99)} ms`;
const good = (l) => l.every((r) => r.status === 200);
const bad = (l) => JSON.stringify(l.find((r) => r.status !== 200) ?? "").slice(0, 200);
try {
  const t0 = performance.now(); let up = false;
  for (let k = 0; k < 150 && !up; k += 1) { up = (await call("GET", "/api/health")).status === 200; if (!up) await new Promise((r) => setTimeout(r, 200)); }
  check(`started with ${N} businesses and ${N * 200} vouchers`, up, `${Math.round(performance.now() - t0)} ms`);
  await new Promise((r) => setTimeout(r, 4000)); // the first save of everything
  const portal = await crowd(4000, 300, (k) => call("GET", `/api/portal/config?rt=${tok(k % N)}`));
  check("4,000 people open the login page, 300 at the same moment", good(portal) && pct(portal, 0.99) < 2000, good(portal) ? say(portal) : bad(portal));
  const shop = await crowd(400, 100, (k) => call("POST", "/api/portal/voucher", { headers: { "x-hsp-rt": tok(k % 2), "x-forwarded-for": "41.0.0.1" }, body: { username: `V${k % 2}X${k >> 1}`, mac: `AA:BB:CC:DD:${(k >> 8).toString(16).padStart(2, "0")}:${(k & 255).toString(16).padStart(2, "0")}` } }));
  check("400 customers of one place sign in within seconds", good(shop), good(shop) ? say(shop) : bad(shop));
  const guess = await crowd(200, 10, (k) => call("POST", "/api/portal/voucher", { headers: { "x-hsp-rt": tok(5), "x-forwarded-for": "41.0.0.9" }, body: { username: `NO${k}`, mac: `AA:00:00:00:00:${(k & 255).toString(16)}` } }));
  check("someone guessing codes is stopped", guess.filter((r) => r.status === 401).length === 60 && guess.filter((r) => r.status === 429).length === 140);
  let during = [];
  const logins = crowd(120, 60, (k) => call("POST", "/api/auth/login", { headers: { "x-forwarded-for": `42.0.0.${k}` }, body: { email: `o${k}@x.test`, password } }));
  let stop = false; const others = (async () => { while (!stop) during.push(await call("GET", `/api/portal/config?rt=${tok(during.length % N)}`)); })();
  const signed = await logins; stop = true; await others;
  check("120 owners sign in together", good(signed), good(signed) ? say(signed) : bad(signed));
  check("and the login page stays quick meanwhile", good(during) && pct(during, 0.95) < 250, `middle ${pct(during, 0.5)} ms, slowest 5% ${pct(during, 0.95)} ms`);
  const jar = signed.map((r) => r.cookie);
  const waiting = [];
  // In groups of 100: a computer takes only so many new connections in one instant.
  for (let k = 0; k < OPEN; k += 1) { waiting.push(call("GET", "/api/state?since=9999999&wait=1", { headers: { cookie: jar[k % 100] } })); if (k % 100 === 99) await new Promise((r) => setTimeout(r, 40)); }
  const news = call("GET", "/api/state?since=1&wait=1", { headers: { cookie: jar[110] } });
  await new Promise((r) => setTimeout(r, 1500));
  const busy = await crowd(1500, 100, (k) => call("GET", `/api/portal/config?rt=${tok(k % N)}`));
  check(`with ${OPEN} dashboards open the login page is still quick`, good(busy) && pct(busy, 0.99) < 1000, say(busy));
  const at = performance.now();
  const saved = await call("PUT", "/api/state/revenueSettings", { headers: { cookie: jar[110] }, body: { value: { dayStart: "06:00" } } });
  const heard = await news;
  check("a save is taken at once, and another open screen of that business hears it at once", saved.status === 200 && heard.body.includes("06:00") && performance.now() - at < 500, `save ${Math.round(saved.ms)} ms, heard after ${Math.round(performance.now() - at)} ms`);
  const held = await Promise.all(waiting);
  check("the waiting dashboards all got their answer", good(held) && Math.max(...held.map((r) => r.ms)) < 32_000, bad(held));
  check("no errors on the server", !/error|exception/i.test(errors), errors.slice(0, 300));
} finally {
  server.kill(); agent.destroy();
  await new Promise((r) => setTimeout(r, 500));
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
