// Checks that RADIUS (router logins + usage accounting) is routed to the right business,
// and that an older single-business database is upgraded without losing anything.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import dgram from "node:dgram";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECRET = "test-secret";
let pass = 0, failed = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = { "content-type": "application/json" };

function start(data, port, authPort, acctPort) {
  const child = spawn(process.execPath, ["dist/server.mjs"], {
    cwd: dir,
    env: {
      ...process.env,
      PORT: String(port),
      HOTSPOTPRO_DATA_DIR: data,
      HOTSPOTPRO_LOG: "off",
      HOTSPOTPRO_RADIUS: "on",
      HOTSPOTPRO_RADIUS_HOST: "127.0.0.1",
      HOTSPOTPRO_RADIUS_SECRET: SECRET,
      HOTSPOTPRO_RADIUS_PORT: String(authPort),
      HOTSPOTPRO_RADIUS_ACCT_PORT: String(acctPort),
      NODE_ENV: "development",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  return { child, out: () => out };
}
async function waitUp(base) { for (let i = 0; i < 40; i++) { try { if ((await fetch(base + "/api/health")).ok) return; } catch {} await sleep(250); } }

const attr = (type, value) => { const v = Buffer.isBuffer(value) ? value : Buffer.from(String(value)); return Buffer.concat([Buffer.from([type, v.length + 2]), v]); };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
function papEncrypt(password, auth) {
  const padded = Buffer.concat([Buffer.from(password), Buffer.alloc((16 - (password.length % 16)) % 16 || (password.length === 0 ? 16 : 0))]);
  const out = []; let prev = auth;
  for (let i = 0; i < padded.length; i += 16) {
    const key = crypto.createHash("md5").update(SECRET).update(prev).digest();
    const block = Buffer.from(padded.subarray(i, i + 16).map((b, n) => b ^ key[n]));
    out.push(block); prev = block;
  }
  return Buffer.concat(out);
}
function request(port, code, attrs, accounting = false) {
  return new Promise((resolve) => {
    const auth = crypto.randomBytes(16);
    const body = Buffer.concat(attrs);
    const header = Buffer.alloc(20);
    header[0] = code; header[1] = Math.floor(Math.random() * 255); header.writeUInt16BE(20 + body.length, 2);
    let packet;
    if (accounting) {
      Buffer.alloc(16).copy(header, 4);
      const reqAuth = crypto.createHash("md5").update(header).update(body).update(SECRET).digest();
      reqAuth.copy(header, 4);
    } else auth.copy(header, 4);
    packet = Buffer.concat([header, body]);
    const socket = dgram.createSocket("udp4");
    const timer = setTimeout(() => { socket.close(); resolve(null); }, 2000);
    socket.on("message", (msg) => { clearTimeout(timer); socket.close(); resolve(msg[0]); });
    socket.send(packet, port, "127.0.0.1");
    request.lastAuth = auth;
  });
}
async function login(port, user, password) {
  const auth = crypto.randomBytes(16);
  const attrs = [attr(1, user), attr(2, papEncrypt(password, auth)), attr(32, "some-router")];
  return new Promise((resolve) => {
    const body = Buffer.concat(attrs);
    const header = Buffer.alloc(20);
    header[0] = 1; header[1] = 7; header.writeUInt16BE(20 + body.length, 2); auth.copy(header, 4);
    const socket = dgram.createSocket("udp4");
    const timer = setTimeout(() => { socket.close(); resolve(null); }, 2000);
    socket.on("message", (msg) => { clearTimeout(timer); socket.close(); resolve(msg[0]); });
    socket.send(Buffer.concat([header, body]), port, "127.0.0.1");
  });
}
const acct = (port, status, user, id, inBytes, outBytes) =>
  request(port, 4, [attr(1, user), attr(40, u32(status)), attr(44, id), attr(42, u32(inBytes)), attr(43, u32(outBytes)), attr(46, u32(30)), attr(32, "some-router")], true);

const hashPw = (pw) => { const salt = crypto.randomBytes(16); return `scrypt$${salt.toString("hex")}$${crypto.scryptSync(pw, salt, 64).toString("hex")}`; };

// ========== 1. RADIUS routed per business ==========
{
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-rad-"));
  const port = 4900 + Math.floor(Math.random() * 100), authPort = 18120 + Math.floor(Math.random() * 400), acctPort = authPort + 1000;
  const base = `http://127.0.0.1:${port}`;
  const server = start(data, port, authPort, acctPort);
  try {
    await waitUp(base);
    const reg = async (name, email) => {
      const r = await fetch(base + "/api/auth/register", { method: "POST", headers: J, body: JSON.stringify({ name, businessName: `${name} WiFi`, email, password: "long-enough-pw" }) });
      return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
    };
    await reg("Super Admin", "super@example.com");
    const ama = await reg("Ama", "ama@example.com");
    const kofi = await reg("Kofi", "kofi@example.com");
    const put = (cookie, key, value) => fetch(base + `/api/state/${key}`, { method: "PUT", headers: { ...J, cookie }, body: JSON.stringify({ value }) });
    const pkg = (name) => ({ id: "p1", name, downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price: 3, status: "Active", validity: "1 day", devices: 1 });
    await put(ama, "packages", [pkg("Ama Daily")]);
    await put(kofi, "packages", [pkg("Kofi Daily")]);
    await put(ama, "vouchers", [{ code: "AMA-1111", password: null, packageName: "Ama Daily", status: "Unused" }]);
    await put(kofi, "vouchers", [{ code: "KOF-2222", password: null, packageName: "Kofi Daily", status: "Unused" }]);
    await sleep(300);

    const health = await (await fetch(base + "/api/health")).json();
    check("health reports cloud RADIUS on", health.radius === "on" && health.radiusHost === "127.0.0.1", JSON.stringify(health));

    await put(ama, "routers", [{
      name: "Ama Router", ip: "r-ama", status: "Online", provisioningStatus: "Provisioned",
      provisioningToken: "tok-ama-radius", loginMode: "cloud", hotspotEnabled: true,
      hotspotGatewayIp: "10.10.0.1", wanInterface: "ether1",
    }]);
    const script = await (await fetch(base + "/api/provision/tok-ama-radius")).text();
    check("cloud setup adds MikroTik /radius and use-radius=yes", script.includes("/radius add service=hotspot address=127.0.0.1") && script.includes("use-radius=yes") && script.includes("radius-accounting=yes"), script.slice(0, 400));
    const ctl = await (await fetch(base + "/api/provision/tok-ama-radius/control")).text();
    // Cloud mode: vouchers stay in the database and are checked by RADIUS at login; none are copied
    // onto the router (leftovers are swept).
    check("check-in keeps cloud RADIUS on the router", ctl.includes("HotspotPro login: cloud") && ctl.includes("use-radius=yes") && ctl.includes("/radius add") && !ctl.includes('user add name="AMA-1111"'), ctl.slice(0, 500));
    check("cloud check-in clears voucher users left on the router", ctl.includes(':local hpValid [:toarray ""]') && ctl.includes("/ip hotspot user remove $u"), "no sweep with an empty valid list");
    const portal = await fetch(base + "/api/portal/voucher", {
      method: "POST",
      headers: { ...J, "x-hsp-rt": "tok-ama-radius" },
      body: JSON.stringify({ username: "AMA-1111", password: "AMA-1111" }),
    });
    const portalBody = await portal.json();
    // RADIUS auth with no local push and no wait: straight to the router's login with the voucher.
    check("site portal Connect uses RADIUS auth (no local push)", portal.ok && portalBody.authMode === "radius" && portalBody.syncQueued === false && portalBody.waitMs <= 1000 && !portalBody.ticketId && /\/login#hpu=AMA-1111&hpp=AMA-1111$/.test(portalBody.continueUrl || ""), JSON.stringify(portalBody));

    check("RADIUS accepts Ama's voucher", (await login(authPort, "AMA-1111", "AMA-1111")) === 2);
    check("RADIUS accepts Kofi's voucher", (await login(authPort, "KOF-2222", "KOF-2222")) === 2);
    check("RADIUS rejects an unknown voucher", (await login(authPort, "NOPE-0000", "NOPE-0000")) === 3);
    check("RADIUS rejects a wrong password", (await login(authPort, "AMA-1111", "wrong")) === 3);

    check("accounting is accepted", (await acct(acctPort, 1, "AMA-1111", "sess-1", 0, 0)) === 5);
    await acct(acctPort, 3, "AMA-1111", "sess-1", 1000, 5000);
    await acct(acctPort, 3, "KOF-2222", "sess-2", 10, 20);
    await sleep(300);
    const a = await (await fetch(base + "/api/state", { headers: { cookie: ama } })).json();
    const k = await (await fetch(base + "/api/state", { headers: { cookie: kofi } })).json();
    const au = a.docs?.activeUsers?.value ?? [], ku = k.docs?.activeUsers?.value ?? [];
    check("Ama's Active Users shows only Ama's customer", au.length === 1 && au[0].voucherUsername === "AMA-1111", JSON.stringify(au.map((x) => x.voucherUsername)));
    // The router's check-in also reports AMA-1111 online: still ONE row (RADIUS rows used the source
    // address as router id, the check-in the site id, so every voucher showed twice).
    await fetch(base + "/api/provision/tok-ama-radius/control?active=1&users=,AMA-1111&cpu=1&free=1&total=2");
    const a2 = await (await fetch(base + "/api/state", { headers: { cookie: ama } })).json();
    const au2 = (a2.docs?.activeUsers?.value ?? []).filter((x) => String(x.voucherUsername).toUpperCase() === "AMA-1111");
    check("a voucher online via RADIUS and the check-in is listed once", au2.length === 1, JSON.stringify(au2.map((x) => ({ u: x.voucherUsername, r: x.routerIp, m: x.macAddress }))));
    check("Kofi's Active Users shows only Kofi's customer", ku.length === 1 && ku[0].voucherUsername === "KOF-2222");
    const av = a.docs?.vouchers?.value?.[0];
    check("Ama's voucher clock started (status Used)", av?.status === "Used" && !!av.activatedAtMs, JSON.stringify(av));

    // TP-Link and Cudy: they run the login themselves and ask RADIUS. Each login exactly as the device does it.
    {
      const A = (n) => `AC:84:C6:00:00:0${n}`, uam = "uamsecret12345678";
      const routers = [
        { ip: "r-ama", name: "Ama Router", status: "Online", provisioningStatus: "Provisioned", provisioningToken: "tok-ama-radius", loginMode: "cloud", hotspotGatewayIp: "10.10.0.1" },
        { ip: "tp1", name: "Omada site", vendor: "TP-Link", deviceKind: "gateway", status: "Offline", provisioningStatus: "Pending", provisioningToken: "tok-tplink-1", loginMode: "cloud" },
        { ip: "tp2", name: "Shop EAP", vendor: "TP-Link", deviceKind: "standalone", deviceMac: A(2), status: "Offline", provisioningStatus: "Pending", provisioningToken: "tok-tplink-2", loginMode: "cloud" },
        { ip: "cu1", name: "Cudy shop", vendor: "Cudy", deviceKind: "router", deviceMac: A(3), chilliSecret: uam, status: "Offline", provisioningStatus: "Pending", provisioningToken: "tok-cudy-1", loginMode: "cloud" },
      ];
      await put(ama, "routers", routers);
      await put(ama, "vouchers", ["TPA-1", "TPB-1", "CUD-1", "CUD-LONGER-CODE-12345"].map((code) => ({ code, password: null, packageName: "Ama Daily", status: "Unused" })));
      const say = async (path, token, body) => { const r = await fetch(base + path, { method: "POST", headers: { ...J, "x-hsp-rt": token }, body: JSON.stringify(body) }); return { ok: r.ok, status: r.status, ...(await r.json()) }; };
      const cfg = await (await fetch(base + "/api/portal/config?rt=tok-cudy-1")).json();
      check("Cudy: the login page opens for that device", cfg.routerIp === "cu1" && cfg.packages.length === 1, JSON.stringify(cfg).slice(0, 200));
      const buy = async (token, code) => say("/api/portal/voucher", token, { username: code, password: code });
      const via = [await buy("tok-tplink-1", "TPA-1"), await buy("tok-tplink-2", "TPB-1"), await buy("tok-cudy-1", "CUD-1"), await buy("tok-cudy-1", "CUD-LONGER-CODE-12345")];
      check("vouchers on all of them are checked by RADIUS, nothing is pushed", via.every((v) => v.ok && v.authMode === "radius" && v.syncQueued === false), JSON.stringify(via).slice(0, 400));
      // What the Cudy does with the scrambled password: undo it with its own copy of the UAM secret.
      const cudyLogin = async (code, secret) => {
        const challenge = crypto.randomBytes(16);
        const out = await say("/api/portal/chilli-pap", "tok-cudy-1", { rt: "tok-cudy-1", challenge: challenge.toString("hex"), password: code });
        const key = crypto.createHash("md5").update(challenge).update(secret).digest();
        const plain = Buffer.from(out.password ?? "", "hex").map((b, i) => b ^ key[i % 16]).toString("latin1").replace(/\0+$/, "");
        return login(authPort, code, plain);
      };
      check("Cudy: the scrambled voucher is accepted, a long one too", (await cudyLogin("CUD-1", uam)) === 2 && (await cudyLogin("CUD-LONGER-CODE-12345", uam)) === 2);
      check("Cudy: a wrong UAM secret on the device is refused", (await cudyLogin("CUD-1", "other")) === 3);
      check("a MikroTik's code is not given the Cudy scramble", (await say("/api/portal/chilli-pap", "tok-ama-radius", { rt: "tok-ama-radius", challenge: "0".repeat(32), password: "x" })).status === 404);
      const use = (user, id, called, nas) => request(acctPort, 4, [attr(1, user), attr(40, u32(1)), attr(44, id), attr(42, u32(0)), attr(43, u32(0)), attr(46, u32(1)), attr(30, called), attr(31, `CC-00-00-00-00-${id}`), ...(nas ? [attr(32, nas)] : [])], true);
      check("TP-Link: vouchers are accepted", (await login(authPort, "TPA-1", "TPA-1")) === 2 && (await login(authPort, "TPB-1", "TPB-1")) === 2);
      await use("TPA-1", "01", `${A(1).replace(/:/g, "-")}:Guest`, "");
      await use("TPB-1", "02", A(2).replace(/:/g, "-"), "TP-Link");
      await use("CUD-1", "03", A(3).replace(/:/g, "-"), "Cudy shop");
      await sleep(300);
      const docs = (await (await fetch(base + "/api/state", { headers: { cookie: ama } })).json()).docs;
      const at = (code) => docs.activeUsers.value.find((u) => u.voucherUsername === code)?.routerIp;
      check("each customer is counted under the right device", at("TPA-1") === "tp1" && at("TPB-1") === "tp2" && at("CUD-1") === "cu1", JSON.stringify([at("TPA-1"), at("TPB-1"), at("CUD-1")]));
      await fetch(base + "/api/routers/control", { headers: { cookie: ama } });
      const rows = (await (await fetch(base + "/api/state", { headers: { cookie: ama } })).json()).docs.routers.value;
      check("after the first customer they are set up and online", ["tp1", "tp2", "cu1"].every((ip) => { const r = rows.find((x) => x.ip === ip); return r.provisioningStatus === "Provisioned" && r.status === "Online"; }), JSON.stringify(rows.map((r) => [r.ip, r.provisioningStatus, r.status])));
      const map = async (ip) => (await fetch(base + `/api/routers/map?ip=${ip}`, { headers: { cookie: ama } })).json();
      const [m1, m2, m3] = [await map("tp1"), await map("tp2"), await map("cu1")];
      check("maps: the Omada access point is found with its customer; one alone is not drawn on itself", m1.devices.length === 1 && m1.devices[0].people.length === 1 && m2.devices.length === 0 && m2.online === 1 && m3.devices.length === 0 && m3.online === 1, JSON.stringify([m1, m2, m3].map((m) => [m.online, m.devices?.length])));
      await put(ama, "routers", rows.map((r) => (r.ip === "cu1" ? { ...r, disconnected: true } : r)));
      check("a Cudy that was disconnected lets nobody in", (await cudyLogin("CUD-1", uam)) === 3);
    }

    // Virtual Gateway: two Cudys on one gateway, no MikroTik and no maker's cloud. Each is told apart by its own NAS ID,
    // because a Cudy reports the address of its WiFi, not the one on its label.
    {
      const L = (n) => `80:AF:CA:00:00:0${n}`, uam = "vgsecret12345678", GB = 1e9;
      const before = (await (await fetch(base + "/api/state", { headers: { cookie: ama } })).json()).docs;
      await put(ama, "routers", [...before.routers.value, { ip: "vg1", name: "Hostel gateway", vendor: "Cloud", chilliSecret: uam, status: "Offline", provisioningToken: "cg-hostel-token-1", loginMode: "cloud",
        vgDevices: [{ id: "vg-hall1", name: "Hall Cudy", brand: "cudy", kind: "router", macAddress: L(1), addedAt: "" }, { id: "vg-roof2", name: "Roof Cudy", brand: "cudy", kind: "router", macAddress: L(5), addedAt: "" }] }]);
      const pk = before.packages.value;
      await put(ama, "packages", [...pk, { ...pk[0], id: "big", name: "Big data", fupValue: 10, fupUnit: "GB" }]);
      await put(ama, "vouchers", ["VGA-1", "VGB-1"].map((code) => ({ code, password: null, packageName: "Ama Daily", status: "Unused" })).concat({ code: "VGBIG", password: null, packageName: "Big data", status: "Unused" }));
      const chilli = (type, v) => { const val = Buffer.isBuffer(v) ? v : Buffer.from(v), h = Buffer.alloc(4); h.writeUInt32BE(14559); return attr(26, Buffer.concat([h, Buffer.from([type, val.length + 2]), val])); };
      const ask = (code, nas, wifi, phone, asChilli = true) => new Promise((resolve) => {
        const auth = crypto.randomBytes(16), body = Buffer.concat([attr(1, code), attr(2, papEncrypt(code, auth)), attr(30, wifi), attr(31, phone), attr(32, nas), ...(asChilli ? [chilli(8, "1.6")] : [])]), head = Buffer.alloc(20);
        head[0] = 1; head[1] = 9; head.writeUInt16BE(20 + body.length, 2); auth.copy(head, 4);
        const s = dgram.createSocket("udp4"), t = setTimeout(() => { s.close(); resolve(null); }, 3000);
        s.on("message", (m) => { clearTimeout(t); s.close(); const got = {}; for (let i = 20; i + 2 <= m.length; i += m[i + 1]) { const v = m.subarray(i + 2, i + m[i + 1]); if (m[i] === 26 && v.readUInt32BE(0) === 14559) got[v[4]] = v.subarray(6).readUInt32BE(0); } resolve({ code: m[0], got }); });
        s.send(Buffer.concat([head, body]), port0, "127.0.0.1");
      });
      const port0 = authPort, W1 = "82-AF-CA-10-00-01", W2 = "82-AF-CA-10-00-05";
      const one = await ask("VGA-1", "vg-hall1", W1, "CC-00-00-00-01-01"), two = await ask("VGB-1", "vg-roof2", W2, "CC-00-00-00-01-02");
      check("Virtual Gateway: vouchers are accepted on both Cudys", one?.code === 2 && two?.code === 2, JSON.stringify([one, two]));
      const start = (user, id, called, nas, phone) => request(acctPort, 4, [attr(1, user), attr(40, u32(1)), attr(44, id), attr(42, u32(0)), attr(43, u32(0)), attr(46, u32(1)), attr(30, called), attr(31, phone), attr(32, nas)], true);
      await start("VGA-1", "v1", W1, "vg-hall1", "CC-00-00-00-01-01");
      await start("VGB-1", "v2", W2, "vg-roof2", "CC-00-00-00-01-02");
      await sleep(300);
      const vg = (await (await fetch(base + "/api/state", { headers: { cookie: ama } })).json()).docs;
      const seen = vg.routers.value.find((r) => r.ip === "vg1").apSeen ?? {};
      check("Virtual Gateway: each Cudy's light is its own, under the address on its label", Object.keys(seen).sort().join() === [L(1), L(5)].join(), JSON.stringify(seen));
      const m = await (await fetch(base + "/api/routers/map?ip=vg1", { headers: { cookie: ama } })).json();
      check("Virtual Gateway: the map has the two Cudys once each, with their own customer", m.devices?.length === 2 && ["Hall Cudy:VGA-1", "Roof Cudy:VGB-1"].every((x) => m.devices.some((d) => `${d.name}:${d.people.map((p) => p.user)}` === x)), JSON.stringify(m.devices?.map((d) => [d.name, d.people.map((p) => p.user)])));
      const big = await ask("VGBIG", "vg-hall1", W1, "CC-00-00-00-01-03"), other = await ask("VGBIG", "vg-hall1", W1, "CC-00-00-00-01-03", false);
      check("Cudy: a voucher with 10 GB is not cut at 4 GB", big?.code === 2 && big.got[23] * 2 ** 32 + big.got[3] === 10 * GB, JSON.stringify(big));
      check("a make that knows one number only gets the most that fits", other?.got[3] === 2 ** 32 - 1 && other.got[23] === undefined, JSON.stringify(other));
    }

    // suspended business: RADIUS refuses
    const list = await (await fetch(base + "/api/super/tenants", { headers: { cookie: await (async () => { const r = await fetch(base + "/api/auth/login", { method: "POST", headers: J, body: JSON.stringify({ email: "super@example.com", password: "long-enough-pw" }) }); return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; "); })() } })).json();
    check("super admin can read the tenants list", list.tenants?.length === 3);
  } catch (e) { check("radius test ran", false, String(e)); }
  finally { server.child.kill("SIGTERM"); await sleep(400); fs.rmSync(data, { recursive: true, force: true }); }
  if (failed) console.log(server.out().slice(-1500));
}

// ========== 2. upgrading an older single-business file ==========
{
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-mig-"));
  const old = {
    version: 1, payments: {}, smsLog: [], radiusSessions: {}, usage: {}, nas: {}, nasLinks: {}, beats: {}, outages: {}, secrets: { radius: "keepme" }, provisioning: {}, seq: 3,
    state: { routers: { value: [{ ip: "1.2.3.4", name: "Old Router", status: "Online" }], rev: 1, seq: 3, updatedAt: new Date().toISOString(), updatedBy: "admin:admin-1" } },
    accounts: [{ id: "admin-1", email: "old@example.com", passwordHash: hashPw("old-password-1"), role: "admin", createdAt: new Date().toISOString(), name: "Old Owner", businessName: "Old Net" }],
    events: [],
  };
  fs.writeFileSync(path.join(data, "db.json"), JSON.stringify(old));
  const port = 5100 + Math.floor(Math.random() * 100);
  const base = `http://127.0.0.1:${port}`;
  const server = start(data, port, 19120 + Math.floor(Math.random() * 300), 20120 + Math.floor(Math.random() * 300));
  try {
    await waitUp(base);
    const r = await fetch(base + "/api/auth/login", { method: "POST", headers: J, body: JSON.stringify({ email: "old@example.com", password: "old-password-1" }) });
    const body = await r.json();
    const cookie = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
    check("old account still signs in after the upgrade", r.status === 200, JSON.stringify(body));
    check("…and becomes the super admin", body.super === true);
    const state = await (await fetch(base + "/api/state", { headers: { cookie } })).json();
    check("…with all its old data intact", state.docs?.routers?.value?.[0]?.name === "Old Router", JSON.stringify(state.docs));
    const overview = await (await fetch(base + "/api/super/overview", { headers: { cookie } })).json();
    check("…listed as the first business", overview.totals?.businesses === 1 && overview.totals.routers === 1, JSON.stringify(overview.totals));
    await sleep(300);
    const saved = JSON.parse(fs.readFileSync(path.join(data, "db.json"), "utf8"));
    check("the file is saved in the new layout, keeping the RADIUS secret", saved.version === 2 && saved.secrets?.radius === "keepme");
  } catch (e) { check("migration test ran", false, String(e)); }
  finally { server.child.kill("SIGTERM"); await sleep(400); fs.rmSync(data, { recursive: true, force: true }); }
  if (failed) console.log(server.out().slice(-1500));
}

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
