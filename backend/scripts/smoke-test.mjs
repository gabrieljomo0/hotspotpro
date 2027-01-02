// Starts the built backend on a throw-away port/data folder and checks the main flows,
// including that separate businesses can never see each other's data.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-smoke-"));
const port = 4400 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
// Stand-in for the WinBox relay sidecar: records the list of routers it is told.
const relayArms = [];
const fakeRelay = http.createServer((req, res) => {
  let b = "";
  req.on("data", (d) => (b += d));
  req.on("end", () => {
    if (req.url === "/sync") { try { relayArms.push(JSON.parse(b).routes); } catch {} }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, routes: relayArms.at(-1)?.length ?? 0 }));
  });
});
await new Promise((r) => fakeRelay.listen(0, "127.0.0.1", r));
const relayUrl = `http://127.0.0.1:${fakeRelay.address().port}`;
// Stand-in for the SMS gateway: texts are written to a file and never leave this computer.
const smsLog = path.join(data, "sent-sms.txt");
const smsMock = path.join(data, "sms-mock.mjs");
fs.writeFileSync(smsMock, `import fs from "node:fs";
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input);
  const log = (row) => fs.appendFileSync(${JSON.stringify(smsLog)}, JSON.stringify(row) + "\\n");
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  if (url.startsWith("https://sms.arkesel.com/")) {
    if (init.headers["api-key"] !== "ark-good-key-1234") return answer(401, { status: "error", message: "Authentication failed" });
    if (url.endsWith("/balance-details")) return answer(200, { status: "success", data: { sms_balance: "2003", main_balance: "GHS 20.99" } });
    const b = JSON.parse(init.body);
    if (b.recipients[0] === "233240000402") return answer(402, { status: "error", message: "Insufficient balance or invalid coverage!" });
    if (b.recipients[0] === "233240000999") return answer(200, { status: "success", data: [{ "invalid numbers": b.recipients }] });
    log({ to: b.recipients[0], text: b.message, sender: b.sender, via: "arkesel" });
    return answer(200, { status: "success", data: [{ recipient: b.recipients[0], id: "x" }] });
  }
  if (url === "https://api.paystack.co/balance") {
    return init.headers.Authorization === "Bearer sk_live_smokegoodkey77" ? answer(200, { status: true, data: [{ currency: "GHS", balance: 0 }] }) : answer(401, { status: false, message: "Invalid key" });
  }
  if (url.startsWith("https://api.paystack.co/") || (url.startsWith("https://api.resend.com/") && init.headers.Authorization !== "Bearer re_smoketest123")) return answer(401, { message: "Invalid key" });
  if (url.startsWith("https://api.resend.com/")) {
    for (const m of [JSON.parse(init.body)].flat()) log({ mail: m.to, from: m.from, subject: m.subject, text: m.text });
    return answer(200, { id: "x" });
  }
  if (!url.startsWith("https://smsc.hubtel.com/")) return real(input, init);
  const p = new URL(url).searchParams;
  fs.appendFileSync(${JSON.stringify(smsLog)}, JSON.stringify({ to: p.get("to"), text: p.get("content") }) + "\\n");
  return new Response("ok");
};`);
const sentSms = () => (fs.existsSync(smsLog) ? fs.readFileSync(smsLog, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
const child = spawn(process.execPath, ["--import", pathToFileURL(smsMock).href, "dist/server.mjs"], {
  cwd: dir,
  env: { ...process.env, PORT: String(port), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", HOTSPOTPRO_RADIUS: "off", NODE_ENV: "development", HOTSPOTPRO_WINBOX_RELAY_URL: relayUrl },
  stdio: ["ignore", "pipe", "pipe"],
});
let out = "";
let restarted = null; // second API process for the restart check
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));

let pass = 0, failed = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = { "content-type": "application/json" };
const send = (method, url, body, cookie = "", extra = {}) =>
  fetch(base + url, { method, headers: { ...J, ...(cookie ? { cookie } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
const cookieOf = (r) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
const json = async (r) => r.json().catch(() => ({}));

try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await sleep(250); }
  check("health", (await fetch(base + "/api/health")).status === 200);
  check("unknown route 404", (await fetch(base + "/api/nope")).status === 404);
  check("me without cookie is 401", (await fetch(base + "/api/auth/me")).status === 401);
  check("state needs a sign-in", (await fetch(base + "/api/state")).status === 401);

  // ---- first sign-up = super admin ----
  let info = await json(await fetch(base + "/api/auth/setup"));
  check("fresh site: first account is coming", info.firstAccount === true && info.signupOpen === true, JSON.stringify(info));
  check("no built-in default login", (await send("POST", "/api/auth/login", { email: "admin@hotspotpro.com", password: "password123" })).status === 401);
  check("register rejects bad input", (await send("POST", "/api/auth/register", { name: "A", email: "bad", password: "short" })).status === 400);
  let r = await send("POST", "/api/auth/register", { name: "Platform Owner", businessName: "Owner WiFi", email: "owner@example.com", password: "a-good-password" });
  const superCookie0 = cookieOf(r);
  let body = await json(r);
  check("first account becomes super admin", r.status === 200 && body.super === true && superCookie0.length > 5, JSON.stringify(body));
  r = await send("POST", "/api/auth/login", { email: "OWNER@example.com", password: "a-good-password" });
  const superCookie = cookieOf(r);
  body = await json(r);
  check("super admin signs in (email not case sensitive)", r.status === 200 && body.super === true);
  const me = await json(await send("GET", "/api/auth/me", undefined, superCookie));
  check("me says super admin", me.super === true && me.name === "Platform Owner", JSON.stringify(me));

  // ---- other businesses register (separate data) ----
  r = await send("POST", "/api/auth/register", { name: "Ama Boateng", businessName: "Ama Net", email: "ama@example.com", password: "ama-password-1" });
  let amaCookie = cookieOf(r);
  body = await json(r);
  check("a second business can register", r.status === 200 && body.super === false, JSON.stringify(body));
  r = await send("POST", "/api/auth/register", { name: "Kofi Mensah", businessName: "Kofi WiFi", email: "kofi@example.com", password: "kofi-password-1" });
  const kofiCookie = cookieOf(r);
  check("a third business can register", r.status === 200);
  check("duplicate email refused", (await send("POST", "/api/auth/register", { name: "Ama Again", email: "ama@example.com", password: "another-password" })).status === 409);

  // ---- isolation ----
  const routerA = [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }];
  const routerK = [{ ip: "10.0.0.1", name: "Kofi Router", status: "Online", provisioningToken: "tok-kofi-1234567" }];
  check("Ama saves her routers", (await send("PUT", "/api/state/routers", { value: routerA }, amaCookie)).status === 200);
  check("Kofi saves his routers", (await send("PUT", "/api/state/routers", { value: routerK }, kofiCookie)).status === 200);
  const amaState = await json(await send("GET", "/api/state", undefined, amaCookie));
  const kofiState = await json(await send("GET", "/api/state", undefined, kofiCookie));
  check("Ama sees only her router", amaState.docs?.routers?.value?.[0]?.name === "Ama Router" && amaState.docs.routers.value.length === 1, JSON.stringify(amaState.docs?.routers?.value));
  check("Kofi sees only his router", kofiState.docs?.routers?.value?.[0]?.name === "Kofi Router");
  const ownState = await json(await send("GET", "/api/state", undefined, superCookie));
  check("super admin's own business is empty (separate too)", !ownState.docs?.routers);

  // portal: each router link opens ITS business only
  await send("PUT", "/api/state/packages", { value: [{ id: "p1", name: "Ama Daily", downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price: 3, status: "Active", validity: "1 day" }] }, amaCookie);
  await send("PUT", "/api/state/packages", { value: [{ id: "p1", name: "Kofi Weekly", downloadMbps: 5, uploadMbps: 5, durationValue: 7, durationUnit: "Days", price: 9, status: "Active", validity: "7 days" }] }, kofiCookie);
  const cfgA = await json(await fetch(base + "/api/portal/config?rt=tok-ama-12345678"));
  const cfgK = await json(await fetch(base + "/api/portal/config?rt=tok-kofi-1234567"));
  check("customer portal link shows Ama's packages only", cfgA.packages?.[0]?.name === "Ama Daily" && cfgA.packages.length === 1, JSON.stringify(cfgA));
  check("customer portal link shows Kofi's packages only", cfgK.packages?.[0]?.name === "Kofi Weekly");
  check("portal without a link is refused", (await fetch(base + "/api/portal/config")).status === 400);
  check("router setup token of another business is not usable", (await send("POST", "/api/provision", { token: "tok-ama-12345678", router: { name: "Hijack" } }, kofiCookie)).status === 409);

  // routers talk to the platform with their own setup token: each gets its own business's instructions
  const ctlA = await fetch(base + "/api/provision/tok-ama-12345678/control");
  const ctlK = await fetch(base + "/api/provision/tok-kofi-1234567/control");
  const ctlAText = await ctlA.text();
  check("router of Ama gets Ama's control script", ctlA.status === 200 && ctlAText.includes("Ama Router"));
  check("router of Kofi gets Kofi's control script", ctlK.status === 200 && (await ctlK.text()).includes("Kofi Router"));
  check("an unknown router token is refused", (await fetch(base + "/api/provision/not-a-real-token/control")).status === 404);
  // Same physical MikroTik (serial) cannot be added as a second dashboard router until the first is deleted.
  await send("PUT", "/api/state/routers", { value: [
    { ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", hardwareSerial: "SERIALAMA001" },
    { ip: "10.0.0.2", name: "Ama Dup", status: "Offline", provisioningToken: "tok-ama-dup-99999", provisioningStatus: "Pending", health: "checking" },
  ] }, amaCookie);
  const dupCtl = await (await fetch(base + "/api/provision/tok-ama-dup-99999/control?serial=SERIALAMA001&swid=ABCD-EFGH&cpu=1&free=1&total=2")).text();
  check("same board cannot be added as a different router", dupCtl.includes("already registered") && dupCtl.includes("Ama Router") && !dupCtl.includes("HotspotPro: Ama Dup is CONNECTED"), dupCtl.slice(0, 400));
  const afterDup = await json(await send("GET", "/api/state", undefined, amaCookie));
  const dupRow = (afterDup.docs?.routers?.value ?? []).find((r) => r.provisioningToken === "tok-ama-dup-99999");
  check("duplicate add is marked as an error on the site", dupRow?.health === "error" && String(dupRow?.lastError || "").includes("already registered"), JSON.stringify(dupRow));
  const okSame = await (await fetch(base + "/api/provision/tok-ama-12345678/control?serial=SERIALAMA001&cpu=1&free=1&total=2")).text();
  check("the original router can still check in with its serial", okSame.includes("Ama Router") && !okSame.includes("already registered"), okSame.slice(0, 200));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }] }, amaCookie);
  await send("PUT", "/api/state/vouchers", { value: [{ code: "AMATEST1", password: null, packageName: "Ama Daily", status: "Available" }] }, amaCookie);
  const cloudCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  // Router log: the check-in sends new System → Log lines; the router's Logs tab reads them back.
  check("check-in sends the router's new log lines", cloudCtl.includes("/api/provision/tok-ama-12345678/logs") && cloudCtl.includes(":global hpLogLast"));
  const logPost = await fetch(base + "/api/provision/tok-ama-12345678/logs", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "12:00:01\thotspot;info\tnewe (10.90.0.5): logged in\n12:00:09\tsystem;error;critical\tlogin failure for user admin\n12:00:10\tfetch;info\thotspotpro-control.rsc downloaded\n" });
  const logsA = await json(await send("GET", "/api/routers/logs?ip=10.0.0.1", undefined, amaCookie));
  check("router log lines reach the Logs tab (newest first, own downloads dropped)", logPost.status === 200 && Array.isArray(logsA.log) && logsA.log.length === 2 && logsA.log[0].message === "login failure for user admin" && logsA.log[0].topics === "system,error,critical" && logsA.log[1].topics === "hotspot,info", JSON.stringify(logsA).slice(0, 300));
  // Cudy access points: kept bypassed by MAC at every check-in, and the bypass clean-up leaves them alone.
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", cudyAps: { enabled: true, macs: ["aa-bb-cc-dd-ee-01"] } }] }, amaCookie);
  const apCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("Cudy APs are kept bypassed by MAC", apCtl.includes('ip-binding add mac-address=AA:BB:CC:DD:EE:01 type=bypassed comment="HotspotPro AP"') && apCtl.includes('host-name~"[Cc][Uu][Dd][Yy]"') && apCtl.includes('comment!="HotspotPro AP"') && !/ip-binding remove \[find where type=bypassed\]/.test(apCtl));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }] }, amaCookie);
  const apOff = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("with the Cudy switch off the AP bindings are removed", apOff.includes('ip-binding remove [find where comment="HotspotPro AP"]') && !apOff.includes("mac-address=AA:BB:CC:DD:EE:01"));
  // Open ports: free internet (no login) on chosen ports; expired ones and the WAN port are never opened.
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", wanInterface: "ether1", openPorts: [{ port: "ether3", untilMs: Date.now() + 3600000 }, { port: "ether4", untilMs: Date.now() - 1000 }, { port: "ether1", untilMs: null }] }] }, amaCookie);
  const portCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("an open port leaves the hotspot for the free network", portCtl.includes("/interface bridge add name=hotspotpro-open") && portCtl.includes("interface=ether3 comment=\"HotspotPro open port\"") && portCtl.includes("hotspotpro-open-dhcp"));
  check("expired and WAN ports are never opened; closed ones go back to the hotspot", !portCtl.includes("interface=ether4 comment=\"HotspotPro open port\"") && !portCtl.includes("interface=ether1 comment=\"HotspotPro open port\"") && portCtl.includes("bridge=hotspotpro-bridge comment=\"\""));
  // Pause internet: the LAN bridge and single ports / Wi-Fi; the WAN port is never paused.
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", wanInterface: "ether1", hotspotGatewayIp: "10.90.0.1", pauseLan: true, pausedPorts: ["ether3", "wifi1", "ether1"] }] }, amaCookie);
  const pauseCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("pausing the LAN bridge enables its block rules", pauseCtl.includes('/ip firewall raw enable [find where comment="HotspotPro paused LAN"]'));
  check("pausing a port blocks its internet but keeps the router reachable", pauseCtl.includes('in-interface=ether3 mac-protocol=ip dst-address=10.90.0.1/32 action=accept comment="HotspotPro paused port ether3"') && pauseCtl.includes('in-interface=wifi1 mac-protocol=ip action=drop comment="HotspotPro paused port wifi1"') && !pauseCtl.includes('comment="HotspotPro paused port ether1"'));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }] }, amaCookie);
  const resumeCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("resume disables the LAN rules and removes port rules", resumeCtl.includes('/ip firewall raw disable [find where comment="HotspotPro paused LAN"]') && resumeCtl.includes('/interface bridge filter remove $f') && !resumeCtl.includes('action=drop comment="HotspotPro paused port'));
  // Security: agent passwords are stored hashed; an agent cannot raise its wallet, change its role,
  // change package prices or delete routers by saving the lists directly.
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }] }, amaCookie);
  await send("PUT", "/api/state/packages", { value: [{ id: "p1", name: "Ama Daily", downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price: 3, status: "Active" }] }, amaCookie);
  await send("PUT", "/api/state/agents", { value: [{ id: "ag-sec1", name: "Sec Agent", email: "sec.agent@ama.test", username: "secagent", password: "Agent-Pass-91", role: "Agent", status: "Active", walletBalance: 50, permissions: {} }] }, amaCookie);
  const agentsRead = (await json(await send("GET", "/api/state/agents", undefined, amaCookie))).value || [];
  check("agent passwords are stored hashed and read back hidden", agentsRead[0]?.password === "••••••••", JSON.stringify(agentsRead[0]?.password));
  const agentLogin = await send("POST", "/api/auth/login", { email: "sec.agent@ama.test", password: "Agent-Pass-91" });
  const agentCookie = cookieOf(agentLogin);
  check("an agent signs in with a hashed password", agentLogin.status === 200 && agentCookie.length > 0, String(agentLogin.status));
  check("a wrong agent password is refused", (await send("POST", "/api/auth/login", { email: "sec.agent@ama.test", password: "nope-nope" })).status !== 200);
  await send("PUT", "/api/state/agents", { value: [{ id: "ag-sec1", name: "Sec Agent", email: "sec.agent@ama.test", username: "secagent", password: "••••••••", role: "Associate Admin", status: "Active", walletBalance: 9999, permissions: { all: "Allowed" } }] }, agentCookie);
  const afterAgent = ((await json(await send("GET", "/api/state/agents", undefined, amaCookie))).value || [])[0] || {};
  check("an agent cannot raise its wallet or change its role", afterAgent.walletBalance === 50 && afterAgent.role === "Agent" && JSON.stringify(afterAgent.permissions) === "{}", JSON.stringify(afterAgent).slice(0, 200));
  check("the agent's password still works after the agent saved the list", (await send("POST", "/api/auth/login", { email: "sec.agent@ama.test", password: "Agent-Pass-91" })).status === 200);
  // Vouchers an agent creates are paid on the server: wallet agents are charged, unpaid ones are not kept.
  await send("PUT", "/api/state/agents", { value: [{ id: "ag-sec1", name: "Sec Agent", email: "sec.agent@ama.test", username: "secagent", password: "••••••••", role: "Agent", status: "Active", walletBalance: 50, requiresWalletFunding: true, permissions: { "voucher.generate": "Allowed" } }] }, amaCookie);
  // Wallets change only through the wallet page (not by saving the list): take it down to 7.00.
  await send("POST", "/api/agents/wallet", { agentId: "ag-sec1", amount: -43, note: "test" }, amaCookie);
  const vBefore = (await json(await send("GET", "/api/state/vouchers", undefined, amaCookie))).value || [];
  const fresh = ["SECV0001", "SECV0002", "SECV0003"].map((code) => ({ code, password: null, packageName: "Ama Daily", status: "Available", agentId: "someone-else", batchId: null, saleType: "Giveaway" }));
  await send("PUT", "/api/state/vouchers", { value: [...fresh, ...vBefore] }, agentCookie);
  const vAfter = (await json(await send("GET", "/api/state/vouchers", undefined, amaCookie))).value || [];
  const keptNew = vAfter.filter((v) => String(v.code).startsWith("SECV"));
  const walletAfterBuy = ((await json(await send("GET", "/api/state/agents", undefined, amaCookie))).value || [])[0]?.walletBalance;
  check("an agent's new vouchers are charged on the server (2 of 3 fit a 7.00 wallet at 3.00)", keptNew.length === 2 && walletAfterBuy === 1 && keptNew.every((v) => v.agentId === "ag-sec1"), JSON.stringify({ kept: keptNew.length, walletAfterBuy }));
  await send("PUT", "/api/state/agents", { value: [{ id: "ag-sec1", name: "Sec Agent", email: "sec.agent@ama.test", username: "secagent", password: "••••••••", role: "Agent", status: "Active", walletBalance: 500, requiresWalletFunding: true, permissions: {} }] }, agentCookie);
  check("an agent's own save never changes its wallet", ((await json(await send("GET", "/api/state/agents", undefined, amaCookie))).value || [])[0]?.walletBalance === 1);
  await send("PUT", "/api/state/vouchers", { value: vBefore }, amaCookie);
  await send("PUT", "/api/state/packages", { value: [{ id: "p1", name: "Ama Daily", downloadMbps: 50, uploadMbps: 50, durationValue: 30, durationUnit: "Days", price: 0.1, status: "Active" }] }, agentCookie);
  const pkgAfter = ((await json(await send("GET", "/api/state/packages", undefined, amaCookie))).value || [])[0] || {};
  check("an agent cannot change package prices or allowances", pkgAfter.price === 3 && pkgAfter.durationValue === 1 && pkgAfter.downloadMbps === 5, JSON.stringify(pkgAfter).slice(0, 200));
  await send("PUT", "/api/state/routers", { value: [] }, agentCookie);
  const routersAfter = (await json(await send("GET", "/api/state/routers", undefined, amaCookie))).value || [];
  check("an agent cannot delete routers", routersAfter.length === 1 && routersAfter[0].provisioningToken === "tok-ama-12345678");
  // An agent's dashboard shows the business's own pages: what they may see and do is checked here, by permission.
  {
    const before = (await json(await send("GET", "/api/state/vouchers", undefined, amaCookie))).value || [];
    const pkgs = (await json(await send("GET", "/api/state/packages", undefined, amaCookie))).value || [];
    const who = (permissions) => send("PUT", "/api/state/agents", { value: [
      { id: "ag-sec1", name: "Sec Agent", email: "sec.agent@ama.test", username: "secagent", password: "••••••••", role: "Agent", status: "Active", walletBalance: 0, routerIp: "10.0.0.1", permissions },
      { id: "ag-own", name: "Shop Desk", email: "desk@ama.test", username: "shopdesk", password: "Desk-Pass-91", role: "Agent", status: "Active", isDefault: true, portalLoginEnabled: true, walletBalance: 0, permissions: {} },
    ] }, amaCookie);
    const v = (code, agentId) => ({ code, password: null, packageName: "Ama Daily", status: "Available", agentId, batchId: null, saleType: "Walk-in", generatedAtMs: Date.now() });
    await send("PUT", "/api/state/vouchers", { value: [v("RGTMINE1", "ag-sec1"), v("RGTOTHER", "someone-else"), ...before] }, amaCookie);
    const codes = async () => ((await json(await send("GET", "/api/state/vouchers", undefined, amaCookie))).value || []).map((x) => x.code);
    const act = async (action, code, cookie) => (await send("POST", "/api/vouchers/action", { action, codes: [code] }, cookie)).status;
    const usage = async (code, cookie) => (await send("GET", `/api/reports/voucher-usage?code=${code}`, undefined, cookie)).status;

    await who({});
    check("an agent without permission sees no usage and blocks nothing", (await usage("RGTMINE1", agentCookie)) === 401 && (await act("block", "RGTMINE1", agentCookie)) === 403);
    await send("PUT", "/api/state/vouchers", { value: [] }, agentCookie);
    check("without the delete permission an agent's vouchers stay", (await codes()).includes("RGTMINE1") && (await codes()).includes("RGTOTHER"));
    await send("PUT", "/api/state/packages", { value: [] }, agentCookie);
    check("without the delete permission the packages stay", ((await json(await send("GET", "/api/state/packages", undefined, amaCookie))).value || []).length === pkgs.length);

    await who({ "users.view": "Allowed", "voucher.view": "Allowed", "voucher.cancel": "Allowed" });
    const own = [await usage("RGTMINE1", agentCookie), await act("block", "RGTMINE1", agentCookie), await act("unblock", "RGTMINE1", agentCookie)];
    check("with permission an agent sees and blocks their own voucher", own.every((x) => x === 200), own.join());
    const others = [await usage("RGTOTHER", agentCookie), await act("block", "RGTOTHER", agentCookie)];
    check("never another's voucher, and nothing only the owner does", others.every((x) => x >= 400) && (await act("free", "RGTMINE1", agentCookie)) === 403, others.join());
    await send("PUT", "/api/state/voucherTrash", { value: [{ id: "vt-o", kind: "voucher", label: "x", trashedAtMs: Date.now(), vouchers: [v("RGTGONE", "someone-else")] }] }, amaCookie);
    const bin = (await json(await send("GET", "/api/state/voucherTrash", undefined, agentCookie))).value || [];
    await send("PUT", "/api/state/voucherTrash", { value: [{ id: "vt-m", kind: "voucher", label: "y", trashedAtMs: Date.now(), vouchers: [v("RGTMINE1", "ag-sec1")] }] }, agentCookie);
    await send("PUT", "/api/state/vouchers", { value: [] }, agentCookie);
    const binAfter = ((await json(await send("GET", "/api/state/voucherTrash", undefined, amaCookie))).value || []).map((e) => e.id).sort().join();
    check("an agent deletes their own voucher; the rest and the owner's Trash stay", bin.length === 0 && binAfter === "vt-m,vt-o" && !(await codes()).includes("RGTMINE1") && (await codes()).includes("RGTOTHER"), JSON.stringify({ bin: bin.length, binAfter }));

    const desk = cookieOf(await send("POST", "/api/auth/login", { email: "desk@ama.test", password: "Desk-Pass-91" }));
    await send("PUT", "/api/state/vouchers", { value: [v("RGTDESK1", "ag-own"), ...((await json(await send("GET", "/api/state/vouchers", undefined, desk))).value || [])] }, desk);
    const made = ((await json(await send("GET", "/api/state/vouchers", undefined, amaCookie))).value || []).find((x) => x.code === "RGTDESK1");
    check("the business's own agent account makes vouchers with nothing set, kept on the agents' side", made?.agentSide === true, JSON.stringify(made));
    const deskCan = [await usage("RGTDESK1", desk), await act("block", "RGTDESK1", desk), await act("unblock", "RGTDESK1", desk), (await send("GET", "/api/support", undefined, desk)).status, (await send("GET", "/api/reports/traffic?range=today", undefined, desk)).status];
    check("the business's own agent account has every permission", deskCan.every((x) => x === 200), deskCan.join());
    await send("PUT", "/api/state/voucherTrash", { value: [] }, amaCookie);
    await send("PUT", "/api/state/vouchers", { value: before }, amaCookie);
  }
  await send("PUT", "/api/state/agents", { value: [] }, amaCookie);
  // The router reports its real ports at check-in; the dashboard lists those.
  await fetch(base + "/api/provision/tok-ama-12345678/control?cpu=5&ports=,ether1,ether2,ether3,sfp-sfpplus1,wifi1");
  const portsRow = ((await json(await send("GET", "/api/state/routers", undefined, amaCookie))).value || [])[0] || {};
  check("the router's real ports are saved from its check-in", JSON.stringify(portsRow.ports) === JSON.stringify(["ether1", "ether2", "ether3", "sfp-sfpplus1", "wifi1"]), JSON.stringify(portsRow.ports));
  // A daily schedule opens a port only inside its hours (Ghana time = UTC).
  const hh = new Date().getUTCHours();
  const pad = (n) => String((n + 24) % 24).padStart(2, "0") + ":00";
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", wanInterface: "ether1", openPorts: [{ port: "ether2", untilMs: null, schedule: { from: pad(hh - 1), to: pad(hh + 1) } }, { port: "ether3", untilMs: null, schedule: { from: pad(hh + 2), to: pad(hh + 3) } }] }] }, amaCookie);
  const schedCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("a scheduled port is open inside its hours and closed outside them", schedCtl.includes("interface=ether2 comment=\"HotspotPro open port\"") && !schedCtl.includes("interface=ether3 comment=\"HotspotPro open port\""));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }] }, amaCookie);
  // Router logins (WinBox): the router reports them; the owner adds/changes/removes them from the site.
  await fetch(base + "/api/provision/tok-ama-12345678/control?cpu=5&rusers=,admin:full,hotspotpro:full,cashier:read");
  const ruRow = ((await json(await send("GET", "/api/state/routers", undefined, amaCookie))).value || [])[0] || {};
  check("the router's logins are saved from its check-in (names and groups only)", JSON.stringify(ruRow.routerUsers) === JSON.stringify([{ name: "admin", group: "full" }, { name: "hotspotpro", group: "full" }, { name: "cashier", group: "read" }]), JSON.stringify(ruRow.routerUsers));
  const addRes = await json(await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "router-user", op: "add", name: "manager", password: "Strong-Pass-7", group: "write" }, amaCookie));
  const addScript = (await (await fetch(base + `/api/provision/tok-ama-12345678/job/${addRes.job?.id}`)).text()) || "";
  check("adding a router login sends the right command", addScript.includes('/user add name="manager" group=write password="Strong-Pass-7"'), addScript.slice(0, 200));
  check("HotspotPro's own login cannot be changed", (await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "router-user", op: "password", name: "hotspotpro", password: "Strong-Pass-7" }, amaCookie)).status === 400);
  check("a weak or unsafe router password is refused", (await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "router-user", op: "password", name: "admin", password: "short" }, amaCookie)).status === 400 && (await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "router-user", op: "password", name: "admin", password: 'bad"quote12' }, amaCookie)).status === 400);
  const pwRes = await json(await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "router-user", op: "password", name: "admin", password: "Admin-Pass-99" }, amaCookie));
  const pwRow = ((await json(await send("GET", "/api/state/routers", undefined, amaCookie))).value || [])[0] || {};
  check("setting the admin password clears the reminder", typeof pwRow.adminPasswordSetAt === "string");
  await fetch(base + `/api/provision/tok-ama-12345678/job/${pwRes.job?.id}/result?ok=1`);
  const pwJobs = (await json(await send("GET", "/api/routers/jobs?ip=10.0.0.1", undefined, amaCookie))).jobs || [];
  const pwJob = pwJobs.find((j) => j.id === pwRes.job?.id) || {};
  check("a password is removed from the command history once the router ran it", pwJob.status === "ok" && !pwJob.script.includes("Admin-Pass-99") && pwJob.script.includes('password="••••••"'), JSON.stringify(pwJob).slice(0, 200));
  // Country & region: router clock, prices on the portal; daily backup on by default.
  const ctlGhana = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("routers default to Ghana time and a daily backup", ctlGhana.includes("time-zone-name=Africa/Accra") && ctlGhana.includes("name=hotspotpro-backup start-time=02:00:00"));
  await send("PUT", "/api/state/region", { value: { country: "Kenya" } }, amaCookie);
  const ctlKenya = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  const cfgKenya = await json(await fetch(base + "/api/portal/config?rt=tok-ama-12345678"));
  check("a Kenyan business sets Nairobi time on its routers and KES on its portal", ctlKenya.includes("time-zone-name=Africa/Nairobi") && cfgKenya.currency?.code === "KES", JSON.stringify(cfgKenya.currency));
  check("the country is the owner's setting (agents cannot change it)", (await send("PUT", "/api/state/region", { value: { country: "Ghana" } }, agentCookie)).status === 403);
  await send("PUT", "/api/state/region", { value: { country: "Ghana" } }, amaCookie);
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", autoBackup: false }] }, amaCookie);
  check("switching the daily backup off removes it from the router", (await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text()).includes("/system scheduler remove [find where name=hotspotpro-backup]"));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }] }, amaCookie);
  // WhatsApp groups: owners set their agents' group; the customers' group after a purchase is the platform's (super admin).
  check("a group link must be a WhatsApp invite link", (await send("PUT", "/api/community", { agents: "https://example.com/x" }, amaCookie)).status === 400);
  await send("PUT", "/api/community", { customers: "https://chat.whatsapp.com/AbCdEfGhIj12", agents: "https://chat.whatsapp.com/AgEnTsGrOuP9" }, amaCookie);
  const agentGroup = await json(await send("GET", "/api/community", undefined, agentCookie));
  const portalCfg = await json(await fetch(base + "/api/portal/config?rt=tok-ama-12345678"));
  check("agents get their business's agents' group", agentGroup.join === "https://chat.whatsapp.com/AgEnTsGrOuP9", JSON.stringify(agentGroup));
  check("a business cannot set the customers' group (it is the platform's)", portalCfg.customersGroupLink !== "https://chat.whatsapp.com/AbCdEfGhIj12", String(portalCfg.customersGroupLink));
  // Buyers' numbers are not collected or texted by businesses (super admin only).
  await send("PUT", "/api/state/packages", { value: [{ id: "p1", name: "Ama Daily", downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price: 3, status: "Active" }] }, amaCookie);
  check("businesses have no buyers' contact list", (await send("GET", "/api/customers/contacts", undefined, amaCookie)).status === 404);
  check("businesses cannot text offers to buyers", (await send("POST", "/api/customers/offer", { phones: ["0244111222"], message: "Weekend bonus" }, amaCookie)).status === 404);
  // Agent application in two steps: short form on the portal, then the rest from the SMS link.
  const start = await json(await send("POST", "/api/portal/agent-apply", { step: "start", name: "Kwabena Owusu", phone: "0549876543" }, "", { "x-hsp-rt": "tok-ama-12345678" }));
  const appCode = String(start.link || "").split("/agent-apply/")[1] || "";
  check("the short agent form gives a private link to finish", start.ok === true && appCode.length >= 16, JSON.stringify(start));
  const appInfo = await json(await fetch(base + `/api/agent-apply/${appCode}`));
  check("the link knows who is applying", appInfo.name === "Kwabena Owusu" && appInfo.phone === "0549876543");
  const img = "data:image/png;base64,iVBORw0KGgo=";
  check("finishing needs the ID photos and a selfie", (await send("POST", `/api/agent-apply/${appCode}`, { username: "kwabena", password: "Agent-Pass-1", location: "Accra" })).status === 400);
  const finish = await send("POST", `/api/agent-apply/${appCode}`, { username: "kwabena", password: "Agent-Pass-1", location: "Accra", idFrontImage: img, idBackImage: img, faceCaptureImage: img });
  const agentsAfterApp = (await json(await send("GET", "/api/state/agents", undefined, amaCookie))).value || [];
  const applied = agentsAfterApp.find((a) => a.name === "Kwabena Owusu") || {};
  const approvalsAfter = (await json(await send("GET", "/api/state/approvalRequests", undefined, amaCookie))).value || [];
  check("a finished application waits for approval", finish.status === 200 && applied.status === "Pending" && applied.username === "kwabena" && approvalsAfter.some((r) => r.agentId === applied.id && r.type === "New Agent"), JSON.stringify({ status: applied.status }));
  check("the link works only once", (await fetch(base + `/api/agent-apply/${appCode}`)).status === 404);
  // Reset to default configuration: custom settings removed, then the full setup again; the record goes back.
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", hotspotNetwork: "10.90.0.0/23", hotspotGatewayIp: "10.90.0.1", wanInterface: "ether2", openPorts: [{ port: "ether3", untilMs: null }], defaultSetup: { hotspotNetwork: "192.168.50.0/24", hotspotGatewayIp: "192.168.50.1", wanInterface: "ether1" } }] }, amaCookie);
  const resetRes = await json(await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "reset-defaults" }, amaCookie));
  const resetScript = (await (await fetch(base + `/api/provision/tok-ama-12345678/job/${resetRes.job?.id}`)).text()) || "";
  const resetRow = ((await json(await send("GET", "/api/state/routers", undefined, amaCookie))).value || [])[0] || {};
  check("reset removes custom settings and runs the default setup again", resetScript.includes('/queue simple remove [find where comment~"^HP:"]') && resetScript.includes("HotspotPro block") && resetScript.includes("/api/provision/tok-ama-12345678?wireless=yes"), resetScript.slice(0, 200));
  check("reset puts the router record back to its first setup and closes open ports", resetRow.hotspotNetwork === "192.168.50.0/24" && resetRow.wanInterface === "ether1" && Array.isArray(resetRow.openPorts) && resetRow.openPorts.length === 0, JSON.stringify(resetRow).slice(0, 300));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }] }, amaCookie);
  // The same command queued twice runs once (the older copy is marked expired, not replayed).
  await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", script: ":log info dup-test" }, amaCookie);
  await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", script: ":log info dup-test" }, amaCookie);
  const repeatCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  const repeatJobs = (await json(await send("GET", "/api/routers/jobs?ip=10.0.0.1", undefined, amaCookie))).jobs || [];
  const repeats = repeatJobs.filter((j) => j.script === ":log info dup-test");
  check("a repeated command runs once; the older copy is marked expired", (repeatCtl.match(/\/job\/j[a-z0-9]+"/g) || []).length >= 1 && repeats.filter((j) => j.status === "sent").length === 1 && repeats.filter((j) => j.status === "expired").length === 1, JSON.stringify(repeats.map((j) => j.status)));
  check("router logs are admin only", (await send("GET", "/api/routers/logs?ip=10.0.0.1")).status === 401);
  const logsK = await json(await send("GET", "/api/routers/logs?ip=10.0.0.1", undefined, kofiCookie));
  check("router logs of another business are not readable", Array.isArray(logsK.log) && logsK.log.length === 0, JSON.stringify(logsK).slice(0, 200));
  check("with no RADIUS server a paid voucher is copied onto the router", cloudCtl.includes("use-radius=no") && cloudCtl.includes('name="AMATEST1"') && cloudCtl.includes("limit-uptime=1d") && cloudCtl.includes("session-timeout=0s") && cloudCtl.includes("keepalive-timeout=20m") && cloudCtl.includes("mac-cookie-timeout=30d") && cloudCtl.includes("shared-users=1"), cloudCtl.slice(0, 500));
  check("package user profiles are pushed to the router", (cloudCtl.includes('name="Ama Daily"') || cloudCtl.includes('name="AmaDaily"')) && cloudCtl.includes("user profile") && cloudCtl.includes("rate-limit="), cloudCtl.slice(0, 600));
  const cleanup = cloudCtl.split("\n").find((l) => l.includes(":local hpKeep")) || "";
  check("profiles of deleted packages are removed, current ones and in-use ones kept", /hpKeep \{"Ama ?Daily"\}/.test(cleanup) && cleanup.includes("[find where name=hotspotpro-profiles] source") && /source="Ama ?Daily"/.test(cleanup) && cleanup.includes("/ip hotspot user find where profile=$n") && cleanup.includes("/ip hotspot user profile remove $p"), cleanup.slice(0, 300) || "no cleanup line");
  // A hAP ax S refused `user profile add name=… comment=…` outright, so no package ever reached User Profiles.
  // The site portal is HTTPS: before login it needs the IP walled garden, by name and by the address
  // the router itself resolves (what phones get), refreshed every check-in.
  check("the HTTPS site portal can load before login", cloudCtl.includes('/ip hotspot walled-garden ip add action=accept dst-host="hotspotpro-mu.vercel.app"') && cloudCtl.includes(':local a [:resolve "hotspotpro-mu.vercel.app"]') && cloudCtl.includes("/ip hotspot walled-garden ip add action=accept dst-address=$a"), (cloudCtl.match(/walled-garden ip add[^;}]*/) || ["no walled-garden ip"])[0]);
  check("walled garden entries are found by host and added without a comment", cloudCtl.includes('/ip hotspot walled-garden find where dst-host="') && !/\/ip hotspot walled-garden (?:ip )?add [^;}]*comment=/.test(cloudCtl) && !/walled-garden find where dst-host="[^"]*" comment=/.test(cloudCtl), (cloudCtl.match(/\/ip hotspot walled-garden[^;}]*/) || ["none"])[0]);
  check("package User Profiles are added by name only", /\/ip hotspot user profile add name="[^"]+";/.test(cloudCtl) && !/\/ip hotspot user profile add [^;}]*comment=/.test(cloudCtl), (cloudCtl.match(/\/ip hotspot user profile add [^;}]*/) || ["none"])[0]);
  check("server profile dns-name is set on check-in", /dns-name=[a-z0-9.-]+/.test(cloudCtl) && cloudCtl.includes("dns-name="), cloudCtl.match(/dns-name=[a-z0-9."-]+/)?.[0] || "missing");
  check("remote WinBox is ready on check-in", cloudCtl.includes('comment="HotspotPro remote WinBox"') && cloudCtl.includes("back-to-home-vpn=enabled") && cloudCtl.includes("ddns-enabled=yes") && cloudCtl.includes("update-time=yes"));
  check("remote WebFig is open for browser access", cloudCtl.includes('comment="HotspotPro remote WebFig"') && cloudCtl.includes("/ip service set www") && /interval=\d+s/.test(cloudCtl), cloudCtl.slice(0, 400));
  check("hotspot login enables HTTP CHAP, HTTP PAP, Cookie, and MAC Cookie (no bare MAC)", cloudCtl.includes("login-by=cookie,http-chap,http-pap,mac-cookie") && !/\blogin-by=[^\s"]*\bmac\b/.test(cloudCtl.replace(/mac-cookie/g, "KEEP")) && cloudCtl.includes("addresses-per-mac=1") && cloudCtl.includes("mac-address=$m"), cloudCtl.slice(0, 800));
  check("captive portal serves HotspotPro login on the router", (await (await fetch(base + "/api/provision/tok-ama-12345678/login.html")).text()).includes('action="$(link-login-only)"') && (await (await fetch(base + "/api/provision/tok-ama-12345678/login.html")).text()).includes("Buy a package") && (await (await fetch(base + "/api/provision/tok-ama-12345678/md5.js")).text()).includes("function hexMD5"), "login.html on-router form");
  check("connected routers download the latest setup by themselves", cloudCtl.includes("applying the latest setup") && /hpMark != "v\d+"/.test(cloudCtl) && cloudCtl.includes("hotspotpro-setup-version") && cloudCtl.includes("/api/provision/tok-ama-12345678?wireless=yes"), cloudCtl.slice(cloudCtl.indexOf("hpSetup"), cloudCtl.indexOf("hpSetup") + 400));
  const cloudScript = await (await fetch(base + "/api/provision/tok-ama-12345678?wireless=yes&ssid=AmaCafeWiFi")).text();
  check("setup adds walled garden entries without a comment", /\/ip hotspot walled-garden (?:ip )?add /.test(cloudScript) && !/\/ip hotspot walled-garden (?:ip )?add [^;}]*comment=/.test(cloudScript), (cloudScript.match(/\/ip hotspot walled-garden (?:ip )?add [^;}]*/) || ["none"])[0]);
  check("setup creates hotspot server in safe steps", cloudScript.includes("hotspot server is ready") && cloudScript.includes("/ip hotspot profile add name=hotspotpro;") && cloudScript.includes("/ip hotspot profile set [find where name=hotspotpro] hotspot-address=") && cloudScript.includes("/ip hotspot add name=hotspotpro interface=hotspotpro-bridge ;"), cloudScript.slice(cloudScript.indexOf("Creating the hotspot"), cloudScript.indexOf("Creating the hotspot") + 400));
  // A hAP ax S refused comment= on every hotspot menu (and open-status-page on the server profile), and
  // RouterOS drops the whole add/set over one unknown property. So HotspotPro never labels these menus.
  const hotspotLabel = (s) => s.split(/[;{}]/).find((cmd) => /\/ip hotspot (?:profile |user profile |walled-garden (?:ip )?)?(?:add|set)\b/.test(cmd) && (/\bcomment=/.test(cmd.replace(/\[[^\]]*\]/g, "")) || (/\/ip hotspot profile /.test(cmd) && cmd.includes("open-status-page="))));
  check("hotspot menus are never given a comment", !hotspotLabel(cloudScript) && !hotspotLabel(cloudCtl), (hotspotLabel(cloudScript) || hotspotLabel(cloudCtl) || "").trim().slice(0, 160));
  check("reprovision keeps people already online", cloudScript.includes("people already on WiFi stay connected") && cloudScript.includes("Hotspot server kept online") && cloudScript.includes("Keeping customers who are already online") && !cloudScript.includes("Signed out active hotspot users") && !/\/ip hotspot remove \[find where name=hotspotpro\]/.test(cloudScript) && !/\/ip hotspot profile remove \[find where name=hotspotpro\]/.test(cloudScript), "soft upsert");
  check("setup clears hotspot bypass so the voucher page is required", cloudScript.includes("type=bypassed") && cloudCtl.includes("type=bypassed"), "ip-binding bypass removed");
  check("reprovision puts WiFi on the hotspot bridge", cloudScript.includes("hotspotpro-bridge") && (cloudScript.includes("datapath.bridge=hotspotpro-bridge") || cloudScript.includes("interface wireless")), cloudScript.slice(0, 300));
  check("check-in seals factory NAT and covers wifiwave2", cloudCtl.includes('comment~"defconf"') && cloudCtl.includes("/interface wifiwave2") && cloudCtl.includes("disable-ipv6=yes"), "seal + wifiwave2 + ipv6");
  check("check-in creates the hotspot server when Servers is empty", cloudCtl.includes('/ip hotspot add name=hotspotpro') && cloudCtl.includes("Ensure HotspotPro hotspot server exists"), "ensure hotspot server");
  // on-logout runs as RouterOS code (a script NAME there never ran). It clears the phone's cookies and
  // briefly drops it from the Wi-Fi so the phone re-checks and the portal shows without forgetting the
  // network. Only on logout: a Wi-Fi toggle while the voucher is valid keeps MAC Cookie auto-login.
  const logoutLines = cloudCtl.split("\n").filter((l) => l.includes("on-logout="));
  check("when a voucher ends the portal comes back by itself (no forgetting the network)", logoutLines.some((l) => l.includes('on-logout=":local mac') && l.includes("hotspot cookie remove [find where mac-address=") && l.includes("registration-table remove")) && !cloudCtl.includes("on-logout=hotspotpro-logout") && cloudCtl.split("\n").filter((l) => l.includes("registration-table remove")).every((l) => l.includes("on-logout=")) && cloudCtl.includes('scheduler remove [find where name=hotspotpro-reauth]'), logoutLines[0]?.slice(0, 200) || "no on-logout");
  check("setup seals free-internet paths", cloudScript.includes('comment~"defconf"') && cloudScript.includes("disable-ipv6=yes") && !/:execute script=\{[^\n]*\/interface (?:wifi|wifiwave2|wireless)\b/.test(cloudScript), "no async wifi execute");
  // Manual hotspot DNS name (not forced from the router name).
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", dnsName: "login.shop" }] }, amaCookie);
  const dnsCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  const dnsScript = await (await fetch(base + "/api/provision/tok-ama-12345678?wireless=yes")).text();
  check("manual DNS name is used on check-in", (dnsCtl.includes("dns-name=login.shop") || dnsCtl.includes('dns-name="login.shop"')) && (dnsCtl.includes("name=login.shop") || dnsCtl.includes('name="login.shop"')), dnsCtl.includes("dns-name=") ? "found wrong dns-name" : "missing dns-name");
  check("manual DNS name is used in full setup", dnsScript.includes("dns-name=login.shop") || dnsScript.includes('dns-name="login.shop"'), dnsScript.slice(dnsScript.indexOf("dns-name"), dnsScript.indexOf("dns-name") + 80));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678" }] }, amaCookie);
  await fetch(base + "/api/provision/tok-ama-12345678/control?cpu=1&free=1&total=2&users=AMATEST1");
  const afterUse = await json(await send("GET", "/api/state", undefined, amaCookie));
  const used = (afterUse.docs?.vouchers?.value ?? []).find((v) => v.code === "AMATEST1");
  check("the voucher clock starts when the customer gets online", used?.status === "Used" && typeof used?.activatedAtMs === "number" && used.expiresAtMs > Date.now(), JSON.stringify(used));
  {
    const logNow = (await json(await send("GET", "/api/state/activityLog", undefined, amaCookie)))?.value ?? [];
    const loginRows = logNow.filter((e) => /AMATEST1 logged in successfully/.test(e.message ?? ""));
    check("the activity log says when a voucher logged in", loginRows.length === 1 && loginRows[0].category === "Voucher" && loginRows[0].by === "system", JSON.stringify(logNow.slice(0, 2)));
    // The dashboard saving its older copy of the log does not drop it; clearing the log does.
    await send("PUT", "/api/state/activityLog", { value: [{ id: `log-${Date.now()}-abcde`, timestamp: "now", category: "Settings", message: "Saved a setting" }] }, amaCookie);
    const afterSave = (await json(await send("GET", "/api/state/activityLog", undefined, amaCookie)))?.value ?? [];
    check("a dashboard save keeps the voucher login entry", afterSave.some((e) => /AMATEST1 logged in/.test(e.message ?? "")) && afterSave.some((e) => e.message === "Saved a setting"), JSON.stringify(afterSave));
    await fetch(base + "/api/provision/tok-ama-12345678/control?cpu=1&users=AMATEST1");
    const again = (await json(await send("GET", "/api/state/activityLog", undefined, amaCookie)))?.value ?? [];
    check("a voucher already online is not logged again", again.filter((e) => /AMATEST1 logged in/.test(e.message ?? "")).length === 1);
    // On/off history from the router's 2-second ping: online, off, online again = two "on" stretches, the first closed.
    const ping = (users) => fetch(base + `/api/provision/tok-ama-12345678/pending?active=${users ? 1 : 0}&users=${users}`);
    await ping("AMATEST1");
    await ping("");
    await new Promise((r) => setTimeout(r, 30));
    await ping("AMATEST1");
    const trace = await json(await send("GET", "/api/reports/voucher-usage?code=AMATEST1", undefined, amaCookie));
    const tl = trace?.timeline ?? [];
    check("a voucher's on/off history shows each time it went off and came back", tl.length >= 2 && !!tl[tl.length - 2].off && tl[tl.length - 1].off === null && trace?.allowance && "dataBytes" in trace.allowance, JSON.stringify(tl.slice(-3)));
  }
  const again = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("the first phone keeps the voucher and other phones are locked out", again.includes("mac-address=$m") && (again.includes('name="AMATEST1"') || again.includes("already in sync")), again.includes("mac-address=$m") ? "mac bind ok" : again.slice(0, 300));
  const kept = (await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.vouchers?.value ?? [];
  await send("PUT", "/api/state/vouchers", { value: [...kept, { code: "USEONLY1", password: null, packageName: "Ama Daily", status: "Available", countFrom: "usage", limitBy: "days" }, { code: "DATAONLY1", password: null, packageName: "Ama Daily", status: "Available", countFrom: "signin", limitBy: "data" }] }, amaCookie);
  const choiceCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("a usage voucher counts the day only while online", choiceCtl.includes('name="USEONLY1"') && choiceCtl.includes("limit-uptime=1d"));
  check("a data voucher has no day cap", choiceCtl.includes('name="DATAONLY1"') && choiceCtl.includes("limit-uptime=0s"));
  await fetch(base + "/api/provision/tok-ama-12345678/control?cpu=1&users=USEONLY1");
  const usageVoucher = ((await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.vouchers?.value ?? []).find((v) => v.code === "USEONLY1");
  check("signing in does not start a running clock on a usage voucher", !!usageVoucher?.activatedAtMs && !usageVoucher.expiresAtMs, JSON.stringify(usageVoucher));
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], remoteAccessEnabled: true, wanInterface: "ether1" }] }, amaCookie);
  const remoteCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("switching remote access on opens WinBox", remoteCtl.includes('comment="HotspotPro remote WinBox"') && remoteCtl.includes("back-to-home-vpn=enabled") && remoteCtl.includes("ddns-enabled=yes") && remoteCtl.includes("192.168.216.0/24") && remoteCtl.includes('comment="HotspotPro remote API"'));
  await send("PUT", "/api/state/routers", {
    value: [{
      ...routerA[0],
      multiWanMode: "Load Balancing + Failover",
      managementPort: "ether5",
      ispLinks: [
        { id: "1", label: "MTN", interface: "ether1", connectionType: "DHCP", gateway: "", dnsServers: "8.8.8.8", healthCheckIp: "8.8.8.8", allowRemovalFromBridge: true },
        { id: "2", label: "Vodafone", interface: "ether2", connectionType: "DHCP", gateway: "", dnsServers: "1.1.1.1", healthCheckIp: "1.1.1.1", allowRemovalFromBridge: true },
      ],
    }],
  }, amaCookie);
  const wanCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("Multi-WAN load balancing is applied on check-in", wanCtl.includes("HotspotPro Multi-WAN") && wanCtl.includes("interface=ether1") && wanCtl.includes("interface=ether2") && wanCtl.includes("add-default-route=yes default-route-distance=200") && wanCtl.includes("per-connection-classifier") && wanCtl.includes('comment="HotspotPro WAN"') && wanCtl.includes("HotspotPro WAN probe") && wanCtl.includes("check-gateway=ping") && wanCtl.includes('comment="HotspotPro WAN DHCP Client"'), wanCtl.slice(wanCtl.indexOf("Multi-WAN"), wanCtl.indexOf("Multi-WAN") + 800));
  const wanRules = wanCtl.split("/ip firewall mangle add").slice(1).filter((r) => r.includes("HotspotPro WAN PCC") || r.slice(0, 400).includes("HotspotPro WAN route"));
  check("two ISPs: phones that have not logged in still get the login page", wanRules.length >= 4 && wanRules.every((r) => r.slice(0, 200).includes("hotspot=auth") && r.slice(0, 200).includes("dst-address-type=!local")) && wanCtl.includes("chain=output out-interface=!hotspotpro-bridge") && wanCtl.includes("HotspotPro WAN DNS"), wanRules[0]?.slice(0, 300));
  check("the check-in tests each internet line and reports it last", wanCtl.includes("/api/provision/tok-ama-12345678/lines?s=") && wanCtl.lastIndexOf("hpLineN") > wanCtl.lastIndexOf("HotspotPro WAN DNS"));
  const lineRow = async () => (await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.routers?.value?.[0];
  await fetch(base + "/api/provision/tok-ama-12345678/lines?s=ether1:up,ether2:dead,ether3:nonsense");
  const lines1 = (await lineRow())?.lineStates;
  await fetch(base + "/api/provision/tok-ama-12345678/lines?s=ether1:up,ether2:up");
  const lines2 = (await lineRow())?.lineStates;
  check("each line's state is kept, with when it changed", lines1?.length === 2 && lines1[1].state === "dead" && lines2?.[1].state === "up" && lines2[0].since === lines1[0].since, JSON.stringify([lines1, lines2]));
  check("check-in reports WAN IP from Multi-WAN or the first DHCP client", wanCtl.includes('comment="HotspotPro WAN"') && wanCtl.includes("HotspotPro WAN DHCP Client") && wanCtl.includes("wanip="), "wanip reporting");
  await send("PUT", "/api/state/vouchers", { value: [{ code: "TVBOX01", password: null, packageName: "Ama Daily", status: "Used", boundMac: "AA:BB:CC:DD:EE:FF", activatedAtMs: Date.now(), expiresAtMs: Date.now() + 86400000 }] }, amaCookie);
  const tvCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("buy-for-TV locks the voucher to that MAC on the router", tvCtl.includes('name="TVBOX01"') && tvCtl.includes("mac-address=AA:BB:CC:DD:EE:FF") && tvCtl.includes('name="AA:BB:CC:DD:EE:FF"'), tvCtl.slice(0, 900));
  await fetch(base + "/api/provision/tok-ama-12345678/control?cpu=1&wanip=41.1.1.1&dns=abc.sn.mynetname.net");
  const direct = (await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.routers?.value?.[0];
  check("a public address is the WinBox address", direct?.winboxReach === "direct" && direct?.winboxAddress === "abc.sn.mynetname.net:8291", JSON.stringify(direct?.winboxAddress));
  await fetch(base + "/api/provision/tok-ama-12345678/control?cpu=1&wanip=192.168.1.20&pub=41.1.1.1");
  const relay = (await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.routers?.value?.[0];
  check("a router behind another modem uses the relay address", relay?.winboxReach === "relay" && relay?.winboxAddress === "192.168.216.1", JSON.stringify(relay?.winboxAddress));
  // Two peers, like a real Back To Home conf (*.sn.mynetname.net and *.vpn.mynetname.net).
  const wg = await fetch(base + "/api/provision/tok-ama-12345678/winbox", { method: "POST", body: "[Interface]\nPrivateKey = abcdefghijklmnop=\nAddress = 192.168.216.2/32\n\n[Peer]\nPublicKey = abc=\nEndpoint = localhost:13231\n\n[Peer]\nPublicKey = def=\nAllowedIPs = 0.0.0.0/0\nEndpoint = localhost:35988\n" });
  const savedWg = (await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.routers?.value?.[0];
  check("the router can hand over its WireGuard file", wg.status === 200 && savedWg?.wireguardConfig?.includes("PrivateKey") && savedWg?.wireguardTunnelIp === "192.168.216.1", String(wg.status));
  const armedFor = (t) => relayArms.at(-1)?.find((r) => r.token === t);
  for (let i = 0; i < 20 && !armedFor("tok-ama-12345678"); i++) await sleep(100);
  check("the cloud WinBox relay gets the router's tunnel and its own port", armedFor("tok-ama-12345678")?.port === 8291 && armedFor("tok-ama-12345678")?.config.includes("Endpoint = localhost:35988"), JSON.stringify(relayArms.at(-1)));
  await send("PUT", "/api/state/routers", { value: routerA }, amaCookie);
  check("the check-in sends the router's CPU and memory", cloudCtl.includes("cpu-load") && cloudCtl.includes("free-memory") && cloudCtl.includes("board-name") && cloudCtl.includes("identity"));
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], loginMode: "local" }] }, amaCookie);
  const localCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("local mode keeps login on the router", localCtl.includes("HotspotPro login: local") && localCtl.includes("use-radius=no") && !localCtl.includes("use-radius=yes"), localCtl.slice(0, 400));
  await send("PUT", "/api/state/routers", { value: routerA }, amaCookie);
  check("finished setup appears on the site", (await send("POST", "/api/provision", { token: "tok-done-12345678", router: { name: "Finished Router", loginMode: "cloud", hotspotEnabled: true, wanInterface: "ether1" } }, amaCookie)).status === 200
    && (await fetch(base + "/api/provision/tok-done-12345678/done?failed=0")).status === 200);
  const linked = await json(await send("GET", "/api/state", undefined, amaCookie));
  const finished = (linked.docs?.routers?.value ?? []).find((r) => r.provisioningToken === "tok-done-12345678");
  // Without HOTSPOTPRO_RADIUS=on, cloud is stored as local (vouchers pushed onto the MikroTik).
  check("the site shows that router connected", finished?.status === "Online" && finished?.provisioningStatus === "Provisioned" && finished?.name === "Finished Router" && finished?.loginMode === "local", JSON.stringify(finished));
  await send("PUT", "/api/state/routers", { value: routerA }, amaCookie);

  // ---- setup script: ISP port, device-mode check ----
  const scriptA = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("setup creates the management login", scriptA.includes("name=hotspotpro") && scriptA.includes("port=8728"));
  check("ISP port is ether1 by default (DHCP client + NAT)", scriptA.includes("/ip dhcp-client add interface=ether1") && scriptA.includes("out-interface=ether1 action=masquerade"));
  check("the ISP port is taken out of the old bridge so it can get an address", scriptA.includes("bridge port remove [find where interface=ether1]"));
  check("the check-in is allowed to download", scriptA.includes("policy=ftp,reboot,read,write,policy,test"));
  check("setup downloads the captive portal pages", scriptA.includes("/login.html") && scriptA.includes("alogin.html") && scriptA.includes("HotspotPro login: cloud"));
  check("setup installs the captive portal without reset-html prompt", !scriptA.includes("/ip hotspot reset-html") && scriptA.includes("Installing the HotspotPro captive portal") && scriptA.includes("md5.js") && scriptA.includes("hotspot/hotspotpro.css"));
  check("setup replaces the MikroTik login page", scriptA.includes('/file remove [find where name=($hpDir . "/login.html")]') && scriptA.includes("rlogin.html") && scriptA.includes("HotspotPro designed-portal") && scriptA.includes("/tool fetch url="));
  check("setup disables other hotspot servers so only HotspotPro HTML is used", scriptA.includes('/ip hotspot disable [find where name!="hotspotpro"]') && scriptA.includes("html-directory-override=\\$hpHtmlDir"));
  check("setup sets the clock, the API login and tethering protection", scriptA.includes("time-zone-name=Africa/Accra") && scriptA.includes("API user created: hotspotpro") && scriptA.includes("new-ttl=set:1") && scriptA.includes("mac-cookie-timeout=30d"));
  const registered = await send("POST", "/api/provision", { token: "tok-live-12345678", router: { name: "Live Router", loginMode: "local", hotspotEnabled: true, routerType: "New Router", wanInterface: "ether1" } }, amaCookie);
  const liveScript = await (await fetch(base + "/api/provision/tok-live-12345678")).text();
  check("the login mode chosen while adding a router is in the setup script", registered.status === 200 && liveScript.includes("HotspotPro login: local") && liveScript.includes("use-radius=no") && !liveScript.includes("use-radius=yes"), String(registered.status));
  // ---- an Existing Router keeps its own hotspots, and they open OUR login page ----
  const oldReg = await send("POST", "/api/provision", { token: "tok-exist-12345678", router: { name: "Old Router", loginMode: "local", hotspotEnabled: true, routerType: "Existing Router", wanInterface: "ether1" } }, amaCookie);
  const oldSetup = await (await fetch(base + "/api/provision/tok-exist-12345678")).text();
  const adopts = (s) => s.includes('/ip hotspot profile find where name!="hotspotpro"') && s.includes("html-directory=$hpDir") && s.includes('"http-pap"');
  check("existing router: its own hotspots open our login page", oldReg.status === 200 && adopts(oldSetup), String(oldReg.status));
  check("existing router: setup never switches its hotspots or DHCP off", !oldSetup.includes("/ip hotspot disable [find where name!=") && !oldSetup.includes("/ip dhcp-server disable [find where name!="));
  check("new router: only our hotspot runs", !adopts(liveScript) && liveScript.includes('/ip hotspot disable [find where name!="hotspotpro"]'));
  for (const file of ["login.html", "rlogin.html", "login.html?offline=1", "rlogin.html?offline=1"]) {
    const size = Buffer.byteLength(await (await fetch(base + "/api/provision/tok-exist-12345678/" + file)).text());
    check(`${file} is small enough for older RouterOS to read back`, size < 4000, String(size));
  }
  const skin = await (await fetch(base + "/api/provision/tok-exist-12345678/hotspotpro.css")).text();
  check("the login page styles are served beside it", skin.includes("main{") && skin.includes(".f input") && !skin.includes("undefined"), skin.slice(0, 120));
  const lint = await json(await send("GET", "/api/provision/tok-live-12345678/check?origin=" + encodeURIComponent("http://192.168.88.10:4000"), undefined, amaCookie));
  check("the setup script passes the RouterOS check", lint.report?.ok === true, JSON.stringify(lint.report?.errors ?? lint));
  check("script finishes the hotspot and does not restart the router", scriptA.includes("/ip hotspot profile add") && scriptA.indexOf("/ip hotspot profile add") < scriptA.indexOf("Your hotspot is configured and ready.") && !scriptA.includes("/system device-mode update") && !scriptA.includes("/system reboot") && !scriptA.includes("/system package update install") && scriptA.includes("$hpKeep"));
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], wanInterface: "ether3" }] }, amaCookie);
  const scriptWan = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("a chosen ISP port is used, and ether1 joins the LAN bridge", scriptWan.includes("/ip dhcp-client add interface=ether3") && scriptWan.includes("interface=ether1 comment=\"HotspotPro\"") && !scriptWan.includes("bridge port add bridge=hotspotpro-bridge interface=ether3"));
  await send("PUT", "/api/state/routers", { value: routerA }, amaCookie);
  check("device-mode problem is reported on the router", (await fetch(base + "/api/provision/tok-ama-12345678/done?failed=0&dm=blocked")).status === 200
    && /device-mode/.test(JSON.stringify((await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.routers?.value?.[0]?.lastError)));

  // ---- admin port: the computer's cable stays outside the hotspot ----
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], wanInterface: "ether1", managementPort: "ether5", routerType: "New Router" }] }, amaCookie);
  const scriptM = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("admin port ether5 is kept out of the hotspot bridge", !scriptM.includes("bridge=hotspotpro-bridge interface=ether5") && scriptM.includes("bridge=hotspotpro-bridge interface=ether4") && scriptM.includes("bridge=hotspotpro-bridge interface=ether2"));
  check("admin port gets its own small network when the router has none", scriptM.includes("hotspotpro-admin") && scriptM.includes('address="192.168.88.1/24"'));
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], wanInterface: "ether1", managementPort: "ether1" }] }, amaCookie);
  const scriptM2 = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("the ISP port can never be the admin port", !scriptM2.includes("bridge=hotspotpro-admin interface=ether1") && !scriptM2.includes("Admin port ether1"));
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], pppoeEnabled: true, pppoeNetwork: "192.168.91.0/24", routerType: "New Router" }] }, amaCookie);
  const scriptPpp = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("PPPoE starts a server on the hotspot without RADIUS", scriptPpp.includes("interface pppoe-server server add service-name=hotspotpro interface=hotspotpro-bridge") && scriptPpp.includes("/ppp aaa set use-radius=no") && !scriptPpp.includes("/radius add"));
  await send("PUT", "/api/state/routers", { value: routerA }, amaCookie);
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], wanInterface: "ether1", managementPort: "", lastPortFree: true, routerType: "New Router" }] }, amaCookie);
  const scriptAuto = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("the script counts the ports and keeps the last one free", scriptAuto.includes(":set hpLast") && scriptAuto.includes("ethernet ports") && !scriptAuto.includes("bridge=hotspotpro-bridge interface=ether5"));
  const lintAuto = await json(await send("GET", "/api/provision/tok-ama-12345678/check?origin=" + encodeURIComponent("http://192.168.88.10:4000"), undefined, amaCookie));
  check("the automatic port script passes the RouterOS check", lintAuto.report?.ok === true, JSON.stringify(lintAuto.report?.errors ?? lintAuto));
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], wanInterface: "ether3", managementPort: "", lastPortFree: false, routerType: "New Router" }] }, amaCookie);
  const scriptJoin = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("a chosen internet port is used and the last port can join the hotspot", scriptJoin.includes("interface=ether3") && scriptJoin.includes('$n != "ether3"') && !scriptJoin.includes(":set hpLast"));
  await send("PUT", "/api/state/routers", { value: routerA }, amaCookie);

  // ---- WinBox from the ISP-side private network (e.g. computer on the Starlink router's WiFi) ----
  const scriptNo = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("WinBox on the same network is opened in the background", scriptNo.includes("HotspotPro WinBox from ISP network") && scriptNo.includes("back-to-home-vpn=enabled"));
  await send("PUT", "/api/state/routers", { value: [{ ...routerA[0], adminFromWan: true }] }, amaCookie);
  const scriptW = await (await fetch(base + "/api/provision/tok-ama-12345678")).text();
  check("WinBox opened to private addresses on the ISP port only", scriptW.includes("in-interface=ether1 src-address-list=hotspotpro-private protocol=tcp dst-port=8291") && scriptW.includes("address=192.168.0.0/16") && !scriptW.includes("dst-address-list"));
  await send("PUT", "/api/state/routers", { value: routerA }, amaCookie);

  // ---- customers' login page + self-checks ----
  check("script uses the right hotspot folder (flash-aware)", scriptA.includes("html-directory=$hpPick") && scriptA.includes("flash/hotspot"));
  check("setup disables free trial and plants the offline portal lock", scriptA.includes("trial-uptime-limit=0s") && !scriptA.includes("trial-uptime=0s") && scriptA.includes("hotspotpro-guard") && scriptA.includes("HotspotPro access lock"));
  const loginHtml = await (await fetch(base + "/api/provision/tok-ama-12345678/login.html")).text();
  // Online the site portal opens at once (redirect first thing in <head>, no check, no wait). With no
  // internet the router switches to its "-offline" pages: the plain voucher form.
  // …except when the address carries a voucher from site Connect (#hpu=…): then the form logs in.
  // A refused login ($(error)) stays on the router form and shows why. The auto-login is plain PAP
  // (CHAP fields removed, password not hashed): a CHAP login was refused and bounced to the portal.
  const sitePortalFirst = (html) => /<head><script>var hpErr="\$\(error\)";[^<]*if\(!hpErr&&\(location\.hash\|\|""\)\.indexOf\("hpu="\)<0\)\{document\.documentElement\.style\.cssText="display:none";location\.replace\("[^"]*\/portal\?rt=tok-ama-12345678&login=\$\(link-login-only\)[^"]*"\)\}<\/script><noscript><meta http-equiv="refresh" content="0;url=/.test(html) && !html.includes("Opening the WiFi portal") && !html.includes('fetch("') && html.includes('<main style="display:none">') && html.includes('indexOf("hpu=")<0)return') && html.includes("f.submit()") && html.includes('["chap-id","chap-challenge"]') && !/doLogin\(\);f\.submit/.test(html) && html.includes('f.dst.value="https://www.google.com/"') && html.includes("p.textContent=hpErr");
  const offlineLogin = await (await fetch(base + "/api/provision/tok-ama-12345678/login.html?offline=1")).text();
  check("the offline login page is the plain router voucher form", offlineLogin.includes('action="$(link-login-only)"') && offlineLogin.includes('name="username"') && !offlineLogin.includes("location.replace") && !offlineLogin.includes('http-equiv="refresh"') && offlineLogin.includes("hp-stamp:"), offlineLogin.slice(0, 200));
  check("the check-in keeps the offline pages on the router, current", cloudCtl.includes('/login.html?offline=1" dst-path="hotspot-offline/login.html"') && cloudCtl.includes('name="hotspot-offline/login.html"') && cloudCtl.includes("$hpOff"), "offline pages not downloaded/checked");
  check("with no internet the router switches to the offline pages, and back", cloudCtl.includes('(\\$d . \\"-offline\\")') && cloudCtl.includes("html-directory=\\$n"), "no page switch in the offline code");
  check("login page opens the site portal at once (router form when offline)", loginHtml.includes("HotspotPro designed-portal") && sitePortalFirst(loginHtml) && loginHtml.includes('action="$(link-login-only)"') && loginHtml.includes('name="username"'), loginHtml.slice(0, 280));
  const rloginHtml = await (await fetch(base + "/api/provision/tok-ama-12345678/rlogin.html")).text();
  check("the redirect login page also opens the site portal first", rloginHtml.includes("HotspotPro designed-portal") && sitePortalFirst(rloginHtml) && rloginHtml.includes('action="$(link-login-only)"'));
  const logoutHtml = await (await fetch(base + "/api/provision/tok-ama-12345678/logout.html")).text();
  check("after logout the site portal opens again", sitePortalFirst(logoutHtml));
  check("check-in replaces MikroTik default HTML using HotspotPro marker", cloudCtl.includes("HotspotPro designed-portal") && cloudCtl.includes("hp-stamp:") && cloudCtl.includes('/ip hotspot disable [find where name!="hotspotpro"]'), "marker + disable other hotspots");
  check("login page for an unknown router is refused", (await fetch(base + "/api/provision/not-a-real-token/login.html")).status === 404);
  const alogin = await (await fetch(base + "/api/provision/tok-ama-12345678/alogin.html")).text();
  check("success page shows login message and opens Google", alogin.includes("Login successful") && alogin.includes("https://www.google.com/"));
  const loginDst = await (await fetch(base + "/api/provision/tok-ama-12345678/login.html")).text();
  // The form keeps the phone's original address (dst=$(link-orig-esc)); after login MikroTik shows
  // alogin.html, which shows what is left and opens the voucher details page (Start browsing → Google).
  check("login form keeps the original address after connect", loginDst.includes('name="dst" value="$(link-orig-esc)"'));
  check("success page shows time and data left, then the voucher details page", alogin.includes("$(session-time-left)") && alogin.includes("$(remain-bytes-total)") && alogin.includes("/portal/status?rt=tok-ama-12345678") && alogin.includes("#u="));
  check("error page keeps a fast voucher form on the router", (await (await fetch(base + "/api/provision/tok-ama-12345678/error.html")).text()).includes('action="$(link-login-only)"') && (await (await fetch(base + "/api/provision/tok-ama-12345678/error.html")).text()).includes("Buy a package") && (await (await fetch(base + "/api/provision/tok-ama-12345678/error.html")).text()).includes("did not work"));

  // ---- voucher status messages (success / used / expired / wrong router) ----
  await send("PUT", "/api/state/vouchers", {
    value: [
      { code: "OKVOUCH1", password: null, packageName: "Ama Daily", status: "Available", batchId: null },
      { code: "USEDVOU1", password: null, packageName: "Ama Daily", status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 86400000, boundMac: "AA:BB:CC:DD:EE:FF", batchId: null },
      { code: "EXPIRED1", password: null, packageName: "Ama Daily", status: "Expired", activatedAtMs: Date.now() - 86400000, expiresAtMs: Date.now() - 1000, batchId: null },
      { code: "OTHERNET", password: null, packageName: "Other Site Only", status: "Available", batchId: null },
    ],
  }, amaCookie);
  await send("PUT", "/api/state/packages", {
    value: [
      { id: "p1", name: "Ama Daily", downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price: 3, status: "Active", validity: "1 day" },
      { id: "p2", name: "Other Site Only", downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price: 3, status: "Active", validity: "1 day", routerIps: ["10.9.9.9"], applyToAllSites: false },
    ],
  }, amaCookie);
  // Sending a voucher by SMS: needs a real phone number; with SMS switched off it says so.
  check("voucher SMS needs a phone number", (await send("POST", "/api/sms/voucher", { code: "OKVOUCH1", phone: "12" }, amaCookie)).status === 400);
  const smsOff = await send("POST", "/api/sms/voucher", { code: "OKVOUCH1", phone: "0244123456" }, amaCookie);
  check("voucher SMS reports when SMS is switched off", smsOff.status === 502 && /Settings/.test((await json(smsOff)).message || ""));
  check("voucher SMS needs a signed-in admin or agent", (await send("POST", "/api/sms/voucher", { code: "OKVOUCH1", phone: "0244123456" })).status === 401);
  // The "You're connected" page reads what a voucher gives and what is left, without changing it.
  const vst = await json(await send("POST", "/api/portal/voucher-status", { username: "USEDVOU1" }, "", { "x-hsp-rt": "tok-ama-12345678" }));
  check("voucher details: package, time left and end time", vst.ok === true && vst.packageName === "Ama Daily" && vst.limitBy === "both" && vst.secondsLeft > 86000 && vst.secondsLeft <= 86400 && typeof vst.endsAtMs === "number" && vst.finished === false && !("password" in vst), JSON.stringify(vst));
  {
    // A package's Data policy (time only, counted while online) carries to vouchers that have no setting of their own.
    const pkgsNow = (await json(await send("GET", "/api/state/packages", undefined, amaCookie))).value || [];
    const withPolicy = pkgsNow.map((p) => (p.name === "Ama Daily" ? { ...p, limitBy: "days", countFrom: "usage" } : p));
    await send("PUT", "/api/state/packages", { value: withPolicy }, amaCookie);
    const vp = await json(await send("POST", "/api/portal/voucher-status", { username: "USEDVOU1" }, "", { "x-hsp-rt": "tok-ama-12345678" }));
    check("a voucher follows its package's data policy (time only, counted while online)", vp.limitBy === "days" && vp.countFrom === "usage", JSON.stringify({ limitBy: vp.limitBy, countFrom: vp.countFrom }));
    await send("PUT", "/api/state/packages", { value: pkgsNow }, amaCookie);
  }
  const vstBad = await send("POST", "/api/portal/voucher-status", { username: "NOSUCHV1" }, "", { "x-hsp-rt": "tok-ama-12345678" });
  check("voucher details: unknown code is refused", vstBad.status === 404);
  const vstExp = await json(await send("POST", "/api/portal/voucher-status", { username: "EXPIRED1" }, "", { "x-hsp-rt": "tok-ama-12345678" }));
  check("voucher details: an expired voucher shows as finished", vstExp.ok === true && vstExp.finished === true && vstExp.secondsLeft === 0, JSON.stringify(vstExp));
  const okV = await json(await send("POST", "/api/portal/voucher", { username: "OKVOUCH1", password: "OKVOUCH1" }, "", { "x-hsp-rt": "tok-ama-12345678" }));
  check("valid voucher returns success message and Google redirect", okV.valid === true && /Login successful/i.test(okV.message || "") && okV.redirect === "https://www.google.com/", JSON.stringify(okV));
  // Connect opens the router's OWN login page with the voucher after # (its script logs in). The
  // hotspot would not serve an extra page from its folder (hp-go*.html gave "404 Not Found").
  const goName = `hp-go-${okV.ticketId}.html`;
  check("Connect logs in through the router's own login page", /^http:\/\/[0-9.]+\/login#hpu=OKVOUCH1&hpp=OKVOUCH1$/.test(okV.continueUrl || ""), okV.continueUrl);
  const goCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("…which the check-in downloads into every page folder without deleting it first", goCtl.includes(`dst-path="hotspot/${goName}"`) && goCtl.includes(`dst-path="hotspot-offline/${goName}"`) && !goCtl.includes('/file remove [find where name="hotspot/hp-go.html"]') && goCtl.includes(`:local hpKeep {"${goName}"}`), (goCtl.match(/hp-go[^\n]{0,160}/) || ["no hp-go"])[0]);
  const usedV = await send("POST", "/api/portal/voucher", { username: "USEDVOU1", password: "USEDVOU1", mac: "11:22:33:44:55:66" }, "", { "x-hsp-rt": "tok-ama-12345678" });
  const usedBody = await json(usedV);
  check("used voucher returns a clear used message", usedV.status === 403 && usedBody.code === "used" && /already been used/i.test(usedBody.message || ""), JSON.stringify(usedBody));
  const expV = await send("POST", "/api/portal/voucher", { username: "EXPIRED1", password: "EXPIRED1" }, "", { "x-hsp-rt": "tok-ama-12345678" });
  const expBody = await json(expV);
  check("expired voucher returns a clear expired message", expV.status === 403 && expBody.code === "expired" && /expired/i.test(expBody.message || ""), JSON.stringify(expBody));
  // A second real (provisioned) router owns "Other Site Only". With a single router, or a package
  // pointing at a router that no longer exists, the product deliberately lets the voucher through.
  await send("PUT", "/api/state/routers", { value: [...routerA, { ip: "10.9.9.9", name: "Other Site", status: "Online", provisioningStatus: "Provisioned", provisioningToken: "tok-other-9999999" }] }, amaCookie);
  const wrongV = await send("POST", "/api/portal/voucher", { username: "OTHERNET", password: "OTHERNET" }, "", { "x-hsp-rt": "tok-ama-12345678" });
  const wrongBody = await json(wrongV);
  await send("PUT", "/api/state/routers", { value: routerA }, amaCookie);
  check("voucher for a different router is refused", wrongV.status === 403 && wrongBody.code === "wrong_router" && /different/i.test(wrongBody.message || ""), JSON.stringify(wrongBody));
  // Restore Ama Daily package for later checks that expect it.
  await send("PUT", "/api/state/packages", { value: [{ id: "p1", name: "Ama Daily", downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price: 3, status: "Active", validity: "1 day" }] }, amaCookie);
  await send("PUT", "/api/state/vouchers", { value: [{ code: "AMATEST1", password: null, packageName: "Ama Daily", status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 86400000 }] }, amaCookie);

  // ---- fast push: the router asks /pending every 2s and runs the check-in when something changed ----
  const pendingOf = async () => (await (await fetch(base + "/api/provision/tok-ama-12345678/pending")).text()).trim();
  const fastCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("check-in installs the 2s fast-push scheduler", fastCtl.includes("name=hotspotpro-ping interval=2s") && fastCtl.includes("/api/provision/tok-ama-12345678/pending") && fastCtl.includes("/system script run hotspotpro-control"), "no hotspotpro-ping");
  check("nothing new right after a check-in", (await pendingOf()) === "0", await pendingOf());
  await send("PUT", "/api/state/packages", { value: [{ id: "p1", name: "Ama Daily", downloadMbps: 6, uploadMbps: 6, durationValue: 1, durationUnit: "Days", price: 3, status: "Active", validity: "1 day" }] }, amaCookie);
  check("a package change is picked up at once", (await pendingOf()) === "1", await pendingOf());
  await fetch(base + "/api/provision/tok-ama-12345678/control");
  check("…and cleared once the router has it", (await pendingOf()) === "0", await pendingOf());
  await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "sync-time" }, amaCookie);
  check("a dashboard button is picked up at once", (await pendingOf()) === "1", await pendingOf());
  await fetch(base + "/api/provision/tok-ama-12345678/control");
  // The 2s ping also reports who is online, so Active Users keeps up without a full check-in.
  check("the fast ping reports who is online", fastCtl.includes("?active=") && fastCtl.includes("/ip hotspot active get $i user"), "no active users in ping");
  const routersRev = async () => (await json(await send("GET", "/api/state/routers", undefined, amaCookie))).rev;
  await fetch(base + "/api/provision/tok-ama-12345678/pending?active=2&users=,ZZTOP002,AMATEST1");
  const liveRow = (await json(await send("GET", "/api/state/routers", undefined, amaCookie))).value?.[0];
  check("…and Active Users updates within a ping", liveRow?.clients === 2 && JSON.stringify(liveRow?.liveUsers) === JSON.stringify(["AMATEST1", "ZZTOP002"]), JSON.stringify({ clients: liveRow?.clients, users: liveRow?.liveUsers }));
  const revBefore = await routersRev();
  await fetch(base + "/api/provision/tok-ama-12345678/pending?active=2&users=,AMATEST1,ZZTOP002");
  check("…without saving again when nothing changed", (await routersRev()) === revBefore, `${revBefore} -> ${await routersRev()}`);
  await fetch(base + "/api/provision/tok-ama-12345678/control");

  // ---- a package deleted with "keep customers" still serves its customers ----
  await send("PUT", "/api/state/deletedPackages", { value: [{ pkg: { id: "p9", name: "Gone Weekly", downloadMbps: 7, uploadMbps: 7, durationValue: 7, durationUnit: "Days", price: 9, status: "Active", validity: "7 days" }, deletedAtMs: Date.now(), keepCustomers: true }] }, amaCookie);
  await send("PUT", "/api/state/vouchers", { value: [{ code: "AMATEST1", password: null, packageName: "Ama Daily", status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 86400000 }, { code: "GONEWK01", password: null, packageName: "Gone Weekly", status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 7 * 86400000 }] }, amaCookie);
  const goneCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("customers of a package deleted with 'keep customers' keep its speed", goneCtl.includes('profile add name="Gone Weekly"') && goneCtl.includes('[find where name="Gone Weekly"] rate-limit=7000k/7000k') && goneCtl.includes('name="GONEWK01"'), (goneCtl.match(/Gone Weekly[^\n]{0,120}/) || ["no Gone Weekly"])[0]);
  // ---- separate upload / download speeds, "best speed", and how devices share a voucher ----
  {
    const p1 = { id: "p1", name: "Ama Daily", downloadMbps: 6, uploadMbps: 6, durationValue: 1, durationUnit: "Days", price: 3, status: "Active", validity: "1 day" };
    const mk = (id, name, extra) => ({ id, name, durationValue: 1, durationUnit: "Days", price: 2, status: "Active", validity: "1 day", downloadMbps: 10, uploadMbps: 5, ...extra });
    await send("PUT", "/api/state/packages", { value: [p1,
      mk("pf", "Dev First", { devices: 1, deviceMode: "first" }),
      mk("ps", "Dev Switch", { devices: 1, deviceMode: "switch" }),
      mk("pt", "Dev Together", { devices: 3, deviceMode: "together" }),
      mk("pb", "Best Speed", { downloadMbps: 0, uploadMbps: 0 }),
    ] }, amaCookie);
    const used = (code, packageName) => ({ code, password: null, packageName, status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 86400000, boundMac: "AA:BB:CC:DD:EE:01" });
    await send("PUT", "/api/state/vouchers", { value: [used("DEVFIRST", "Dev First"), used("DEVSWTCH", "Dev Switch"), used("DEVTOGTH", "Dev Together")] }, amaCookie);
    const ctl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
    const line = (name, prop) => (ctl.match(new RegExp(`name="${name}"\] ${prop}=[^ }]*( |$)`)) || [""])[0];
    check("upload and download speeds are set separately", line("Dev First", "rate-limit").includes("rate-limit=5000k/10000k"), line("Dev First", "rate-limit"));
    check("'best speed' means no limit on the router (not 1 kbps)", line("Best Speed", "rate-limit").includes("rate-limit=0/0"), line("Best Speed", "rate-limit"));
    check("'together' lets that many devices online at once", line("Dev Together", "shared-users").includes("shared-users=3"));
    check("'one at a time, newest takes over' signs the old device out on login", line("Dev Switch", "shared-users").includes("shared-users=2") && /name="Dev Switch"\] on-login="[^\n]*active remove/.test(ctl));
    check("'first device' keeps the code tied to the first phone", /name="DEVFIRST"[^\n]*mac-address=AA:BB:CC:DD:EE:01/.test(ctl) && /name="Dev First"\] on-login=""/.test(ctl));
    check("shared vouchers are not tied to one phone", /name="DEVTOGTH"[^\n]*mac-address=00:00:00:00:00:00/.test(ctl) && /name="DEVSWTCH"[^\n]*mac-address=00:00:00:00:00:00/.test(ctl));
    await send("PUT", "/api/state/packages", { value: [p1] }, amaCookie);
    await send("PUT", "/api/state/vouchers", { value: [{ code: "AMATEST1", password: null, packageName: "Ama Daily", status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 86400000 }, { code: "GONEWK01", password: null, packageName: "Gone Weekly", status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 7 * 86400000 }] }, amaCookie);
    await fetch(base + "/api/provision/tok-ama-12345678/control");
  }
  check("…and the deleted package is not sold any more", !(await (await fetch(base + "/api/portal/config?rt=tok-ama-12345678")).text()).includes("Gone Weekly"));
  // A voucher whose package is gone entirely (old one-click deletes left these behind) does not work:
  // not put on the router, its leftover profile is cleaned up, and the portal says why.
  await send("PUT", "/api/state/vouchers", { value: [{ code: "AMATEST1", password: null, packageName: "Ama Daily", status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 86400000 }, { code: "ORPHAN01", password: null, packageName: "10101010", status: "Available" }] }, amaCookie);
  const orphanCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  // Leftover users the removal list never knew about are swept: HotspotPro users whose voucher is not
  // valid on the site, when not online. Owner-made users (no HotspotPro comment) are left alone.
  check("the router sweeps HotspotPro users that are not valid vouchers", ctlAText.includes(':local hpValid ') && ctlAText.includes('[/ip hotspot user find where comment="HotspotPro"]') && ctlAText.includes("[:len [/ip hotspot active find where user=$n]] = 0") && ctlAText.includes("/ip hotspot user remove $u"), "no user sweep in the check-in");
  check("a voucher change on the site sweeps the router at the next check-in (no 1-minute wait)", orphanCtl.includes(":local hpValid "), "no sweep after a voucher change");
  check("vouchers of a removed package are not put on the router", !orphanCtl.includes('user add name="ORPHAN01"') && !orphanCtl.includes('[find where name="ORPHAN01"]]] = 0) do={ /ip hotspot user add'), "ORPHAN01 pushed");
  // Leftover profiles: the deleted package's name, and (older versions) one named after the voucher code.
  check("…and the leftover profiles of that package are cleaned up", /:local hpKnown \{[^}]*"P10101010"/.test(orphanCtl) && /:local hpKnown \{[^}]*"ORPHAN01"/.test(orphanCtl), (orphanCtl.match(/:local hpKnown[^;]*/) || ["no hpKnown"])[0]);
  const orphanV = await send("POST", "/api/portal/voucher", { username: "ORPHAN01", password: "ORPHAN01" }, "", { "x-hsp-rt": "tok-ama-12345678" });
  const orphanBody = await json(orphanV);
  check("…and the portal refuses it with a clear message", orphanV.status === 403 && orphanBody.code === "package_removed", JSON.stringify(orphanBody));
  // No internet at the router: phones can't resolve their connectivity test, so the portal never opens.
  // The check-in then answers every name with the hotspot address (only when ping AND an IP fetch both
  // fail), and removes that as soon as the internet is back.
  check("with no internet the portal still opens (router answers DNS itself)", fastCtl.includes("HotspotPro offline") && fastCtl.includes("regexp=") && fastCtl.includes("ping 8.8.8.8 count=2") && fastCtl.includes("1.1.1.1/cdn-cgi/trace") && fastCtl.includes("/ip dns static remove [find where comment=") && /hpCtlVer != "v\d+\.[0-9a-z]+@/.test(fastCtl), "offline DNS missing from the check-in");
  check("the fast ping always reports, and only waits to START a check-in", fastCtl.includes('[:pick \\$r 0 1] = \\"1\\" && [:len [/system script job find where script=hotspotpro-control]] = 0') && !fastCtl.includes('on-event=":if ([:len [/system script job find'), "ping still skips while a check-in runs");
  await send("PUT", "/api/state/deletedPackages", { value: [] }, amaCookie);
  await send("PUT", "/api/state/packages", { value: [{ id: "p1", name: "Ama Daily", downloadMbps: 5, uploadMbps: 5, durationValue: 1, durationUnit: "Days", price: 3, status: "Active", validity: "1 day" }] }, amaCookie);
  await send("PUT", "/api/state/vouchers", { value: [{ code: "AMATEST1", password: null, packageName: "Ama Daily", status: "Used", activatedAtMs: Date.now() - 1000, expiresAtMs: Date.now() + 86400000 }] }, amaCookie);
  check("DHCP pool is capped so a small router can create it", scriptA.includes("ranges=10.10.0.2-10.10.3.254"));
  check("script checks the ISP port and internet at the end", scriptA.includes('&wan=') && scriptA.includes("/ping 8.8.8.8"));
  await fetch(base + "/api/provision/tok-ama-12345678/done?failed=0&wan=down");
  check("a dead ISP port is reported on the router", /ISP port/.test(JSON.stringify((await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.routers?.value?.[0]?.lastError)));

  // ---- advanced commands from the site (remote, picked up by the router's 30-second call) ----
  let jr = await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", script: "/system identity set name=advanced-test" }, amaCookie);
  const job = (await json(jr)).job;
  check("owner can queue a router command", jr.status === 200 && !!job?.id);
  check("signed-out cannot queue one", (await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", script: "x" })).status === 401);
  const ctl1 = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("router's next call includes the command", ctl1.includes(`/job/${job.id}`));
  const ctl2 = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("the command is sent only once", !ctl2.includes(`/job/${job.id}`));
  const jobText = await (await fetch(base + `/api/provision/tok-ama-12345678/job/${job.id}`)).text();
  check("router can download the command", jobText.includes("advanced-test"));
  check("another business's router cannot read it", (await fetch(base + `/api/provision/tok-kofi-1234567/job/${job.id}`)).status === 404);
  check("the same command is never handed out to run twice", (await fetch(base + `/api/provision/tok-ama-12345678/job/${job.id}`)).status === 404);
  await fetch(base + `/api/provision/tok-ama-12345678/job/${job.id}/result?ok=1`);
  const list2 = await json(await send("GET", "/api/routers/jobs?ip=10.0.0.1", undefined, amaCookie));
  check("result is recorded", list2.jobs?.[0]?.status === "ok" && list2.live === true);
  const action = await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "full-provision" }, amaCookie);
  const actionJob = (await json(action)).job;
  check("full provision is sent to the router", action.status === 200 && actionJob?.script?.includes("hotspotpro-action:full-provision") && actionJob.script.includes("/api/provision/tok-ama-12345678") && actionJob.script.includes("/import file-name=$hpFile") && !actionJob.script.includes(":execute script={/import"), actionJob?.script?.slice(0, 400));
  if (actionJob?.id) await fetch(base + `/api/provision/tok-ama-12345678/job/${actionJob.id}/result?ok=1`);
  const after = await json(await send("GET", "/api/state", undefined, amaCookie));
  const amaRouter = after.docs?.routers?.value?.find((r) => r.ip === "10.0.0.1");
  check("a finished full provision is recorded on the router", amaRouter?.snmpConfigured === true && amaRouter?.walledGardenConfigured === true && amaRouter?.provisioningStatus === "Provisioned");
  // A full voucher re-sync forgets what was sent, so it must end with the sweep, or users of deleted
  // vouchers stay on the router.
  const syncJob = (await json(await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "sync-vouchers" }, amaCookie))).job;
  check("the sync-vouchers job also clears users of deleted vouchers", !!syncJob?.script?.includes(":local hpValid ") && syncJob.script.includes("/ip hotspot user remove $u"), syncJob?.script?.slice(0, 200));
  const remoteJob = await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "remote-winbox" }, amaCookie);
  const remoteBody = (await json(remoteJob)).job;
  check("remote WinBox action is queued for the router", remoteJob.status === 200 && remoteBody?.script?.includes("hotspotpro-action:remote-winbox") && remoteBody.script.includes("back-to-home-vpn=enabled"), remoteBody?.script?.slice(0, 300));
  const refreshJob = await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "winbox" }, amaCookie);
  const refreshBody = (await json(refreshJob)).job;
  check("Regenerate WinBox keeps remote access when it is on", refreshJob.status === 200 && refreshBody?.script?.includes("back-to-home-vpn=enabled") && refreshBody.script.includes("0.0.0.0/0"), refreshBody?.script?.slice(0, 300));
  const wanJob = await send("POST", "/api/routers/jobs", {
    ip: "10.0.0.1",
    action: "multiwan",
    multiWanMode: "Failover",
    ispLinks: [
      { id: "1", label: "Primary", interface: "ether1", connectionType: "DHCP", gateway: "", dnsServers: "8.8.8.8", healthCheckIp: "8.8.8.8", allowRemovalFromBridge: true },
      { id: "2", label: "Backup", interface: "ether2", connectionType: "Static", gateway: "10.20.0.1", dnsServers: "1.1.1.1", healthCheckIp: "1.1.1.1", allowRemovalFromBridge: true },
    ],
  }, amaCookie);
  const wanBody = (await json(wanJob)).job;
  check("Multi-WAN action saves links and queues apply", wanJob.status === 200 && wanBody?.script?.includes("hotspotpro-action:multiwan") && wanBody.script.includes("ether2") && wanBody.script.includes("10.20.0.1"), wanBody?.script?.slice(0, 400));
  const wanSaved = (await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.routers?.value?.find((r) => r.ip === "10.0.0.1");
  check("Multi-WAN Submit is stored on the router row", wanSaved?.multiWanMode === "Failover" && wanSaved?.ispLinks?.length === 2, JSON.stringify(wanSaved?.multiWanMode));
  await send("PUT", "/api/state/captivePortalConfigs", { value: { "10.0.0.1": { ssid: "AmaCafeWiFi" } } }, amaCookie);
  const wifiJob = await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "wifi" }, amaCookie);
  const wifiBody = (await json(wifiJob)).job;
  check("WiFi action applies the site SSID on the router", wifiJob.status === 200 && wifiBody?.script?.includes("AmaCafeWiFi") && wifiBody.script.includes("hotspotpro-bridge") && wifiBody.script.includes("datapath.bridge=hotspotpro-bridge"), wifiBody?.script?.slice(0, 400));
  check("check-in keeps WiFi on the hotspot so captive portal opens", cloudCtl.includes("datapath.bridge=hotspotpro-bridge") && cloudCtl.includes("HotspotPro DNS") && cloudCtl.includes("html-directory=$hpDir") && cloudCtl.includes("/interface wifiwave2"), "wifi + wifiwave2 + dns + html-directory");
  const vouchersJob = await send("POST", "/api/routers/jobs", { ip: "10.0.0.1", action: "sync-vouchers" }, amaCookie);
  const vouchersBody = (await json(vouchersJob)).job;
  check("sync-vouchers action pushes hotspot users", vouchersJob.status === 200 && vouchersBody?.script?.includes("hotspotpro-action:sync-vouchers") && vouchersBody.script.includes("/ip hotspot user"), vouchersBody?.script?.slice(0, 300));
  const apply = await send("POST", "/api/portal/agent-apply", {
    name: "Portal Applicant",
    email: "portal-agent@example.com",
    username: "portalagent",
    phone: "0244123456",
    whatsapp: "0244123456",
    location: "Accra",
    password: "secret12",
    routerIp: "10.0.0.1",
  }, "", { "x-hsp-rt": "tok-ama-12345678" });
  const applyBody = await json(apply);
  check("captive portal agent application is saved for the business", apply.status === 200 && applyBody.ok === true && applyBody.status === "Pending", JSON.stringify(applyBody));
  const agentsAfter = (await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.agents?.value ?? [];
  check("admin sees the portal agent application", agentsAfter.some((a) => a.email === "portal-agent@example.com" && a.status === "Pending" && a.appliedViaPortal === true), JSON.stringify(agentsAfter.map((a) => a.email)));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningStatus: "Provisioned", provisioningToken: "tok-quiet-offline1", health: "ok", lastSeen: "Just now" }] }, amaCookie);
  const quietCtl = await json(await send("GET", "/api/routers/control?ip=10.0.0.1", undefined, amaCookie));
  check("a provisioned router with no check-in is reported as lost signal", quietCtl.lostSignal === true && quietCtl.hasToken === true, JSON.stringify(quietCtl));
  const quietRow = (await json(await send("GET", "/api/state", undefined, amaCookie))).docs?.routers?.value?.find((r) => r.ip === "10.0.0.1");
  check("router status flips to Offline when the system has no contact", quietRow?.status === "Offline" && quietRow?.health === "offline", JSON.stringify(quietRow));
  // Restore Ama's live token for the rest of the suite.
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.0.0.1", name: "Ama Router", status: "Online", provisioningToken: "tok-ama-12345678", provisioningStatus: "Provisioned" }] }, amaCookie);
  await fetch(base + "/api/provision/tok-ama-12345678/control");

  // ---- super admin powers; others are kept out ----
  check("a business cannot open the super admin area", (await send("GET", "/api/super/overview", undefined, amaCookie)).status === 403);
  check("signed-out cannot either", (await fetch(base + "/api/super/tenants")).status === 403);
  const overview = await json(await send("GET", "/api/super/overview", undefined, superCookie));
  check("overview counts the businesses", overview.totals?.businesses === 3 && overview.totals.routers === 2, JSON.stringify(overview.totals));
  // Subscriptions: HotspotPro is free until the super admin switches charging on; switch it on to test the rules.
  check("super admin can switch charging businesses on", (await send("POST", "/api/super/site", { action: "charging", on: true }, superCookie)).status === 200);
  const list = await json(await send("GET", "/api/super/tenants", undefined, superCookie));
  const ama = list.tenants?.find((t) => t.owner?.email === "ama@example.com");
  check("tenant list has owners and numbers", list.tenants?.length === 3 && ama?.stats?.routers === 1, JSON.stringify(list.tenants?.map((t) => t.name)));
  check("tenant list shows each subscription (trial, days left)", ama?.subscription?.mode === "trial" && ama.subscription.daysLeft >= 89 && Array.isArray(ama.help), JSON.stringify(ama?.subscription));
  check("tenant list never sends saved cards or referral ledgers", list.tenants.every((t) => !("referralEarnings" in t)) && !JSON.stringify(list).includes("authorization"));
  const detail = await json(await send("GET", `/api/super/tenants/${ama.id}`, undefined, superCookie));
  check("tenant detail shows routers and saved data", detail.routers?.[0]?.name === "Ama Router" && detail.data?.some((d) => d.key === "routers"), JSON.stringify(detail.routers));
  const people = await json(await send("GET", "/api/super/people", undefined, superCookie));
  check("people list covers all owners", people.people?.filter((p) => p.kind === "owner").length === 2);
  // Simple sign-up: full name + phone (email optional); sign in with the phone.
  const phoneReg = await send("POST", "/api/auth/register", { name: "Efua Mensah", phone: "0207771234", email: "efua.signup@wifi.test", businessName: "Efua <b>WiFi</b>", showNameOnVouchers: false, password: "Phone-Pass-1" });
  const phoneCookie = cookieOf(phoneReg);
  const signupBrand = (await json(await send("GET", "/api/state/branding", undefined, phoneCookie)))?.value ?? {};
  check("the company name from sign-up is the business name, off the vouchers when unticked", signupBrand.businessName === "Efua bWiFi/b" && signupBrand.showNameOnVouchers === false, JSON.stringify(signupBrand));
  check("an owner signs up with phone, email, name and password", phoneReg.status === 200 && phoneCookie.length > 0, String(phoneReg.status));
  check("the same phone cannot open a second account", (await send("POST", "/api/auth/register", { name: "Someone Else", phone: "+233 20 777 1234", email: "someone.else@wifi.test", password: "Phone-Pass-2" })).status === 409);
  check("an owner signs in with the phone number", (await send("POST", "/api/auth/login", { email: "020 777 1234", password: "Phone-Pass-1" })).status === 200);
  check("a phone-only session is recognised as signed in", (await json(await send("GET", "/api/auth/me", undefined, phoneCookie))).authenticated === true);
  check("sign-up needs an email", (await send("POST", "/api/auth/register", { name: "No Email", phone: "0207779999", password: "Phone-Pass-3" })).status === 400);
  // Business profile: asked before the first router; saves name, country (region) and town.
  const prof0 = await json(await send("GET", "/api/business/profile", undefined, phoneCookie));
  check("a new business has to complete its profile first", prof0.completedAt === null);
  check("the profile needs a business name, country and town", (await send("PUT", "/api/business/profile", { businessName: "Efua WiFi", country: "Atlantis", location: "Cape Coast" }, phoneCookie)).status === 400);
  const prof1 = await json(await send("PUT", "/api/business/profile", { businessName: "Efua WiFi", country: "Ghana", location: "Cape Coast", email: "efua@wifi.test" }, phoneCookie));
  check("completing the profile saves it", typeof prof1.completedAt === "string" && prof1.businessName === "Efua WiFi" && prof1.email === "efua@wifi.test", JSON.stringify(prof1));
  check("the email added in the profile also signs in", (await send("POST", "/api/auth/login", { email: "efua@wifi.test", password: "Phone-Pass-1" })).status === 200);
  // Profile settings → Emails: up to three, the first is the primary, any of them signs in.
  const em0 = await json(await send("GET", "/api/auth/emails", undefined, phoneCookie));
  check("the owner sees their sign-in emails", Array.isArray(em0.emails) && em0.emails[0] === "efua@wifi.test" && em0.hasPassword === true, JSON.stringify(em0));
  check("changing emails needs the password", (await send("PUT", "/api/auth/emails", { emails: ["efua@wifi.test", "efua2@wifi.test"], currentPassword: "wrong-pass" }, phoneCookie)).status === 403);
  check("no more than three emails", (await send("PUT", "/api/auth/emails", { emails: ["a1@wifi.test", "a2@wifi.test", "a3@wifi.test", "a4@wifi.test"], currentPassword: "Phone-Pass-1" }, phoneCookie)).status === 400);
  check("another account's email is refused", (await send("PUT", "/api/auth/emails", { emails: ["efua@wifi.test", "ama@example.com"], currentPassword: "Phone-Pass-1" }, phoneCookie)).status === 409);
  const em1 = await send("PUT", "/api/auth/emails", { emails: ["efua@wifi.test", "efua2@wifi.test", "efua3@wifi.test"], currentPassword: "Phone-Pass-1" }, phoneCookie);
  check("the owner saves three emails", em1.status === 200, String(em1.status));
  check("a second email signs in", (await send("POST", "/api/auth/login", { email: "EFUA2@wifi.test", password: "Phone-Pass-1" })).status === 200);
  check("a third email signs in", (await send("POST", "/api/auth/login", { email: "efua3@wifi.test", password: "Phone-Pass-1" })).status === 200);
  check("the phone still signs in", (await send("POST", "/api/auth/login", { email: "0207771234", password: "Phone-Pass-1" })).status === 200);
  await send("PUT", "/api/auth/emails", { emails: ["efua@wifi.test"], currentPassword: "Phone-Pass-1" }, phoneCookie);
  check("a removed email no longer signs in", (await send("POST", "/api/auth/login", { email: "efua2@wifi.test", password: "Phone-Pass-1" })).status === 401);
  const pays = (body) => send("POST", "/api/super/connections", body, superCookie);
  check("the flat fee cannot be switched on without a price", (await pays({ action: "pricing", flatOn: true })).status === 400);
  check("a business cannot be moved to the flat fee while it is off", (await send("PATCH", `/api/super/tenants/${ama.id}`, { billPlan: "flat" }, superCookie)).status === 400);
  await pays({ action: "price", monthly: 30 });
  await pays({ action: "pricing", flatOn: true });
  const nothingOwed = await json(await send("POST", `/api/super/tenants/${ama.id}/access`, { untilMs: Date.now() - 10 * 86400000 }, superCookie));
  check("on the share of sales, a business that sold nothing is not locked", nothingOwed.locked === false, JSON.stringify(nothingOwed));
  check("the super admin moves a business to the flat fee", (await json(await send("PATCH", `/api/super/tenants/${ama.id}`, { billPlan: "flat" }, superCookie))).tenant?.pay?.plan === "flat");
  const ended = await json(await send("POST", `/api/super/tenants/${ama.id}/access`, { untilMs: Date.now() - 10 * 86400000 }, superCookie)); // well past the end
  check("ending online access locks that business", ended.locked === true, JSON.stringify(ended));
  const lockedCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("the router is told to lock its captive portal", lockedCtl.includes("HotspotPro access: locked") && lockedCtl.includes("locked.html") && !lockedCtl.includes('name="AMATEST1"'));
  const justEnded = await json(await send("POST", `/api/super/tenants/${ama.id}/access`, { untilMs: Date.now() - 60000 }, superCookie));
  check("after the days run out there are 7 more days to renew", justEnded.locked === false && justEnded.mode === "grace", JSON.stringify(justEnded));
  const graceInfo = await json(await send("GET", "/api/access", undefined, amaCookie));
  check("the owner sees how many renewal days are left", graceInfo.graceDaysLeft === 7, JSON.stringify(graceInfo));
  const graceOver = await json(await send("POST", `/api/super/tenants/${ama.id}/access`, { untilMs: Date.now() - 7 * 86400000 - 60000 }, superCookie));
  check("when the 7 days are over the portal is deactivated", graceOver.locked === true, JSON.stringify(graceOver));
  const deadCfg = await json(await fetch(base + "/api/portal/config?rt=tok-ama-12345678"));
  check("the web portal tells customers the service is deactivated", deadCfg.deactivated === true);
  const deadBuy = await send("POST", "/api/portal/purchase", { packageId: "p1", phone: "0244111222" }, "", { "x-hsp-rt": "tok-ama-12345678" });
  check("nothing can be bought on a deactivated portal", deadBuy.status === 403 && (await json(deadBuy)).deactivated === true, String(deadBuy.status));
  const lockedPageHtml = await (await fetch(base + "/api/provision/tok-ama-12345678/locked.html")).text();
  check("the router's locked page says the network is unavailable and to contact the administrator", lockedPageHtml.includes("Network unavailable") && lockedPageHtml.includes("contact the network administrator"));
  const amaAccess = await json(await send("GET", "/api/access", undefined, amaCookie));
  check("the owner sees the subscription has run out", amaAccess.locked === true && amaAccess.daysLeft === 0 && !!amaAccess.memberSince, JSON.stringify(amaAccess));
  const selfRenew = await send("POST", "/api/access", { months: 1 }, amaCookie);
  check("an owner cannot add months without paying", selfRenew.status === 402 && (await json(selfRenew)).paystack === false, String(selfRenew.status));
  const amaView = `${superCookie}; ${cookieOf(await send("POST", "/api/super/view", { tenantId: ama.id }, superCookie))}`;
  const renewed = await json(await send("POST", "/api/access", { months: 1 }, amaView));
  check("renewing online access opens it again", renewed.locked === false && renewed.mode === "paid", JSON.stringify(renewed));
  const openedCtl = await (await fetch(base + "/api/provision/tok-ama-12345678/control")).text();
  check("the router is told the portal is open", openedCtl.includes("HotspotPro access: open"));
  // Back to free (as it is now), and then nothing locks for not paying.
  await send("POST", "/api/super/site", { action: "charging", on: false }, superCookie);
  await pays({ action: "pricing", flatOn: false });
  check("with charging off, every business is free", (await json(await send("GET", "/api/access", undefined, amaCookie))).mode === "free");

  // View as: the normal dashboard API then shows that business, with full access
  r = await send("POST", "/api/super/view", { tenantId: ama.id }, superCookie);
  const viewCookie = `${superCookie}; ${cookieOf(r)}`;
  const viewed = await json(await send("GET", "/api/state", undefined, viewCookie));
  check("'View as' shows Ama's data to the super admin", viewed.docs?.routers?.value?.[0]?.name === "Ama Router");
  check("'View as' can change that business's data", (await send("PUT", "/api/state/routers", { value: [...routerA, { ip: "10.0.0.9", name: "Added by super", status: "Online" }] }, viewCookie)).status === 200);
  const amaAfter = await json(await send("GET", "/api/state", undefined, amaCookie));
  check("…and Ama sees that change", amaAfter.docs?.routers?.value?.length === 2);
  const viewingMe = await json(await send("GET", "/api/auth/me", undefined, viewCookie));
  check("me reports who is being viewed", viewingMe.viewing?.name === "Ama Net", JSON.stringify(viewingMe.viewing));
  check("a normal business cannot fake a 'view as' cookie", (await json(await send("GET", "/api/state", undefined, `${amaCookie}; hotspotpro_view=${/* kofi's id */ list.tenants.find((t) => t.name === "Kofi WiFi").id}`))).docs?.routers?.value?.[0]?.name === "Ama Router");

  // Each tab names its own business (a header), so opening one never changes another tab
  {
    const kofi = list.tenants.find((t) => t.name === "Kofi WiFi").id;
    const as = (cookie, id) => ({ headers: { cookie, "x-hsp-view": id } });
    const stateOf = async (o, q = "") => json(await fetch(`${base}/api/state${q}`, o));
    const nameOf = async (o, q = "") => (await json(await fetch(`${base}/api/auth/me${q}`, o))).viewing?.name;
    const opened = await send("POST", "/api/super/view", { tenantId: ama.id, tab: true }, superCookie);
    check("opening a business in its own tab sets nothing for the other tabs", opened.status === 200 && !/hotspotpro_view=[^;]/.test(opened.headers.get("set-cookie") ?? ""));
    check("two tabs hold two businesses at once", (await nameOf(as(superCookie, ama.id))) === "Ama Net" && (await nameOf(as(superCookie, kofi))) === "Kofi WiFi");
    check("…and super admin's own tab stays their own", (await nameOf({ headers: { cookie: superCookie } })) === undefined);
    check("the tab wins over an older whole-browser choice", (await nameOf(as(viewCookie, kofi))) === "Kofi WiFi");
    check("a picture can name the business in its address", (await nameOf({ headers: { cookie: superCookie } }, `?as=${ama.id}`)) === "Ama Net");
    const ownState = await stateOf({ headers: { cookie: amaCookie } });
    check("a normal business cannot name another one", (await stateOf(as(amaCookie, kofi))).scope === ownState.scope && (await stateOf({ headers: { cookie: amaCookie } }, `?as=${kofi}`)).scope === ownState.scope);
  }

  // suspend / reactivate
  r = await send("PATCH", `/api/super/tenants/${ama.id}`, { status: "suspended", reason: "unpaid" }, superCookie);
  check("super admin suspends a business", r.status === 200);
  check("suspended business is locked out of its data", (await send("GET", "/api/state", undefined, amaCookie)).status === 403);
  const blockedLogin = await send("POST", "/api/auth/login", { email: "ama@example.com", password: "ama-password-1" });
  check("suspended business cannot sign in", blockedLogin.status === 403);
  check("super admin can still look inside it", (await send("GET", "/api/state", undefined, viewCookie)).status === 200);
  check("its customer portal is closed too", (await fetch(base + "/api/portal/config?rt=tok-ama-12345678")).status === 403);
  check("a suspended business's routers keep getting their instructions", (await fetch(base + "/api/provision/tok-ama-12345678/control")).status === 200);
  await send("PATCH", `/api/super/tenants/${ama.id}`, { status: "active" }, superCookie);
  check("reactivated business works again", (await send("GET", "/api/state", undefined, amaCookie)).status === 200);

  // temp password
  const reset = await json(await send("POST", `/api/super/tenants/${ama.id}/reset-password`, {}, superCookie));
  check("super admin can set a temporary password", typeof reset.temporaryPassword === "string" && reset.email === "ama@example.com");
  check("a new password signs the owner out", (await send("GET", "/api/auth/me", undefined, amaCookie)).status === 401);
  amaCookie = cookieOf(await send("POST", "/api/auth/login", { email: "ama@example.com", password: reset.temporaryPassword }));
  check("the old password stops working, the new one works", (await send("POST", "/api/auth/login", { email: "ama@example.com", password: "ama-password-1" })).status === 401
    && (await send("POST", "/api/auth/login", { email: "ama@example.com", password: reset.temporaryPassword })).status === 200);

  // sign-up switch
  const setting = await json(await send("PATCH", "/api/super/settings", { signupOpen: false }, superCookie));
  check("super admin can close public sign-up", setting.settings?.signupOpen === false);
  check("sign-up is then refused", (await send("POST", "/api/auth/register", { name: "Late Comer", email: "late@example.com", password: "late-password-1" })).status === 403);
  await send("PATCH", "/api/super/settings", { signupOpen: true }, superCookie);

  // ---- installers: any owner account builds a client's business, hands it over, helps only when allowed ----
  r = await send("POST", "/api/auth/register", { name: "Kwame Installer", phone: "0249990001", email: "kwame.installer@wifi.test", password: "Install-Pass-1", accountType: "installer" });
  const instCookie = cookieOf(r);
  check("there is one kind of sign-up (an owner account, whatever is asked)", r.status === 200 && (await json(r)).role !== "installer", String(r.status));
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.8.0.1", name: "Kwame Own Router", status: "Online" }] }, instCookie);
  const kwameRouter = async (cookie) => (await json(await send("GET", "/api/state", undefined, cookie))).docs?.routers?.value?.[0]?.name;
  check("the installer keeps their own business", (await kwameRouter(instCookie)) === "Kwame Own Router");
  check("agents cannot use installer routes", (await send("GET", "/api/installer/clients", undefined, agentCookie)).status === 401);
  check("nobody signed out can use installer routes", (await send("GET", "/api/installer/clients")).status === 401);
  check("Client Sites is for approved installers only", (await send("GET", "/api/installer/clients", undefined, instCookie)).status === 403 && (await send("POST", "/api/installer/clients", { clientName: "Abena Client", businessName: "Abena Net", clientPhone: "0551112233" }, instCookie)).status === 403);
  await send("POST", "/api/installers/apply", { name: "Kwame Installer", phone: "0249990001", region: "Accra, Ghana", brands: ["MikroTik"] }, instCookie);
  const kwameApp = (await json(await send("GET", "/api/super/installer-apps", undefined, superCookie))).applications?.find((a) => a.name === "Kwame Installer");
  check("applying alone does not open it", !!kwameApp && (await send("GET", "/api/installer/clients", undefined, instCookie)).status === 403);
  await send("POST", "/api/super/installer-apps", { action: "approve", id: kwameApp?.id }, superCookie);
  check("once approved it opens", (await send("GET", "/api/installer/clients", undefined, instCookie)).status === 200 && (await json(await send("GET", "/api/auth/me", undefined, instCookie))).installs === true);
  check("a client needs a phone", (await send("POST", "/api/installer/clients", { clientName: "Abena Client", businessName: "Abena Net" }, instCookie)).status === 400);
  check("a client's phone cannot already have an account", (await send("POST", "/api/installer/clients", { clientName: "Abena Client", businessName: "Abena Net", clientPhone: "0207771234" }, instCookie)).status === 409);
  r = await send("POST", "/api/installer/clients", { clientName: "Abena Client", businessName: "Abena Net", clientPhone: "0551112233" }, instCookie);
  const client = (await json(r)).client;
  check("an installer starts a client's business", r.status === 200 && client?.handover === "setup" && client?.clientSignedIn === false, JSON.stringify(client));
  check("the client cannot sign in before handover", (await send("POST", "/api/auth/login", { email: "0551112233", password: "anything-at-all" })).status === 401);
  r = await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie);
  const inCookie = `${instCookie}; ${cookieOf(r)}`;
  check("while setting up, the installer opens the dashboard", r.status === 200 && (await json(r)).mode === "edit");
  check("…and builds it (saves routers)", (await send("PUT", "/api/state/routers", { value: [{ ip: "10.9.0.1", name: "Abena Router", status: "Online" }] }, inCookie)).status === 200);
  const inMe = await json(await send("GET", "/api/auth/me", undefined, inCookie));
  check("me says the installer is inside the client's business", inMe.installerView?.name === "Abena Net" && inMe.installerView?.setup === true && inMe.installer?.home === "/dashboards", JSON.stringify(inMe));
  check("installers never change payment settings", (await send("PUT", "/api/state/paymentSettings", { value: {} }, inCookie)).status === 403);
  check("nor where any router's money goes, payouts or the agents' share", (await Promise.all(["paymentAccounts", "agentPayoutSchedule", "commissionSettings", "rolePermissions"].map((k) => send("PUT", `/api/state/${k}`, { value: {} }, inCookie)))).every((x) => x.status === 403) && (await send("POST", "/api/payouts", { agentId: "a", amount: 5, phone: "0240000000" }, inCookie)).status === 403 && (await send("POST", "/api/agents/wallet", { agentId: "a", amount: 5 }, inCookie)).status === 403);
  await send("PUT", "/api/business/profile", { businessName: "Abena Net", country: "Ghana", location: "Accra", email: "stolen@wifi.test", phone: "0249990001", name: "Kwame" }, inCookie);
  const abenaAfter = await json(await send("GET", "/api/business/profile", undefined, inCookie));
  check("installers never change how the owner signs in", abenaAfter.location === "Accra" && abenaAfter.email === "" && abenaAfter.phone.endsWith("551112233") && abenaAfter.name === "Abena Client", JSON.stringify(abenaAfter));
  check("installers never wipe a client's data", (await send("DELETE", "/api/state", undefined, inCookie)).status === 403);
  check("installers never touch the help-access switch", (await send("PUT", "/api/business/installer-support", { mode: "edit", hours: null }, inCookie)).status === 403);
  check("installers never change the owner's password", (await send("POST", "/api/auth/password", { current: "x", password: "y-y-y-y-y-y" }, inCookie)).status === 403);
  check("another installer's client cannot be opened", (await send("POST", `/api/installer/clients/${ama.id}/open`, {}, instCookie)).status === 404);
  check("a faked view cookie for another business only shows their own", (await kwameRouter(`${instCookie}; hotspotpro_view=${ama.id}`)) === "Kwame Own Router");
  check("asking for help access is not needed during setup", (await send("POST", `/api/installer/clients/${client.id}/request`, {}, instCookie)).status === 409);
  // The super admin's own client sites: they work there as the installer, and go back to My Client Sites
  r = await send("POST", "/api/installer/clients", { clientName: "Esi Client", businessName: "Esi Net", clientPhone: "0551114455" }, superCookie);
  const superClient = (await json(r)).client;
  r = await send("POST", `/api/installer/clients/${superClient?.id}/open`, {}, superCookie);
  const superIn = `${superCookie}; ${cookieOf(r)}`;
  const superInMe = await json(await send("GET", "/api/auth/me", undefined, superIn));
  check("the super admin inside their own client site is its installer, not 'View as'", superInMe.installerView?.name === "Esi Net" && !superInMe.viewing && superInMe.installer?.home === "/dashboards", JSON.stringify(superInMe));
  check("…and works on that business", (await send("PUT", "/api/state/routers", { value: [{ ip: "10.9.0.7", name: "Esi Router", status: "Online" }] }, superIn)).status === 200 && (await json(await send("GET", "/api/state", undefined, superIn))).docs?.routers?.value?.[0]?.name === "Esi Router");
  await send("DELETE", "/api/installer/view", undefined, superIn);
  // Handed over: the super admin still opens it, with full access and without asking the client.
  await send("POST", `/api/installer/clients/${superClient?.id}/dispatch`, {}, superCookie);
  const superAs = `${superCookie}; ${cookieOf(await send("POST", "/api/super/view", { tenantId: superClient?.id }, superCookie))}`;
  const asMe = await json(await send("GET", "/api/auth/me", undefined, superAs)), asPut = async (key, value) => (await send("PUT", `/api/state/${key}`, { value }, superAs)).status;
  check("the super admin has full access to a client they handed over themselves", asMe.viewing?.name === "Esi Net" && !asMe.installerView && (await asPut("captivePortalConfigs", {})) === 200 && (await asPut("paymentSettings", {})) === 200 && (await asPut("businessLocations", [])) === 200
    && (await json(await send("GET", "/api/state", undefined, superAs))).docs?.routers?.value?.[0]?.name === "Esi Router");
  const clientLog = await json(await send("GET", "/api/super/activity?view=all&clients=1&limit=500", undefined, superCookie));
  check("client activity shows only businesses installers built", clientLog.total > 0 && clientLog.entries.every((e) => clientLog.businesses.some((b) => b.id === e.tenantId)) && clientLog.businesses.some((b) => b.id === superClient?.id) && !clientLog.businesses.some((b) => b.id === ama.id));
  // Handover
  r = await send("POST", `/api/installer/clients/${client.id}/dispatch`, {}, inCookie);
  const handed = await json(r);
  check("the installer hands the business over; the link to choose a password stays the owner's", r.status === 200 && handed.client?.handover === "done" && handed.sent === false && !JSON.stringify(handed).includes("set-password"), JSON.stringify(handed));
  // The default sign-in the installer passes on, until the client changes it
  const loginUrl = `/api/installer/clients/${client.id}/login`;
  const given = await json(await send("GET", loginUrl, undefined, instCookie));
  check("the installer gets a link, username and default password", /\/login$/.test(given.link) && given.phone.endsWith("551112233") && given.password.length >= 12, JSON.stringify({ ...given, password: given.password?.length }));
  check("…the same each time, and nobody else does", (await json(await send("GET", loginUrl, undefined, instCookie))).password === given.password && (await send("GET", loginUrl, undefined, amaCookie)).status >= 401 && (await send("GET", loginUrl)).status === 401);
  check("a default password that is too short or an email in use is refused", (await send("PUT", loginUrl, { password: "short" }, instCookie)).status === 400 && (await send("PUT", loginUrl, { email: "kwame.installer@wifi.test" }, instCookie)).status === 409);
  const typed = await json(await send("PUT", loginUrl, { email: "abena.first@wifi.test", password: "Welcome-Abena" }, instCookie));
  check("the installer can type the email and default password", typed.password === "Welcome-Abena" && typed.email === "abena.first@wifi.test");
  check("the old default password stops", (await send("POST", "/api/auth/login", { email: "0551112233", password: given.password })).status === 401);
  const firstIn = cookieOf(await send("POST", "/api/auth/login", { email: "abena.first@wifi.test", password: "Welcome-Abena" }));
  const firstMe = await json(await send("GET", "/api/auth/me", undefined, firstIn));
  check("the default details sign in, by email or phone", firstMe.managed === true && !!firstMe.defaultLogin && (await send("POST", "/api/auth/login", { email: "0551112233", password: "Welcome-Abena" })).status === 200);
  check("money, staff and sign-in emails wait until the password is changed", (await Promise.all([
    ...["paymentSettings", "paymentAccounts", "systemUsers", "agentPayoutSchedule"].map((k) => send("PUT", `/api/state/${k}`, { value: {} }, firstIn)),
    send("POST", "/api/payouts", { agentId: "a", amount: 5, phone: "0240000000" }, firstIn), send("PUT", "/api/auth/emails", { emails: ["x@x.test"], currentPassword: "Welcome-Abena" }, firstIn),
  ])).every((x) => x.status === 403));
  check("the rest of the business works", (await send("PUT", "/api/state/packages", { value: [{ name: "Day", price: "5" }] }, firstIn)).status === 200);
  check("the default password cannot be chosen again", (await send("POST", "/api/auth/password", { newPassword: "Welcome-Abena", email: "" }, firstIn)).status === 400);
  // Another client changes theirs in the dashboard, with access open: the installer is out of everything.
  const c2 = (await json(await send("POST", "/api/installer/clients", { clientName: "Yaa Client", businessName: "Yaa Net", clientPhone: "0551116677", clientEmail: "yaa.first@wifi.test" }, instCookie))).client;
  const url2 = `/api/installer/clients/${c2.id}`;
  check("no sign-in details before handing over", (await send("GET", `${url2}/login`, undefined, instCookie)).status === 409);
  await send("POST", `${url2}/dispatch`, {}, instCookie);
  const pass2 = (await json(await send("GET", `${url2}/login`, undefined, instCookie))).password;
  const asInstaller = cookieOf(await send("POST", "/api/auth/login", { email: "0551116677", password: pass2 }));
  check("asking for access still works on the default password", (await send("POST", `${url2}/request`, {}, instCookie)).status === 200 && (await send("PUT", "/api/business/installer-support", { mode: "edit" }, asInstaller)).status < 500);
  await new Promise((done) => setTimeout(done, 1100));
  const yaaIn = cookieOf(await send("POST", "/api/auth/login", { email: "0551116677", password: pass2 }));
  await new Promise((done) => setTimeout(done, 1100));
  // Nothing is sold while the installer still knows the password.
  const sells = async (who) => [(await send("PUT", "/api/state/voucherPresets", { value: [] }, who)).status, (await send("PUT", "/api/state/agentCollections", { value: [] }, who)).status];
  check("no vouchers or agents on the default password", (await sells(yaaIn)).every((s) => s === 403) && (await send("POST", "/api/vouchers/action", {}, yaaIn)).status === 403);
  check("neither side can end it on the default password", (await send("PUT", "/api/business/installer-support", { end: true }, yaaIn)).status === 403 && (await send("DELETE", url2, undefined, instCookie)).status === 409);
  check("the email must be confirmed with the new password", (await send("POST", "/api/auth/password", { newPassword: "Yaa-Own-Pass-1" }, yaaIn)).status === 409);
  const yaaOwn = await send("POST", "/api/auth/password", { newPassword: "Yaa-Own-Pass-1", email: "yaa@wifi.test" }, yaaIn);
  check("the client changes the password and email", yaaOwn.status === 200, String(yaaOwn.status));
  check("then the installer is out: details, sign-in, open screens and access", (await send("GET", `${url2}/login`, undefined, instCookie)).status === 409 && (await send("PUT", `${url2}/login`, { password: "Again-And-Again" }, instCookie)).status === 409
    && (await send("POST", "/api/auth/login", { email: "0551116677", password: pass2 })).status === 401 && (await send("GET", "/api/state", undefined, asInstaller)).status === 401
    && (await send("POST", `${url2}/open`, {}, instCookie)).status === 403 && (await send("POST", "/api/auth/login", { email: "yaa.first@wifi.test", password: "Yaa-Own-Pass-1" })).status === 401);
  // Where the money goes: only with the code sent to their phone.
  const yaa = cookieOf(yaaOwn), codeUrl = "/api/business/money-code";
  const setPay = async () => (await send("PUT", "/api/state/paymentSettings", { value: { gateway: "Hubtel" } }, yaa)).status;
  check("money waits for the phone code", (await setPay()) === 403 && (await send("PUT", "/api/state/paymentAccounts", { value: {} }, yaa)).status === 403 && (await send("POST", "/api/payouts", { agentId: "a", amount: 5, phone: "0240000000" }, yaa)).status === 403 && (await send("POST", "/api/business/referrals/withdraw", { amount: 1 }, yaa)).status === 403);
  check("staff are theirs to add already", (await send("PUT", "/api/state/systemUsers", { value: [] }, yaa)).status !== 403);
  const askedCode = await send("POST", codeUrl, {}, yaa), askedCodeText = await askedCode.text();
  const codeRow = async () => (await json(await send("GET", "/api/super/requests", undefined, superCookie))).items?.find((x) => x.kind === "code" && x.tenantId === c2.id);
  check("the client asks for it, and it waits for the super admin when SMS is off", askedCode.status === 200 && JSON.parse(askedCodeText).waiting === true && (await codeRow())?.waiting === true);
  const toSend = await json(await send("POST", `/api/super/tenants/${c2.id}/account`, { action: "money-code" }, superCookie));
  const phoneCode = toSend.link?.match(/\b\d{6}\b/)?.[0] ?? "";
  check("the super admin gets the message to send, for the phone on the account", phoneCode.length === 6 && /wa\.me\/\d*551116677/.test(toSend.whatsappUrl ?? "") && !(await codeRow()));
  check("the code is in nothing the client's or installer's screens get", !askedCodeText.includes(phoneCode) && !(await (await send("GET", codeUrl, undefined, yaa)).text()).includes(phoneCode) && !(await (await send("GET", "/api/auth/me", undefined, yaa)).text()).includes(phoneCode) && !(await (await send("GET", "/api/installer/clients", undefined, instCookie)).text()).includes(phoneCode));
  check("others cannot ask for it", (await send("POST", `/api/super/tenants/${c2.id}/account`, { action: "money-code" }, yaa)).status === 403 && (await send("GET", codeUrl)).status === 403);
  check("a wrong code is refused", (await send("PUT", codeUrl, { code: phoneCode === "111111" ? "222222" : "111111" }, yaa)).status === 400 && (await setPay()) === 403);
  check("the right code opens it, once and for all", (await json(await send("PUT", codeUrl, { code: phoneCode }, yaa))).locked === false && (await setPay()) === 200);
  // The super admin's switch: the client's own MoMo set-up, on at first.
  const listed = async () => (await json(await send("GET", "/api/super/installer-clients", undefined, superCookie))).clients?.find((x) => x.id === c2.id);
  const setSwitch = (on, cookie = superCookie) => send("POST", "/api/super/installer-clients", { id: c2.id, action: "payments", on }, cookie);
  check("own payments are on at first, and only the super admin switches them", (await listed())?.ownPayments === true && (await setSwitch(false, yaa)).status === 403 && (await setSwitch(false, instCookie)).status === 403);
  await setSwitch(false);
  const yaaView = `${superCookie}; ${cookieOf(await send("POST", "/api/super/view", { tenantId: c2.id }, superCookie))}`;
  check("switched off: the client cannot change them, the super admin can", (await listed())?.ownPayments === false && (await setPay()) === 403 && (await send("PUT", "/api/state/paymentAccounts", { value: {} }, yaa)).status === 403 && (await json(await send("GET", "/api/auth/me", undefined, yaa))).payOff === true
    && (await send("PUT", "/api/state/paymentSettings", { value: { gateway: "Hubtel" } }, yaaView)).status === 200 && (await send("PUT", "/api/state/packages", { value: [] }, yaa)).status === 200);
  await setSwitch(true);
  check("switched on again: the client can", (await setPay()) === 200 && (await json(await send("GET", "/api/auth/me", undefined, yaa))).payOff === false);
  check("with their own password they sell", (await sells(yaa)).every((s) => s === 200));
  // The client ID, and ending the connection from either side.
  const mine = async () => (await json(await send("GET", "/api/installer/clients", undefined, instCookie))).clients ?? [];
  const row2 = async () => (await mine()).find((x) => x.id === c2.id), giveBack = () => send("POST", "/api/super/installer-clients", { id: c2.id, action: "give" }, superCookie);
  const myId = (await json(await send("GET", "/api/auth/me", undefined, yaa))).clientId;
  check("the client sees their client ID, the super admin finds it", !!myId && (await listed())?.clientId === myId && (await json(await send("GET", "/api/super/tenants", undefined, superCookie))).tenants?.some((t) => t.id === c2.id && t.tag.toUpperCase() === myId));
  check("every client stays in the installer's list, locked", (await mine()).length >= 2 && !(await row2())?.support && (await send("POST", `${url2}/open`, {}, instCookie)).status === 403);
  check("the client ends it: still listed, but no more asking", (await json(await send("PUT", "/api/business/installer-support", { end: true }, yaa))).installer === null && (await row2())?.ended === "client" && (await send("POST", `${url2}/request`, {}, instCookie)).status === 403
    && (await send("PUT", "/api/business/installer-support", { mode: "edit", hours: 24 }, yaa)).status === 409 && (await send("GET", "/api/auth/me", undefined, yaa).then(json)).installerEnded === true);
  check("their money rules stay, and router set-up stays closed", (await listed())?.ended === "client" && (await send("POST", "/api/provision", {}, yaa)).status === 403);
  check("only the super admin connects them again", (await giveBack()).status === 200 && (await row2())?.ended === null && (await send("POST", `${url2}/open`, {}, instCookie)).status === 200);
  check("the installer stops: off their list and out", (await send("DELETE", url2, undefined, instCookie)).status === 200 && !(await row2()) && (await send("POST", `${url2}/open`, {}, instCookie)).status === 404 && (await listed())?.ended === "installer" && (await setPay()) === 200);
  await giveBack();
  check("another person cannot end it", (await send("DELETE", url2, undefined, amaCookie)).status === 403);
  await send("POST", "/api/super/installer-clients", { id: c2.id, action: "close" }, superCookie);
  check("a normal owner never needs one", (await json(await send("GET", "/api/auth/me", undefined, amaCookie))).moneyLocked === false);
  const ownerLink = async () => (await json(await send("POST", `/api/super/tenants/${client.id}/account`, { action: "send-link", allow: "password" }, superCookie))).link;
  handed.link = await ownerLink();
  check("after handover the installer is out at once", (await kwameRouter(inCookie)) === "Kwame Own Router");
  const reopened = await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie);
  check("…and cannot open it or change what the client has", reopened.status === 403 && (await send("PUT", `/api/installer/clients/${client.id}/permissions`, { off: ["agents"] }, instCookie)).status === 403);
  const resent = await json(await send("POST", `/api/installer/clients/${client.id}/dispatch`, {}, instCookie));
  check("the link can be sent again until the client signs in", resent.success === true && !resent.link, JSON.stringify(resent));
  resent.link = await ownerLink();
  const token = new URL(resent.link).searchParams.get("t");
  check("an old link stops working", (await send("GET", `/api/auth/set-password?t=${new URL(handed.link).searchParams.get("t")}`)).status === 404);
  const linkInfo = await json(await send("GET", `/api/auth/set-password?t=${token}`));
  check("the link shows whose business it is", linkInfo.businessName === "Abena Net" && linkInfo.name === "Abena Client" && linkInfo.first === true && linkInfo.email === "", JSON.stringify(linkInfo));
  check("the password must be 8 characters", (await send("POST", "/api/auth/set-password", { token, password: "short" })).status === 400);
  r = await send("POST", "/api/auth/set-password", { token, password: "Abena-Pass-1", email: "abena@wifi.test" });
  const abenaCookie = cookieOf(r);
  check("the client chooses a password and is signed in", r.status === 200 && abenaCookie.length > 0);
  check("the link works only once", (await send("POST", "/api/auth/set-password", { token, password: "Abena-Pass-2" })).status === 404);
  check("the client signs in with the phone", (await send("POST", "/api/auth/login", { email: "0551112233", password: "Abena-Pass-1" })).status === 200);
  check("…or with their own email", (await send("POST", "/api/auth/login", { email: "abena@wifi.test", password: "Abena-Pass-1" })).status === 200);
  await send("POST", "/api/auth/forgot", { login: "0551112233" });
  await new Promise((done) => setTimeout(done, 300));
  check("they can ask for a new password", (await json(await send("GET", "/api/super/requests", undefined, superCookie))).items?.some((x) => x.kind === "password" && x.tenantId === client.id && x.waiting));
  check("the client sees what the installer built", (await json(await send("GET", "/api/state", undefined, abenaCookie))).docs?.routers?.value?.[0]?.name === "Abena Router");
  check("me tells the dashboard this business was set up for its owner", (await json(await send("GET", "/api/auth/me", undefined, abenaCookie))).managed === true);
  check("a normal owner is not marked as set up by someone", (await json(await send("GET", "/api/auth/me", undefined, amaCookie))).managed === false);
  check("the client gets no Client Sites of their own", (await send("GET", "/api/installer/clients", undefined, abenaCookie)).status === 403);
  check("the client cannot set up a new router", (await send("POST", "/api/provision", { token: "tok-abena-new-1", name: "New" }, abenaCookie)).status === 403);
  await send("PUT", "/api/state/routers", { value: [{ ip: "10.9.0.1", name: "Abena Router", status: "Online", apiUsername: "me" }, { ip: "10.9.0.77", name: "Added by the client", status: "Online" }] }, abenaCookie);
  const abenaRouters = (await json(await send("GET", "/api/state", undefined, abenaCookie))).docs?.routers?.value;
  check("the client cannot add or set up a router by saving the list", abenaRouters?.length === 1 && abenaRouters[0].apiUsername !== "me", JSON.stringify(abenaRouters?.map((x) => x.name)));
  await send("PUT", "/api/state/routers", { value: [] }, abenaCookie);
  check("…or take one away", (await json(await send("GET", "/api/state", undefined, abenaCookie))).docs?.routers?.value?.length === 1);
  check("the client can look at the network map, not change it", (await send("GET", "/api/routers/map", undefined, abenaCookie)).status !== 403 && (await send("POST", "/api/routers/map?ip=10.9.0.1", { mac: "AA:BB:CC:DD:EE:01", name: "x" }, abenaCookie)).status === 403);
  check("the client cannot apply as an installer", (await send("POST", "/api/installers/apply", { name: "Abena", phone: "0551112233", region: "Accra", brands: ["MikroTik"] }, abenaCookie)).status === 403);
  check("the client can still run the business (agents, packages, vouchers…)", (await send("PUT", "/api/state/packages", { value: [{ name: "Day", price: "5" }] }, abenaCookie)).status === 200);
  check("the client cannot type commands into the router (no console)", (await send("POST", "/api/routers/jobs", { ip: "10.9.0.1", script: "/system reset-configuration" }, abenaCookie)).status === 403);
  check("the client cannot change router settings (Wi-Fi, reprovision, router logins, WinBox)", (await Promise.all(["wifi", "full-provision", "router-user", "remote-winbox", "multiwan"].map((action) => send("POST", "/api/routers/jobs", { ip: "10.9.0.1", action }, abenaCookie)))).every((x) => x.status === 403));
  check("the client can still reboot a router and manage connected users", (await Promise.all(["reboot", "kick-user", "block-user", "unblock-user", "sync-vouchers"].map((action) => send("POST", "/api/routers/jobs", { ip: "10.9.0.1", action, username: "x" }, abenaCookie)))).every((x) => x.status !== 403));
  check("the client cannot change sites, access points or the captive portal", (await Promise.all(["businessLocations", "accessPoints", "masterPortal", "captivePortalConfigs"].map((k) => send("PUT", `/api/state/${k}`, { value: [] }, abenaCookie)))).every((x) => x.status === 403));
  check("the client can sell online (payment settings are theirs)", (await send("PUT", "/api/state/paymentSettings", { value: { gateway: "Hubtel", consumerKey: "abena-key" } }, abenaCookie)).status === 200 && (await send("PUT", "/api/state/paymentAccounts", { value: { mode: "one" } }, abenaCookie)).status === 200);
  const abenaView = `${superCookie}; ${cookieOf(await send("POST", "/api/super/view", { tenantId: client.id }, superCookie))}`;
  const bySuper = await Promise.all([
    send("PUT", "/api/state/captivePortalConfigs", { value: {} }, abenaView), send("PUT", "/api/state/businessLocations", { value: [] }, abenaView),
    send("POST", "/api/provision", { token: "tok-abena-super-1", name: "By super" }, abenaView), send("PUT", "/api/state/paymentAccounts", { value: { mode: "one" } }, abenaView),
    send("PUT", "/api/state/paymentSettings", { value: { gateway: "Hubtel", consumerKey: "abena-key" } }, abenaView),
  ]);
  check("the super admin can configure it and set its payments, without the installer", bySuper.every((x) => x.status !== 403 && x.status < 500), JSON.stringify(bySuper.map((x) => x.status)));
  check("no re-sending once the client has signed in", (await send("POST", `/api/installer/clients/${client.id}/dispatch`, {}, instCookie)).status === 409);
  // Help access: only when the owner lets them in
  check("until the owner agrees the installer is locked out", (await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie)).status === 403);
  const asked = await send("POST", `/api/installer/clients/${client.id}/request`, {}, instCookie), askedText = await asked.text();
  check("the installer asks for help access", asked.status === 200);
  check("…not twice in a row", (await send("POST", `/api/installer/clients/${client.id}/request`, {}, instCookie)).status === 429);
  const sup0 = await json(await send("GET", "/api/business/installer-support", undefined, abenaCookie));
  check("the owner sees the request and who their installer is", !!sup0.requestedAt && sup0.installer?.name === "Kwame Installer" && sup0.support === null, JSON.stringify(sup0));
  const code = sup0.request?.code ?? "", enter = (c) => send("POST", `/api/installer/clients/${client.id}/confirm`, { code: c }, instCookie);
  const waiting = await (await send("GET", "/api/installer/clients", undefined, instCookie)).text(), tenantsText = await (await send("GET", "/api/super/tenants", undefined, superCookie)).text();
  check("only the owner sees the code", /^\d{6}$/.test(code) && ![askedText, waiting, tenantsText].some((t) => t.includes(code)) && waiting.includes("codeUntil"));
  check("a wrong code does not open it", (await enter(code === "111111" ? "222222" : "111111")).status === 400 && (await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie)).status === 403);
  const byCode = await json(await enter(code));
  check("the right code opens it to make changes, for a day", byCode.client?.support?.mode === "edit" && byCode.client.support.untilMs > Date.now() + 23 * 3600000 && byCode.client.support.untilMs < Date.now() + 25 * 3600000 && (await json(await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie))).mode === "edit", JSON.stringify(byCode));
  check("the code works once", (await enter(code)).status === 400);
  // Super admin: what installers built, and giving one back
  const built = await json(await send("GET", "/api/super/installer-clients", undefined, superCookie));
  check("the super admin sees every client business and who built it", built.clients?.some((c) => c.id === client.id && c.installer.name === "Kwame Installer" && c.support?.mode === "edit") && built.installers.some((i) => i.name === "Kwame Installer"), JSON.stringify(built).slice(0, 400));
  check("nobody else does", (await send("GET", "/api/super/installer-clients", undefined, instCookie)).status === 403);
  await send("POST", "/api/super/installer-clients", { id: client.id, action: "close" }, superCookie);
  check("the super admin can close the installer's access", (await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie)).status === 403);
  check("…and give the business back to work on", (await send("POST", "/api/super/installer-clients", { id: client.id, action: "give" }, superCookie)).status === 200 && (await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie)).status === 200);
  check("only to an approved installer", (await send("POST", "/api/super/installer-clients", { id: client.id, action: "give", installerId: "nobody" }, superCookie)).status === 400);
  await send("PUT", "/api/business/installer-support", { off: true }, abenaCookie);
  check("the owner can close that too", (await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie)).status === 403);
  await send("PUT", "/api/business/installer-support", { mode: "view", hours: 1 }, abenaCookie);
  r = await send("POST", `/api/installer/clients/${client.id}/open`, {}, instCookie);
  const helpCookie = `${instCookie}; ${cookieOf(r)}`;
  check("with view-only help the installer opens it", r.status === 200 && (await json(r)).mode === "view");
  check("…and can look", (await send("GET", "/api/state", undefined, helpCookie)).status === 200);
  check("…but not change anything", (await send("PUT", "/api/state/routers", { value: [] }, helpCookie)).status === 403);
  await send("PUT", "/api/business/installer-support", { mode: "edit", hours: null }, abenaCookie);
  check("with 'can make changes' the installer can fix things", (await send("PUT", "/api/state/routers", { value: [{ ip: "10.9.0.1", name: "Abena Router 2", status: "Online" }] }, helpCookie)).status === 200);
  check("…but never sees or changes where the money goes", !(await (await send("GET", "/api/state", undefined, helpCookie)).text()).includes("abena-key") && (await send("PUT", "/api/state/paymentAccounts", { value: {} }, helpCookie)).status === 403);
  check("…including setting up a router for the client", (await send("POST", "/api/provision", { token: "tok-abena-new-2", name: "Second" }, helpCookie)).status !== 403);
  check("…and the router console and settings", (await send("POST", "/api/routers/jobs", { ip: "10.9.0.1", script: "/ip address print" }, helpCookie)).status !== 403 && (await send("PUT", "/api/state/businessLocations", { value: [] }, helpCookie)).status === 200);
  const instList = await json(await send("GET", "/api/installer/clients", undefined, instCookie));
  instList.clients = instList.clients?.filter((c) => c.id === client.id);
  check("the installer's list shows access is open", instList.clients?.[0]?.support?.mode === "edit" && instList.clients[0].support.untilMs === null && instList.clients[0].clientSignedIn === true, JSON.stringify(instList.clients?.[0]));
  await send("PUT", "/api/business/installer-support", { off: true }, abenaCookie);
  check("when the owner turns it off the installer is out at once", (await kwameRouter(helpCookie)) === "Kwame Own Router");
  check("the installer's own switch shows no installer of their own", (await json(await send("GET", "/api/business/installer-support", undefined, instCookie))).installer === null);
  const abenaLog = await json(await send("GET", `/api/super/activity`, undefined, superCookie));
  check("installer actions are in the activity log", ["installer-client-created", "installer-open", "installer-handover", "installer-help-request", "installer-support-on", "installer-support-off"].every((t) => abenaLog.entries?.some((e) => e.type === t)), JSON.stringify(abenaLog.entries?.slice(0, 8).map((e) => e.type)));
  await send("DELETE", "/api/installer/view", undefined, instCookie);


  // delete (needs the name typed)
  const kofi = list.tenants.find((t) => t.name === "Kofi WiFi");
  check("delete needs the name typed", (await send("DELETE", `/api/super/tenants/${kofi.id}`, { confirm: "nope" }, superCookie)).status === 400);
  check("super admin cannot delete their own business", (await send("DELETE", `/api/super/tenants/${list.tenants.find((t) => t.owner?.email === "owner@example.com").id}`, { confirm: "Owner WiFi" }, superCookie)).status === 400);
  check("super admin deletes a business", (await send("DELETE", `/api/super/tenants/${kofi.id}`, { confirm: "Kofi WiFi" }, superCookie)).status === 200);
  check("a deleted business's login stops working", (await send("GET", "/api/auth/me", undefined, kofiCookie)).status === 401);

  // Clear accounts: history only, everything, or delete; an open screen never puts cleared data back.
  const clearReg = async (n) => {
    const c = cookieOf(await send("POST", "/api/auth/register", { name: `Clear ${n}`, businessName: `Clear ${n}`, email: `clear${n}@example.com`, password: "clear-password-1" }, "", { "x-forwarded-for": `10.78.0.${n}` }));
    for (const [key, value] of Object.entries({
      routers: [{ ip: "10.9.0.1", name: "R", provisioningToken: `tok-clear-1234567${n}` }], packages: [{ name: "Day" }], vouchers: [{ code: `CLR${n}` }],
      agents: [{ id: "a1", name: "Real", status: "Active" }, { id: "sample-kojo", name: "Example" }], agentCollections: [{ id: "c1", agentId: "sample-kojo" }, { id: "c2", agentId: "a1" }],
      agentPermissionDefaults: { own: ["sample-kojo", "a1"], permissions: {} },
    })) await send("PUT", `/api/state/${key}`, { value }, c);
    return c;
  };
  const clr1 = await clearReg(1), clr2 = await clearReg(2);
  const clrRows = (await json(await send("GET", "/api/super/tenants", undefined, superCookie))).tenants;
  const clrId = (n) => clrRows.find((t) => t.name === `Clear ${n}`)?.id;
  const ownId = clrRows.find((t) => t.own)?.id;
  const clear = (ids, what, confirm, cookie = superCookie) => send("POST", "/api/super/clear", { ids, what, confirm }, cookie);
  const clrState = async (c) => json(await send("GET", "/api/state", undefined, c));
  check("the list shows leftover examples and your own business", clrRows.find((t) => t.id === clrId(1))?.examples === 1 && !!ownId && clrRows.filter((t) => t.own).length === 1);
  check("someone who just signed up counts as signed in", !!clrRows.find((t) => t.id === clrId(1))?.owner?.lastLoginAt);
  check("a business cannot use Clear accounts", (await clear([clrId(2)], "delete", "Clear 2", clr1)).status === 403);
  check("clearing needs the name, or the word for several", (await clear([clrId(1)], "all", "x")).status === 400 && (await clear([clrId(1), clrId(2)], "delete", "CLEAR")).status === 400 && (await clear([clrId(1)], "toString", "")).status === 400);
  check("your own business is never cleared, also not among others", (await clear([ownId], "all", "Owner WiFi")).status === 400 && (await clear([clrId(1), ownId], "delete", "DELETE")).status === 400);
  await clear([clrId(1)], "examples");
  let clrNow = await clrState(clr1);
  check("examples go, real agents stay", clrNow.docs.agents.value.map((a) => a.id).join() === "a1" && clrNow.docs.agentCollections.value.map((x) => x.id).join() === "c2" && clrNow.docs.agentPermissionDefaults.value.own.join() === "a1", JSON.stringify(clrNow.docs.agents?.value));
  // People: each person once; the super admin switches an agent off and on, and deletes one.
  const folk = async () => (await json(await send("GET", "/api/super/people", undefined, superCookie))).people;
  const realAgent = async () => (await folk()).find((p) => p.tenantId === clrId(1) && p.agentId === "a1");
  const actAgent = async (tenantId, agentId, action, cookie = superCookie) => (await send("POST", "/api/super/people", { tenantId, agentId, action }, cookie)).status;
  check("people lists each person once, with when they joined", new Set((await folk()).map((p) => p.id)).size === (await folk()).length && !!(await folk()).find((p) => p.kind === "owner" && p.tenantId === clrId(1))?.joinedAt && !!(await realAgent()));
  check("only the super admin acts on another business's agent", (await actAgent(clrId(1), "a1", "delete", clr2)) === 403 && (await actAgent(clrId(2), "nobody", "delete")) === 400 && (await actAgent(clrId(1), "a1", "burn")) === 400);
  check("the super admin suspends and activates an agent", (await actAgent(clrId(1), "a1", "suspend")) === 200 && (await realAgent())?.status === "Suspended" && (await actAgent(clrId(1), "a1", "activate")) === 200 && (await realAgent())?.status === "Active");
  check("the super admin deletes an agent, only that one", (await actAgent(clrId(2), "a1", "delete")) === 200 && !(await folk()).some((p) => p.tenantId === clrId(2) && p.agentId === "a1") && !!(await realAgent()) && (await clrState(clr2)).docs.agents.value.map((a) => a.id).join() === "sample-kojo");
  const oldScope = clrNow.scope;
  check("clear history", (await clear([clrId(1)], "history", "Clear 1")).status === 200);
  clrNow = await clrState(clr1);
  check("history goes; routers, packages and agents stay", !clrNow.docs.vouchers && !clrNow.docs.agentCollections && clrNow.docs.routers.value.length === 1 && clrNow.docs.packages.value.length === 1 && clrNow.docs.agents.value.length === 1, Object.keys(clrNow.docs).join());
  check("a screen opened before the clearing cannot save the old data back", clrNow.scope !== oldScope && (await send("PUT", "/api/state/vouchers", { value: [{ code: "OLD" }], scope: oldScope }, clr1)).status === 409 && !(await clrState(clr1)).docs.vouchers);
  check("saving works again after a reload", (await send("PUT", "/api/state/vouchers", { value: [{ code: "NEW" }], scope: clrNow.scope }, clr1)).status === 200);
  check("clear everything", (await clear([clrId(1)], "all", "Clear 1")).status === 200);
  clrNow = await clrState(clr1);
  check("everything goes, the sign-in stays", Object.keys(clrNow.docs).join() === "branding" && clrNow.docs.branding.value.businessName === "Clear 1" && (await send("POST", "/api/auth/login", { email: "clear1@example.com", password: "clear-password-1" })).status === 200, Object.keys(clrNow.docs).join());
  check("a cleared router's setup link no longer works", (await fetch(base + "/api/provision/tok-clear-12345671/control")).status === 404);
  check("other businesses are not touched", (await clrState(clr2)).docs.vouchers?.value.length === 1);
  check("several accounts are deleted at once", (await clear([clrId(1), clrId(2)], "delete", "DELETE")).status === 200 && (await send("GET", "/api/state", undefined, clr2)).status === 401 && (await send("POST", "/api/auth/login", { email: "clear2@example.com", password: "clear-password-1" })).status === 401);

  const activity = await json(await send("GET", "/api/super/activity", undefined, superCookie));
  check("activity log recorded it all", activity.entries?.some((e) => e.type === "signup") && activity.entries.some((e) => e.type === "suspended") && activity.entries.some((e) => e.type === "view-as") && activity.entries.some((e) => e.type === "deleted"));

  // ---- System users: limited to their role and to the sites/routers they were given ----
  r = await send("POST", "/api/auth/register", { name: "Efua Owner", businessName: "Efua Net", email: "efua@example.com", password: "efua-password-1" }, "", { "x-forwarded-for": "10.77.0.9" });
  const efuaCookie = cookieOf(r);
  check("another business registers for the system user checks", r.status === 200, `${r.status} ${JSON.stringify(await json(r.clone()))}`);
  const efuaPut = (key, value, cookie = efuaCookie) => send("PUT", `/api/state/${key}`, { value }, cookie);
  const efuaGet = async (key, cookie) => (await json(await send("GET", `/api/state/${key}`, undefined, cookie))).value;
  await efuaPut("businessLocations", [{ id: "site-a", name: "Site A" }, { id: "site-b", name: "Site B" }]);
  await efuaPut("routers", [
    { ip: "10.5.0.1", name: "A1", siteId: "site-a", status: "Online", labelWifiPassword: "wifi-a1" },
    { ip: "10.5.0.2", name: "B1", siteId: "site-b", status: "Online" },
    { ip: "10.5.0.3", name: "B2", siteId: "site-b", status: "Online" },
  ]);
  await efuaPut("packages", [
    { id: "pk-a", name: "Daily A", price: "5", routerIps: ["10.5.0.1"], applySiteId: "site-a", applyToAllSites: false },
    { id: "pk-b", name: "Daily B", price: "6", routerIps: ["10.5.0.2"], applySiteId: "site-b", applyToAllSites: false },
    { id: "pk-all", name: "Weekly", price: "20", routerIps: ["10.5.0.1", "10.5.0.2", "10.5.0.3"], applySiteId: null, applyToAllSites: true },
  ]);
  await efuaPut("activeUsers", [{ id: "u1", routerIp: "10.5.0.1" }, { id: "u2", routerIp: "10.5.0.2" }]);
  await efuaPut("systemUsers", [
    { id: "sys-owner", name: "Efua Owner", email: "efua@example.com", isOwner: true, accessRoleKey: "administrator" },
    { id: "sys-tech", name: "Tech Kofi", phone: "0559990001", password: "tech-pass-1", accessRoleKey: "technician", siteIds: ["site-a"], routerIps: [] },
    { id: "sys-fin", name: "Fin Akos", email: "fin@example.com", password: "fin-pass-1", accessRoleKey: "financial", siteIds: [], routerIps: ["10.5.0.2"] },
    { id: "sys-client", name: "Client Yaw", phone: "0559990003", password: "client-pass-1", accessRoleKey: "client", siteIds: ["site-b"], routerIps: [] },
    { id: "sys-mgr", name: "Manager Esi", phone: "0559990004", password: "mgr-pass-1", accessRoleKey: "manager", allSites: true },
    { id: "sys-off", name: "Off User", phone: "0559990005", password: "off-pass-1", accessRoleKey: "manager", allSites: true, status: "Suspended" },
  ]);
  const stored = await efuaGet("systemUsers", efuaCookie);
  check("system user passwords are stored hashed (owner sees them hidden)", stored.find((u) => u.id === "sys-tech")?.password === "••••••••");
  r = await send("POST", "/api/auth/login", { email: "0559990001", password: "tech-pass-1" }, "", { "x-forwarded-for": "10.77.0.9" });
  const techCookie = cookieOf(r);
  check("a system user signs in with the password the owner set", r.status === 200 && (await json(r)).staff?.role === "technician");
  check("a wrong password is refused", (await send("POST", "/api/auth/login", { email: "0559990001", password: "nope-nope-1" }, "", { "x-forwarded-for": "10.77.0.9" })).status === 401);
  check("a switched-off system user cannot sign in", (await send("POST", "/api/auth/login", { email: "0559990005", password: "off-pass-1" }, "", { "x-forwarded-for": "10.77.0.9" })).status === 403);
  const techMe = await json(await send("GET", "/api/auth/me", undefined, techCookie));
  check("me reports the system user's role and sites", techMe.staff?.role === "technician" && techMe.staff.allSites === false && techMe.staff.sites.includes("site-a") && techMe.staff.routers.includes("10.5.0.1"), JSON.stringify(techMe.staff));
  const techRouters = await efuaGet("routers", techCookie);
  check("a technician sees only the routers in their site", techRouters?.length === 1 && techRouters[0].ip === "10.5.0.1", JSON.stringify(techRouters));
  check("…and only their site", (await efuaGet("businessLocations", techCookie))?.map((x) => x.id).join() === "site-a");
  check("…and only users on their routers", (await efuaGet("activeUsers", techCookie))?.map((x) => x.id).join() === "u1");
  check("…and packages for their site (plus all-sites ones)", (await efuaGet("packages", techCookie))?.map((x) => x.id).sort().join() === "pk-a,pk-all");
  const full = await json(await send("GET", "/api/state", undefined, techCookie));
  check("the full load is filtered too", full.docs?.routers?.value?.length === 1 && !full.docs?.systemUsers && !full.docs?.paymentSettings);
  check("a technician can change their router", (await efuaPut("routers", [{ ...techRouters[0], name: "A1 renamed" }], techCookie)).status === 200);
  const ownerRouters = await efuaGet("routers", efuaCookie);
  check("…and saving keeps the routers they cannot see", ownerRouters.length === 3 && ownerRouters.find((x) => x.ip === "10.5.0.1")?.name === "A1 renamed");
  check("a technician cannot change packages", (await efuaPut("packages", [], techCookie)).status === 403);
  check("a technician cannot see payments", (await send("GET", "/api/payments", undefined, techCookie)).status === 403);
  check("a technician cannot reboot a router that is not theirs", (await send("POST", "/api/routers/jobs", { ip: "10.5.0.2", action: "reboot" }, techCookie)).status === 403);
  check("system users never manage system users", (await efuaPut("systemUsers", [], techCookie)).status === 403);
  check("system users never change the owner's password", (await send("POST", "/api/auth/password", { current: "x", password: "y-y-y-y-y-y" }, techCookie)).status === 403);
  check("system users never use Client Sites", (await send("GET", "/api/installer/clients", undefined, techCookie)).status !== 200);

  r = await send("POST", "/api/auth/login", { email: "fin@example.com", password: "fin-pass-1" }, "", { "x-forwarded-for": "10.77.0.9" });
  const finCookie = cookieOf(r);
  check("a financial user given one router sees that router and its site", (await efuaGet("routers", finCookie))?.map((x) => x.ip).join() === "10.5.0.2" && (await efuaGet("businessLocations", finCookie))?.map((x) => x.id).join() === "site-b");
  check("a financial user can see payments", (await send("GET", "/api/payments", undefined, finCookie)).status === 200);
  const finPk = await efuaGet("packages", finCookie);
  check("a financial user can change packages", (await efuaPut("packages", finPk.map((p) => ({ ...p, price: "9" })), finCookie)).status === 200);
  const pkAfter = await efuaGet("packages", efuaCookie);
  check("…only theirs change, and all-sites routers are kept", pkAfter.find((p) => p.id === "pk-a")?.price === "5" && pkAfter.find((p) => p.id === "pk-b")?.price === "9" && pkAfter.find((p) => p.id === "pk-all")?.routerIps?.length === 3, JSON.stringify(pkAfter));
  check("a financial user cannot set up sites", (await efuaPut("businessLocations", [], finCookie)).status === 403);
  check("a financial user cannot run router commands", (await send("POST", "/api/routers/jobs", { ip: "10.5.0.2", script: "/system reset" }, finCookie)).status === 403);

  r = await send("POST", "/api/auth/login", { email: "0559990003", password: "client-pass-1" }, "", { "x-forwarded-for": "10.77.0.9" });
  const clientCookie = cookieOf(r);
  check("a client sees both routers in their site", (await efuaGet("routers", clientCookie))?.length === 2);
  // Router work (commands, set-up) is for Administrator and Technician by default; a client runs the sales side.
  check("a client cannot run router commands (not their role by default)", (await send("POST", "/api/routers/jobs", { ip: "10.5.0.2", script: ":put hello" }, clientCookie)).status === 403);
  check("…but not on routers outside their sites", (await send("POST", "/api/routers/jobs", { ip: "10.5.0.1", script: ":put hello" }, clientCookie)).status === 403);
  check("a client cannot set up sites or routers (not their role by default)", (await efuaPut("businessLocations", await efuaGet("businessLocations", clientCookie), clientCookie)).status === 403 && (await send("POST", "/api/routers/winbox-arm", { ip: "10.5.0.2" }, clientCookie)).status === 403);
  check("a client can sell (change packages)", (await efuaPut("packages", await efuaGet("packages", clientCookie), clientCookie)).status === 200);
  check("a client never changes payment settings or system users", (await efuaPut("paymentSettings", {}, clientCookie)).status === 403 && (await efuaPut("systemUsers", [], clientCookie)).status === 403);

  r = await send("POST", "/api/auth/login", { email: "0559990004", password: "mgr-pass-1" }, "", { "x-forwarded-for": "10.77.0.9" });
  const mgrCookie = cookieOf(r);
  check("a manager with All sites sees every router", (await efuaGet("routers", mgrCookie))?.length === 3);
  check("a manager cannot change payment settings", (await efuaPut("paymentSettings", {}, mgrCookie)).status === 403);

  // Agents: their own router only (not the other routers on that site), plus extra ones the owner gives
  await efuaPut("agents", [{ id: "ag-b1", name: "Agent B1", email: "agent.b1@efua.test", password: "AgentB1-Pass-9", role: "Agent", status: "Active", walletBalance: 0, permissions: {}, routerIp: "10.5.0.2" }]);
  r = await send("POST", "/api/auth/login", { email: "agent.b1@efua.test", password: "AgentB1-Pass-9" }, "", { "x-forwarded-for": "10.77.0.9" });
  const agB1 = cookieOf(r);
  check("an agent signs in", r.status === 200);
  check("an agent sees only their own router, not the rest of the site", (await efuaGet("routers", agB1))?.map((x) => x.ip).join() === "10.5.0.2");
  check("…and the site of that router", (await efuaGet("businessLocations", agB1))?.map((x) => x.id).join() === "site-b");
  check("…not the business's own customers there", !(await efuaGet("activeUsers", agB1))?.length);
  await efuaPut("vouchers", [{ code: "AGB1V", packageName: "B", status: "Used", agentId: "ag-b1", batchId: null }, { code: "BIZV", packageName: "B", status: "Used", agentId: "agent-owner-default", batchId: null }]);
  await efuaPut("activeUsers", [{ id: "u1", routerIp: "10.5.0.1" }, { id: "u2", routerIp: "10.5.0.2", voucherUsername: "AGB1V" }, { id: "u3", routerIp: "10.5.0.2", voucherUsername: "BIZV" }]);
  check("…only their own customers, and the packages on their router", (await efuaGet("activeUsers", agB1))?.map((x) => x.id).join() === "u2" && (await efuaGet("packages", agB1))?.map((x) => x.id).sort().join() === "pk-all,pk-b");
  const agCtl = (await json(await send("GET", "/api/routers/control", undefined, agB1))).routers ?? {};
  check("an agent hears whether their own router is in contact, and nothing secret", Object.keys(agCtl).join() === "10.5.0.2" && "lostSignal" in agCtl["10.5.0.2"] && !agCtl["10.5.0.2"].setupPath, JSON.stringify(agCtl));
  const agRows = await efuaGet("agents", agB1);
  await efuaPut("agents", agRows.map((x) => (x.id === "ag-b1" ? { ...x, routerIps: ["10.5.0.1", "10.5.0.3"] } : x)), agB1);
  check("an agent cannot give themselves more routers", (await efuaGet("routers", agB1))?.length === 1);
  const ownerAgents = await efuaGet("agents", efuaCookie);
  await efuaPut("agents", ownerAgents.map((x) => (x.id === "ag-b1" ? { ...x, routerIps: ["10.5.0.3"] } : x)));
  check("the owner can give an agent another router", (await efuaGet("routers", agB1))?.map((x) => x.ip).sort().join() === "10.5.0.2,10.5.0.3");
  await efuaPut("routers", (await efuaGet("routers", agB1)).map((x) => ({ ...x, name: x.name + "!" })), agB1);
  check("an agent's save keeps routers that are not theirs", (await efuaGet("routers", efuaCookie))?.length === 3);

  await efuaPut("systemUsers", stored.filter((u) => u.id !== "sys-tech"));
  check("removing a system user ends their access at once", (await send("GET", "/api/state", undefined, techCookie)).status === 401 && (await send("GET", "/api/auth/me", undefined, techCookie)).status === 401);
  check("the owner's own sign-in is unaffected", (await efuaGet("routers", efuaCookie))?.length === 3);

  // ---- Referrals: a sign-up through a referral link earns its referrer 20% of renewals ----
  const efuaRef = await json(await send("GET", "/api/business/referrals", undefined, efuaCookie));
  check("an owner has a referral code", typeof efuaRef.code === "string" && efuaRef.code.length >= 4 && efuaRef.rate === 20 && efuaRef.totalReferrals === 0, JSON.stringify(efuaRef));
  r = await send("GET", "/api/business/referrals", undefined, finCookie);
  check("system users cannot see the owner's referrals", r.status === 403, `${r.status} ${JSON.stringify(await json(r))}`);
  r = await send("POST", "/api/auth/register", { name: "Kwesi Ref", businessName: "Kwesi Net", email: "kwesi@example.com", password: "kwesi-password-1", ref: efuaRef.code.toLowerCase() }, "", { "x-forwarded-for": "10.77.0.9" });
  const kwesiCookie = cookieOf(r);
  check("a business registers with a referral code", r.status === 200);
  await send("PUT", "/api/state/subscription", { value: { monthlyFee: 10 } }, kwesiCookie);
  const kwesiId = (await json(await send("GET", "/api/super/tenants", undefined, superCookie))).tenants.find((t) => t.name === "Kwesi Net")?.id;
  const kwesiView = `${superCookie}; ${cookieOf(await send("POST", "/api/super/view", { tenantId: kwesiId }, superCookie))}`;
  check("the referred business renews 3 months", (await send("POST", "/api/access", { months: 3 }, kwesiView)).status === 200);
  const afterRenew = await json(await send("GET", "/api/business/referrals", undefined, efuaCookie));
  check("the referrer earns 20% of the renewal", afterRenew.totalReferrals === 1 && afterRenew.activeReferrals === 1 && afterRenew.totalEarned === 6 && afterRenew.available === 6 && afterRenew.referrals[0]?.name, JSON.stringify(afterRenew));
  check("a withdrawal below the minimum is refused", (await send("POST", "/api/business/referrals/withdraw", { amount: 5, method: "MTN MoMo", account: "0551112222", accountName: "Efua" }, efuaCookie)).status === 400);
  check("a withdrawal above the balance is refused", (await send("POST", "/api/business/referrals/withdraw", { amount: 50, method: "MTN MoMo", account: "0551112222", accountName: "Efua" }, efuaCookie)).status === 400);
  await send("POST", "/api/access", { months: 36 }, kwesiView);
  r = await send("POST", "/api/business/referrals/withdraw", { amount: 30, method: "MTN MoMo", account: "0551112222", accountName: "Efua Owner" }, efuaCookie);
  const wd = await json(r);
  check("the owner asks to withdraw their earnings", r.status === 200 && wd.withdrawal?.status === "pending" && wd.summary?.available === 48 && wd.summary?.pending === 30, JSON.stringify(wd));
  check("only one withdrawal waits at a time", (await send("POST", "/api/business/referrals/withdraw", { amount: 20, method: "MTN MoMo", account: "0551112222", accountName: "Efua Owner" }, efuaCookie)).status === 400);
  check("the referred business itself earned nothing", (await json(await send("GET", "/api/business/referrals", undefined, kwesiCookie))).totalEarned === 0);

  // ---- Forgot password: same answer whether or not the account exists ----
  const forgotKnown = await send("POST", "/api/auth/forgot", { login: "efua@wifi.test" }, "", { "x-forwarded-for": "10.88.0.1" });
  const forgotUnknown = await send("POST", "/api/auth/forgot", { login: "nobody@nowhere.test" }, "", { "x-forwarded-for": "10.88.0.1" });
  const fk = await json(forgotKnown), fu = await json(forgotUnknown);
  check("forgot password answers the same for known and unknown accounts", forgotKnown.status === 200 && forgotUnknown.status === 200 && fk.message === fu.message, JSON.stringify([fk, fu]));
  check("forgot password needs an email or phone", (await send("POST", "/api/auth/forgot", { login: "" }, "", { "x-forwarded-for": "10.88.0.2" })).status === 400);
  check("the old password still works until a new one is chosen", (await send("POST", "/api/auth/login", { email: "efua@wifi.test", password: "Phone-Pass-1" })).status === 200);

  // ---- Super admin: own earnings, requests, services, own account ----
  const earn = await json(await send("GET", "/api/super/earnings", undefined, superCookie));
  check("super admin sees their subscription earnings", !!earn.totals && !!earn.monthlyRecurring && typeof earn.counts?.paying === "number" && Array.isArray(earn.dueSoon), JSON.stringify(earn).slice(0, 300));
  check("owners cannot see platform earnings", (await send("GET", "/api/super/earnings", undefined, efuaCookie)).status === 403);
  await send("PUT", "/api/state/paymentGatewayRequests", { value: [{ id: "pgr-1", gatewayName: "PesaPal", loginUrl: "https://pesapal.test", testUsername: "demo", reason: "Kenya customers", requestedAt: "07 Dec 2026" }] }, efuaCookie);
  let reqs = await json(await send("GET", "/api/super/requests", undefined, superCookie));
  const pgr = reqs.gateways?.find((g) => g.gatewayName === "PesaPal");
  check("an owner's gateway request reaches the super admin", !!pgr && pgr.handled === false && Array.isArray(reqs.withdrawals) && reqs.withdrawals.length >= 1, JSON.stringify(reqs).slice(0, 300));
  check("the super admin ticks a request off", (await send("PATCH", "/api/super/requests", { key: pgr?.key, handled: true }, superCookie)).status === 200);
  reqs = await json(await send("GET", "/api/super/requests", undefined, superCookie));
  check("…and it stays done", reqs.gateways.find((g) => g.key === pgr?.key)?.handled === true);
  const sset = await json(await send("GET", "/api/super/settings", undefined, superCookie));
  check("settings list which services are set up, without secrets", Array.isArray(sset.services) && sset.services.some((x) => x.key === "paystack") && sset.settings.signupAlerts === true && !JSON.stringify(sset).includes("sk_"), JSON.stringify(sset.services));
  check("sign-up alerts can be switched off", (await json(await send("PATCH", "/api/super/settings", { signupAlerts: false }, superCookie))).settings.signupAlerts === false);
  const acct = await json(await send("GET", "/api/super/account", undefined, superCookie));
  check("super admin sees their own sign-in email", acct.email === "owner@example.com", JSON.stringify(acct));
  check("changing it needs the current password", (await send("PATCH", "/api/super/account", { currentPassword: "wrong-one", email: "boss@example.com" }, superCookie)).status === 403);
  check("the super admin changes their sign-in email", (await json(await send("PATCH", "/api/super/account", { currentPassword: "a-good-password", email: "boss@example.com" }, superCookie))).email === "boss@example.com");
  const bossLogin = await send("POST", "/api/auth/login", { email: "boss@example.com", password: "a-good-password" });
  check("…and signs in with the new email as super admin", bossLogin.status === 200 && (await json(bossLogin)).super === true);
  check("an owner's email cannot be taken", (await send("PATCH", "/api/super/account", { currentPassword: "a-good-password", email: "kwesi@example.com" }, superCookie)).status === 409);
  await send("PATCH", "/api/super/account", { currentPassword: "a-good-password", email: "owner@example.com" }, superCookie);

  // ---- Contacts: everyone's details in one list, and the WhatsApp group link texted to new accounts ----
  const book0 = await json(await send("GET", "/api/super/contact-book", undefined, superCookie));
  check("contacts list everyone with an account, not the super admin", book0.contacts?.some((c) => c.kind === "owner" && c.email === "efua@wifi.test") && !book0.contacts.some((c) => c.email === "owner@example.com"), JSON.stringify(book0).slice(0, 300));
  check("owners cannot open the contacts list", (await send("GET", "/api/super/contact-book", undefined, efuaCookie)).status === 403 && (await send("POST", "/api/super/contact-book", { ids: ["x"] }, efuaCookie)).status === 403);
  await send("PUT", "/api/state/smsSettings", { value: { enabled: true, gateway: "hubtel", creds: { hubtel: { username: "test", apiSecret: "test" } } } }, superCookie);
  const newAgent = (n, status, phone) => ({ id: `grp-${n}`, name: `Group ${n}`, email: `grp${n}@wifi.test`, username: `grp${n}`, status, phone, createdAt: "22 Dec 2026", permissions: {} });
  const saveAgents = (value) => send("PUT", "/api/state/agents", { value }, efuaCookie);
  const had = (await json(await send("GET", "/api/state/agents", undefined, efuaCookie))).value ?? [];
  await saveAgents([...had, newAgent(1, "Active", "0247000001")]);
  await sleep(150);
  check("no group link saved: nothing is texted", sentSms().filter((m) => m.text.includes("chat.whatsapp.com")).length === 0);
  const link = "https://chat.whatsapp.com/PlAtFoRmAgEnTs1";
  const gset = await json(await send("PATCH", "/api/super/settings", { agentsGroupLink: link, ownersGroupLink: "https://chat.whatsapp.com/PlAtFoRmOwNeRs1", installersGroupLink: link }, superCookie));
  check("the super admin saves the agents' group link", gset.settings?.agentsGroupLink === link && !("groupInvites" in gset.settings), JSON.stringify(gset.settings).slice(0, 200));
  const invites = () => sentSms().filter((m) => m.text.includes("chat.whatsapp.com"));
  await saveAgents([...had, newAgent(1, "Active", "0247000001"), newAgent(2, "Pending", "0247000002"), newAgent(3, "Active", "+2348031234567")]);
  await sleep(200);
  check("a new agent is texted the link; older and unapproved ones are not", invites().length === 1 && invites()[0].text.includes(link), JSON.stringify(invites()));
  check("a number from another country keeps its own code", invites()[0]?.to === "2348031234567", JSON.stringify(invites()));
  await saveAgents([...had, newAgent(1, "Active", "0247000001"), newAgent(2, "Active", "0247000002"), newAgent(3, "Active", "+2348031234567")]);
  await sleep(200);
  check("an agent is texted when approved", invites().length === 2 && invites()[1].to === "233247000002", JSON.stringify(invites()));
  await send("PUT", "/api/state/installers", { value: [{ id: "inst-1", name: "Same Person", email: "", phone: "0247000002", status: "Active" }, { id: "inst-2", name: "New Installer", email: "i@wifi.test", phone: "0247000004", status: "Active" }] }, efuaCookie);
  await sleep(200);
  check("a new installer is texted, but nobody gets the same link twice", invites().length === 3 && invites()[2].to === "233247000004", JSON.stringify(invites()));
  r = await send("POST", "/api/auth/register", { name: "Yaw New", businessName: "Yaw Net", email: "yaw.new@wifi.test", phone: "0247000005", password: "yaw-password-1" }, "", { "x-forwarded-for": "10.99.0.1" });
  check("a new business owner is texted the owners' link", (await json(r)).groupInviteSent === true && invites().at(-1).to === "233247000005" && invites().at(-1).text.includes("PlAtFoRmOwNeRs1"), JSON.stringify(invites().at(-1)));
  const book = await json(await send("GET", "/api/super/contact-book", undefined, superCookie));
  const a1 = book.contacts.find((c) => c.name === "Group 1"), a2 = book.contacts.find((c) => c.name === "Group 2");
  check("contacts show the full number and who was invited", a1?.phone === "+233247000001" && a1.invitedAt === null && !!a2?.invitedAt && a2.kind === "agent", JSON.stringify([a1, a2]));
  const inv = await json(await send("POST", "/api/super/contact-book", { ids: [a1.id, a2.id] }, superCookie));
  check("the super admin invites those not invited yet, once", inv.sent === 1 && inv.failed === 0 && invites().at(-1).to === "233247000001", JSON.stringify(inv));

  // ---- Receive payments and Message setup: the platform's own Paystack, SMS and email accounts ----
  const conn = async (body, cookie = superCookie) => { const x = await send("POST", "/api/super/connections", body, cookie); return { status: x.status, body: await json(x) }; };
  const pw = "a-good-password", good = "sk_live_smokegoodkey77";
  check("owners cannot open or change the platform's accounts", (await send("GET", "/api/super/connections", undefined, efuaCookie)).status === 403 && (await conn({ action: "price", monthly: 1 }, efuaCookie)).status === 403);
  check("the Paystack key needs the password", (await conn({ action: "paystack", secretKey: good, password: "wrong" })).status === 403);
  check("a public key or a wrong key is refused", (await conn({ action: "paystack", secretKey: "pk_live_abcdefghijkl", password: pw })).status === 400 && (await conn({ action: "paystack", secretKey: "sk_live_wrongwrongwrong", password: pw })).status === 400);
  let c = await conn({ action: "paystack", secretKey: good, password: pw });
  check("a good key is connected and only its ending comes back", c.status === 200 && c.body.paystack.connected && c.body.paystack.last4 === "ey77" && !JSON.stringify(c.body).includes(good), JSON.stringify(c.body).slice(0, 200));
  const setAfter = await (await send("GET", "/api/super/settings", undefined, superCookie)).text();
  check("the saved key is in no settings answer", !setAfter.includes(good) && !setAfter.includes('"vault"') && !setAfter.includes('"welcomed"'));
  const hookBody = JSON.stringify({ event: "noop" });
  const hook = (key) => fetch(base + "/api/billing/paystack-webhook", { method: "POST", headers: { "x-paystack-signature": crypto.createHmac("sha512", key).update(hookBody).digest("hex") }, body: hookBody });
  check("the Paystack webhook is checked with the saved key", (await hook(good)).status === 200 && (await hook("sk_live_other")).status === 401);
  const pub0 = await json(await fetch(base + "/api/site"));
  check("the website says 3% of sales and no flat fee while that is off", pub0.pricing?.percent === 3 && pub0.pricing.monthlyFee === null, JSON.stringify(pub0.pricing));
  c = await conn({ action: "price", monthly: 45 });
  const quiet = await json(await fetch(base + "/api/site"));
  check("setting a flat price does not show it yet", quiet.pricing?.monthlyFee === null, JSON.stringify(quiet.pricing));
  check("owners cannot change what they pay", (await conn({ action: "pricing", percentRate: 0.1 }, efuaCookie)).status === 403);
  const priced = await conn({ action: "pricing", flatOn: true, extras: { remote: 80, balancing: 120, brand: 200 }, smsMonthly: 15 });
  check("the flat fee, SMS fee and one-time extras are saved", priced.body.pricing?.flatOn && priced.body.pricing.extras.balancing === 120 && priced.body.pricing.smsMonthly === 15 && priced.body.pricing.smsPercent === 0.5, JSON.stringify(priced.body.pricing));
  const efuaBill = await json(await send("GET", "/api/billing", undefined, efuaCookie));
  const pub = await json(await fetch(base + "/api/site"));
  check("the website shows both ways to pay once both are on", pub.pricing?.monthlyFee === 45 && pub.pricing.percent === 3, JSON.stringify(pub.pricing));
  check("businesses see the new monthly price", c.body.price?.monthly === 45 && efuaBill.monthlyFee === 45, JSON.stringify([c.body.price, efuaBill]).slice(0, 200));
  check("a price of 0 is refused", (await conn({ action: "price", monthly: 0 })).status === 400);

  check("a wrong Arkesel key is refused", (await conn({ action: "sms", gateway: "arkesel", key: "nope", enabled: true })).status === 400);
  c = await conn({ action: "sms", gateway: "arkesel", key: "ark-good-key-1234", senderId: "HotspotPro", enabled: true });
  check("Arkesel is connected and its key is not sent back", c.status === 200 && c.body.sms.gateway === "arkesel" && c.body.sms.saved.arkesel.last4 === "1234" && !JSON.stringify(c.body).includes("ark-good"), JSON.stringify(c.body.sms));
  check("the Arkesel balance shows", (await conn({ action: "sms-balance" })).body.sms === "2003");
  c = await conn({ action: "sms-test", to: "0247000010" });
  check("a test text goes out through Arkesel", c.status === 200 && sentSms().at(-1).via === "arkesel" && sentSms().at(-1).to === "233247000010" && sentSms().at(-1).sender === "HotspotPro", JSON.stringify(sentSms().at(-1)));
  const noMoney = await conn({ action: "sms-test", to: "0240000402" }), badNo = await conn({ action: "sms-test", to: "0240000999" });
  check("an empty balance and a wrong number are explained", /balance/.test(noMoney.body.message) && /not valid/.test(badNo.body.message), JSON.stringify([noMoney, badNo]));
  c = await conn({ action: "sms", gateway: "arkesel", key: "", senderId: "GreatPJ", enabled: true });
  check("saving without typing the key keeps the saved one", c.body.sms?.saved.arkesel.last4 === "1234" && c.body.sms.senderId === "GreatPJ");

  await conn({ action: "welcome", kind: "owner", sms: true, email: true, text: "Hi {name}, {business} is ready." });
  const nEvil = sentSms().length;
  await send("POST", "/api/auth/register", { name: "Esi Web", businessName: "Best evil.com/x", email: "esi.web@wifi.test", phone: "0247000012", password: "esi-password-1" }, "", { "x-forwarded-for": "10.99.0.3" });
  const evil = sentSms().slice(nEvil);
  check("a business name cannot put a web address in our message", evil.some((m) => m.to && m.text.includes("Best")) && !evil.some((m) => m.text.includes("evil.com")), JSON.stringify(evil));

  check("a Gmail sender address is refused", (await conn({ action: "email", from: "me@gmail.com", apiKey: "re_smoketest123" })).status === 400);
  c = await conn({ action: "email", from: "HotspotPro <hello@pj.test>", apiKey: "re_smoketest123" });
  check("email is connected", c.body.email?.connected && c.body.email.last4 === "t123" && !JSON.stringify(c.body).includes("re_smoke"), JSON.stringify(c.body.email));
  check("a test email goes out", (await conn({ action: "email-test" })).status === 200 && sentSms().at(-1).mail?.[0] === "owner@example.com");
  await conn({ action: "welcome", kind: "owner", sms: true, email: true, text: "Hi {name}, {business} is ready." });
  await conn({ action: "welcome", kind: "agent", sms: false, email: true, text: "Hi {name}, you now sell for {business}." });
  const n0 = sentSms().length;
  // Signing up with only a phone number, then with only an email: a link to choose the password, then the welcome.
  const join = async (login, ip) => {
    await send("POST", "/api/auth/signup", { login, country: "Ghana" }, "", { "x-forwarded-for": ip });
    const link = sentSms().at(-1)?.text.match(/set-password\?t=([a-f0-9]+)/)?.[1];
    return send("POST", "/api/auth/set-password", { token: link, password: "join-password-1" }, "", { "x-forwarded-for": ip });
  };
  const byPhone = await json(await join("0247000013", "10.99.0.4")), wSms = sentSms().slice(n0).filter((m) => m.to);
  check("a new owner gets the link by text, then one welcome with the group link", wSms.length === 2 && wSms[0].text.includes("/set-password?t=") && wSms[1].text.startsWith("Hi, HotspotPro is ready.") && wSms[1].text.includes("PlAtFoRmOwNeRs1") && byPhone.groupInviteSent === true, JSON.stringify(wSms));
  r = await join("adwoa@wifi.test", "10.99.0.2");
  const adwoaCookie = cookieOf(r), reg = await json(r), wMail = sentSms().slice(n0).filter((m) => m.mail?.[0] === "adwoa@wifi.test");
  check("a new owner gets the link by email, then one welcome email", wMail.length === 2 && wMail[0].text.includes("/set-password?t=") && wMail[1].text.includes("Hi, HotspotPro is ready.") && reg.emailSent === true, JSON.stringify(wMail));
  check("they add their name, business and phone afterwards", (await send("PUT", "/api/business/profile", { name: "Adwoa Best", businessName: "Adwoa Net", country: "Ghana", location: "Kumasi", phone: "0247000011" }, adwoaCookie)).status === 200);
  const n1 = sentSms().length;
  const now = (await json(await send("GET", "/api/state/agents", undefined, efuaCookie))).value;
  await saveAgents([...now, { ...newAgent(9, "Active", ""), email: "grp9@wifi.test" }]);
  await sleep(200);
  await saveAgents([...now, { ...newAgent(9, "Active", ""), email: "grp9@wifi.test", name: "Group Nine" }]);
  await sleep(200);
  check("a new agent without a number is welcomed by email, once", sentSms().slice(n1).filter((m) => m.mail?.[0] === "grp9@wifi.test").length === 1, JSON.stringify(sentSms().slice(n1)));
  const n2 = sentSms().length;
  const cast = await json(await send("POST", "/api/super/contacts", { audience: "holders", channel: "email", subject: "News today", message: "Hello everyone", emails: ["adwoa@wifi.test", "stranger@else.test"] }, superCookie));
  check("an email goes to the chosen owners only, one each", cast.sent === 1 && sentSms().slice(n2).length === 1 && sentSms().at(-1).mail.length === 1, JSON.stringify(cast));
  const n3 = sentSms().length;
  const reach = await json(await send("GET", "/api/super/contact-book", undefined, superCookie));
  const adwoa = reach.contacts.find((c) => c.email === "adwoa@wifi.test");
  check("contacts say whether SMS and email can be sent", reach.smsReady === true && reach.emailReady === true && reach.ownerLink.includes("PlAtFoRmOwNeRs1"), JSON.stringify([reach.smsReady, reach.emailReady, reach.ownerLink]));
  const text1 = await json(await send("POST", "/api/super/contacts", { audience: "holders", message: "Read this https://books.test/a?b=1", phones: [adwoa?.phone, "+233249999999"] }, superCookie));
  const out1 = sentSms().slice(n3);
  check("a text with a link goes to the chosen owners only", text1.sent === 1 && out1.length === 1 && out1[0].text === "HotspotPro: Read this https://books.test/a?b=1", JSON.stringify([text1, out1]));
  const n4 = sentSms().length;
  await send("POST", "/api/super/contacts", { audience: "holders", message: "Hello {name}, how is {business}?", phones: [adwoa?.phone] }, superCookie);
  const out2 = sentSms().slice(n4);
  check("a text to one person uses their own name and business", out2.length === 1 && out2[0].text === `HotspotPro: Hello ${adwoa.name.split(" ")[0]}, how is ${adwoa.business}?`, JSON.stringify(out2));
  await sleep(600);
  const onDisk = fs.readdirSync(data).filter((f) => f.endsWith(".json")).map((f) => fs.readFileSync(path.join(data, f), "utf8")).join("");
  check("the data file holds the Paystack and email keys only locked", onDisk.includes('"vault"') && !onDisk.includes(good) && !onDisk.includes("re_smoketest123"));
  c = await conn({ action: "paystack-remove", password: pw });
  check("the Paystack account can be disconnected", c.body.paystack?.connected === false);

  // ---- cloud WinBox relay comes back by itself after the API restarts ----
  await fetch(base + "/api/provision/tok-ama-12345678/winbox", { method: "POST", body: "[Interface]\nPrivateKey = abcdefghijklmnop=\nAddress = 192.168.216.2/32\n\n[Peer]\nPublicKey = abc=\nEndpoint = localhost:13231\n" });
  await sleep(600); // let the data file be written
  child.kill("SIGTERM");
  await new Promise((r) => (child.exitCode !== null ? r() : child.once("exit", r)));
  const armsBefore = relayArms.length;
  const port2 = port + 1;
  restarted = spawn(process.execPath, ["dist/server.mjs"], {
    cwd: dir,
    env: { ...process.env, PORT: String(port2), HOTSPOTPRO_DATA_DIR: data, HOTSPOTPRO_LOG: "off", HOTSPOTPRO_RADIUS: "off", NODE_ENV: "development", HOTSPOTPRO_WINBOX_RELAY_URL: relayUrl },
    stdio: ["ignore", "pipe", "pipe"],
  });
  restarted.stdout.on("data", (d) => (out += d));
  restarted.stderr.on("data", (d) => (out += d));
  for (let i = 0; i < 100 && relayArms.length === armsBefore; i++) await sleep(100);
  check("after a restart the cloud WinBox relay reconnects by itself", relayArms.length > armsBefore && relayArms.at(-1)?.[0]?.config.includes("Endpoint = localhost:13231") && relayArms.at(-1)[0].port === 8291 && !out.includes("not started"), out.match(/\[winbox-relay\][^\n]*/g)?.join(" | ") || "no relay log");
} catch (e) {
  check("smoke test ran", false, String(e));
} finally {
  child.kill("SIGTERM");
  restarted?.kill("SIGTERM");
  fakeRelay.close();
  await sleep(500);
  fs.rmSync(data, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${failed} failed`);
if (failed) console.log(out.slice(-2000));
process.exit(failed ? 1 : 0);
