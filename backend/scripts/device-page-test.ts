// "Open device page": a make-believe relay with two devices behind it, and a browser that opens their pages.
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-door-"));
process.env.HOTSPOTPRO_DOOR_DOMAIN = "devices.example.com";
process.env.HOTSPOTPRO_DOOR_JOB_WAIT_MS = "4000";
delete process.env.SUPABASE_URL;
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`); };
const listen = (s: http.Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // The access point: sign-in page, a file, a form, and things a device may try.
  const seen: { url: string; headers: http.IncomingHttpHeaders; body: string }[] = [];
  const device = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    seen.push({ url: req.url!, headers: req.headers, body });
    if (req.url === "/") { res.writeHead(302, { Location: "http://10.5.50.7/cgi-bin/luci/;stok=/login?a=1", "Set-Cookie": ["sysauth=abc; Path=/cgi-bin/luci; Domain=10.5.50.7", "hotspotpro_session=stolen; Path=/"], "Strict-Transport-Security": "max-age=9" }); return res.end(); }
    if (req.url === "/away") { res.writeHead(302, { Location: "https://maker.example.com/x" }); return res.end(); }
    if (req.url === "/big") { res.writeHead(200, { "Content-Type": "application/octet-stream" }); return res.end(Buffer.alloc(300_000, 7)); }
    res.writeHead(200, { "Content-Type": "text/html" }); res.end(`page ${req.url} ${body.length}`);
  });
  const devicePort = await listen(device);
  // The relay: 10.5.50.7 answers once the router has let us through, 10.5.50.8 never does.
  let through = false, routerUp = true; const asked: string[] = []; const pipes = new Set<net.Socket>();
  const relay = http.createServer((req, res) => { req.resume(); res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, armed: true, routes: 1 })); });
  relay.on("connect", (req, socket: net.Socket) => {
    asked.push(`${req.url} ${req.headers["x-route"]}`);
    socket.on("error", () => undefined);
    const no = (who: string) => socket.end(`HTTP/1.1 502 Bad Gateway\r\nX-Failed: ${who}\r\nContent-Length: 0\r\n\r\n`);
    if (!routerUp) return no("router");
    if (!through || req.url !== "10.5.50.7:80") return no("device");
    const up = net.connect(devicePort, "127.0.0.1", () => { socket.write("HTTP/1.1 200 OK\r\n\r\n"); up.pipe(socket); socket.pipe(up); });
    pipes.add(up); up.on("error", () => socket.destroy()); socket.on("close", () => up.destroy());
  });
  process.env.HOTSPOTPRO_WINBOX_RELAY_URL = `http://127.0.0.1:${await listen(relay)}`;

  const s = await import("../src/server/store");
  const nm = await import("../src/server/networkMap");
  const d = await import("../src/server/deviceDoor");
  const door = http.createServer((req, res) => { if (!d.handleDoor(req, res)) { res.writeHead(404); res.end(); } });
  const doorPort = await listen(door);
  const ask = (p: string, o: { method?: string; headers?: Record<string, string>; body?: string } = {}) => new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port: doorPort, path: p, method: o.method, headers: o.headers }, (res) => { const parts: Buffer[] = []; res.on("data", (c) => parts.push(c)); res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) })); });
    r.on("error", reject); r.end(o.body);
  });

  const t = s.createTenant({ name: "n", ownerAccountId: "o" });
  const token = "tok-door-12345678", AP = "AA:00:00:00:00:01", MUTE = "AA:00:00:00:00:02", LOST = "AA:00:00:00:00:03";
  const conf = "[Interface]\nPrivateKey = x\nAddress = 192.168.216.3/32\n[Peer]\nPublicKey = y\n";
  const ap = (mac: string, address: string, identity: string) => ({ mac, address, identity, board: "RAP2200", platform: "Ruijie", iface: "ether2", firstSeenAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), online: true });
  const row = (more = {}) => ({ ip: "r1", name: "Main", provisioningToken: token, ports: ["ether1", "ether2"], wireguardConfig: conf, neighbors: [ap(AP, "10.5.50.7", "Lobby"), ap(MUTE, "10.5.50.8", "Mute"), ap(LOST, "", "Lost")], ...more });
  const save = (more = {}) => s.withTenant(t.id, () => s.setState("routers", [row(more)], "t"));
  save(); s.withTenant(t.id, () => s.recordBeat(token));
  const once = (mac: string, who = "a@x.test") => s.withTenant(t.id, () => d.openDevice(nm.routerList()[0], mac, who));
  const jobs = () => s.withTenant(t.id, () => s.jobsFor(token));
  /** Asks until it is ready or failed, as the page does. The router runs what it is given. */
  const open = async (mac: string, runs = true, who?: string) => {
    for (let i = 0; i < 80; i += 1) {
      const a = once(mac, who);
      if (a.state !== "opening") return a;
      const job = jobs().find((j) => j.status === "queued");
      if (job && runs) { through = true; s.withTenant(t.id, () => s.finishJob(token, job.id, true)); }
      await wait(100);
    }
    return { state: "failed" as const, message: "never" };
  };
  const msg = (a: Awaited<ReturnType<typeof open>>) => (a.state === "failed" ? a.message : a.state);

  check("only addresses on somebody's own network", ["10.5.50.7", "192.168.110.1", "172.16.0.9"].every(d.homeAddress) && !["8.8.8.8", "127.0.0.1", "192.168.216.1", "172.32.0.1", "169.254.1.1", "", "10.5.50.7:22", "10.5.50"].some(d.homeAddress));
  const script = d.doorScript("192.168.216.3");
  check("the router lets only our own side of the tunnel through", script.includes("dst-address=192.168.216.3 ") && script.includes("src-address=192.168.216.3 ") && !script.includes("0.0.0.0"), script);

  save({ remoteAccessHold: true });
  check("remote access off: said so, nothing is sent", /Remote access is off/.test(msg(await open(AP))) && !jobs().length);
  save({ wireguardConfig: null });
  check("no secure connection yet: said so", /secure connection yet/.test(msg(await open(AP))));
  save();
  check("a device without an address: said so", /address of this device/.test(msg(await open(LOST))));
  check("a device that is not on the map", /not on the map/.test(msg(await open("AA:00:00:00:00:99"))));
  routerUp = false;
  check("the router does not answer: said so, no command is sent", /router did not answer/.test(msg(await open(AP))) && !jobs().length);
  routerUp = true;
  check("a router that does not pick it up: said so", /did not pick up/.test(msg(await open(AP, false))));

  const a = await open(AP);
  const url = a.state === "ready" ? new URL(a.url) : new URL("http://x");
  check("the way is opened by the router, then it is ready on an address of its own", a.state === "ready" && /^[a-f0-9]{16}\.devices\.example\.com$/.test(url.host) && url.protocol === "https:", a);
  check("asked through the right router", asked.every((x) => x.endsWith(` ${s.winboxPortOf(token)}`)), asked);
  const at = `/door/${url.host.split(".")[0]}`;
  check("without the link nobody gets in", (await ask(`${at}/`)).status === 403 && (await ask(`${at}/`, { headers: { cookie: "hpdoor=nope" } })).status === 403 && !seen.length);
  const first = await ask(at + url.pathname + url.search);
  const cookie = String(first.headers["set-cookie"]?.[0]).split(";")[0];
  check("the link lets this browser in", first.status === 303 && first.headers.location === "/" && /HttpOnly/.test(String(first.headers["set-cookie"])) && /; Secure/.test(String(first.headers["set-cookie"])), first.headers);
  check("the link works once", (await ask(at + url.pathname + url.search)).status === 403);

  const go = (p: string, o: Parameters<typeof ask>[1] = {}) => ask(at + p, { ...o, headers: { cookie: `${cookie}; sysauth=abc; hotspotpro_session=mine`, ...o.headers } });
  const home = await go("/", { headers: { "x-forwarded-for": "1.2.3.4", "x-hp-proxy": "secret", origin: `https://${url.host}`, referer: `https://${url.host}/a?b=1`, "x-requested-with": "XMLHttpRequest" } });
  check("a full address to itself stays here", home.headers.location === "/cgi-bin/luci/;stok=/login?a=1", home.headers.location);
  check("its cookies stay on this address, and it cannot set ours", JSON.stringify(home.headers["set-cookie"]) === JSON.stringify(["sysauth=abc; Path=/cgi-bin/luci"]), home.headers["set-cookie"]);
  const h = seen[0].headers;
  check("the device never sees our cookies, our secret or who asks", h.cookie === "sysauth=abc" && !h["x-hp-proxy"] && !h["x-forwarded-for"], h);
  check("the device thinks it is asked on its own address", h.host === "10.5.50.7" && h.origin === "http://10.5.50.7" && h.referer === "http://10.5.50.7/a?b=1" && h["x-requested-with"] === "XMLHttpRequest", h);
  check("nothing on the way keeps a copy", home.headers["cdn-cache-control"] === "no-store" && !home.headers["strict-transport-security"]);
  check("another site stays another site", (await go("/away")).headers.location === "https://maker.example.com/x");
  await go("/cgi-bin/luci/;stok=9f/admin/?x=%2F%20a");
  check("odd addresses reach it unchanged", seen.at(-1)!.url === "/cgi-bin/luci/;stok=9f/admin/?x=%2F%20a", seen.at(-1)!.url);
  const form = await go("/save", { method: "POST", body: "ssid=Lobby", headers: { "content-type": "application/x-www-form-urlencoded" } });
  check("a form is sent on", form.status === 200 && seen.at(-1)!.body === "ssid=Lobby", form.status);
  const big = await Promise.all(Array.from({ length: 20 }, () => go("/big")));
  check("many files at once arrive whole", big.every((b) => b.status === 200 && b.body.length === 300_000));
  for (const p of pipes) p.destroy();
  await wait(50);
  check("connections the device closed are made again", (await go("/again")).status === 200);

  const again = await open(AP);
  check("the same device again: same address, new link", again.state === "ready" && new URL(again.url).host === url.host && again.url !== url.href);
  const other = await open(AP, true, "b@x.test");
  check("somebody else gets an address of their own", other.state === "ready" && new URL(other.url).host !== url.host);
  check("a silent device: said so by name", /Mute \(10\.5\.50\.8\) did not answer/.test(msg(await open(MUTE))));
  through = false; for (const p of pipes) p.destroy(); await wait(50);
  check("a device that goes off: a clear page", (await go("/")).status === 502);
  through = true;

  save({ remoteAccessHold: true });
  check("remote access switched off closes it at once", (await go("/")).status === 410);
  save();
  check("and it stays closed", (await go("/")).status === 410);
  const b = await open(AP);
  const bat = b.state === "ready" ? `/door/${new URL(b.url).host.split(".")[0]}` : "";
  d.sweepDoors(Date.now() + 31 * 60_000);
  check("closes by itself after half an hour without use", (await ask(`${bat}/`)).status === 410);
  check("other requests are not touched", (await ask("/api/health")).status === 404);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
